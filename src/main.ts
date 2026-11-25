import { Notice, Platform, Plugin, addIcon, requestUrl, WorkspaceLeaf } from "obsidian";
import { OBDOIST_ICON } from "./brandIcon";
import { TaskEditor } from "./editor";
import { languageSetting, setLanguage, t } from "./i18n";
import { TaskIndex } from "./index";
import { cleanLabelColors, isDoneStatus, parseLine } from "./codec";
import { canSkipOccurrence, taskCovering } from "./cursor";
import { addDays, today } from "./dates";
import { datePatch, taskDate } from "./taskdates";
import { cleanFeeds, feedSecretId, type CalendarFeed } from "./ics";
import { IcsService, type CacheMap } from "./icsService";
import { isBuiltinFilterId, navKey, type NavTarget, type Task } from "./model";
import { translateLegacyQuery } from "./query";
import { QuickAddModal, type QuickAddPrefill } from "./quickadd";
import { createApi, mcpToken, vaultKey } from "./mcp/bridge";
import { clientConfig, preferredPort, serverName } from "./mcp/config";
import { startMcpServer } from "./mcp/server";
import { findByRef, landing, parseOpenLink } from "./connect/link";
import { startScheduleSync } from "./connect/scheduleSync";
import { startCalendarSync } from "./connect/calendarWire";
import { cleanCalendarSync } from "./connect/calendarState";
import type { CalendarSync } from "./connect/calendarSync";
import { startReminderWatch } from "./reminderwatch";
import { clockSetting, pruneReminded, reminderSetting } from "./reminders";
import { checkboxShapeOf, countSetting, DEFAULT_SETTINGS, hourSetting, inboxFileOf, ObdoistSettingTab, portSetting, type Settings } from "./settings";
import { TaskDetailModal } from "./views/TaskDetail";
import { TasksView, VIEW_TYPE } from "./views/TasksView";
import { hideUndoToast, showUndoToast } from "./views/UndoToast";

export default class ObdoistPlugin extends Plugin {
	settings!: Settings;
	index!: TaskIndex;
	editor!: TaskEditor;
	/** Calendar sync with Google and Outlook (Pro). Idle until it is switched on and a calendar is connected. */
	calendarSync: CalendarSync | null = null;
	/** Subscribed calendars, read only. Downloads only feeds the user added. */
	ics!: IcsService;
	/** Port the loopback MCP server is actually bound to, when AI access is on. */
	mcpPort: number | null = null;
	mcpError: string | null = null;
	private mcpClose: (() => Promise<void>) | null = null;

	async onload(): Promise<void> {
		addIcon("obdoist", OBDOIST_ICON);
		// Keep startup minimal: no vault scanning here. The index builds
		// lazily the first time a view is opened.
		const saved = (await this.loadData()) as Partial<Settings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(saved ?? {}), views: { ...(saved?.views ?? {}) } };
		// an inbox path saved without ".md" would send new tasks to a file that is not a note
		this.settings.inboxFile = inboxFileOf(this.settings.inboxFile);
		const legacy = this.settings as unknown as Record<string, unknown>;
		delete legacy.archiveFile; // removed setting
		const droppedInboxScope = saved != null && "inboxScope" in saved;
		delete legacy.inboxScope;
		const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
		this.settings.projectOrder = strings(saved?.projectOrder);
		this.settings.filterOrder = strings(saved?.filterOrder);
		this.settings.goalOrder = strings(saved?.goalOrder);
		const unique = (list: string[], keep: (s: string) => boolean = () => true) => list.filter((s, i) => keep(s) && list.indexOf(s) === i);
		this.settings.pinnedFilters = unique(strings(saved?.pinnedFilters), isBuiltinFilterId);
		this.settings.pinnedLabels = unique(strings(saved?.pinnedLabels), (s) => s.length > 0);
		this.settings.labelColors = cleanLabelColors(saved?.labelColors);
		this.settings.filters = (Array.isArray(saved?.filters) ? saved.filters : []).filter(
			(f) => f && typeof f.id === "string" && typeof f.name === "string" && typeof f.query === "string",
		);
		// queries are English-only now: upgrade any saved with the old Spanish keywords
		let upgraded = false;
		for (const f of this.settings.filters) {
			const q = translateLegacyQuery(f.query);
			if (q !== f.query) {
				f.query = q;
				upgraded = true;
			}
		}
		this.settings.calendarFeeds = cleanFeeds(saved?.calendarFeeds);
		Object.assign(this.settings, cleanCalendarSync(this.settings));
		this.settings.checkboxShape = checkboxShapeOf(this.settings.checkboxShape);
		this.settings.shadeRest = this.settings.shadeRest !== false;
		this.settings.restStart = hourSetting(this.settings.restStart, DEFAULT_SETTINGS.restStart);
		this.settings.restEnd = hourSetting(this.settings.restEnd, DEFAULT_SETTINGS.restEnd);
		this.settings.allDayLimit = countSetting(this.settings.allDayLimit, DEFAULT_SETTINGS.allDayLimit);
		this.settings.allDayOpen = this.settings.allDayOpen === true;
		this.settings.aiAccess = this.settings.aiAccess === true;
		this.settings.aiPort = portSetting(this.settings.aiPort);
		this.settings.remindersOn = this.settings.remindersOn !== false;
		this.settings.reminderTime = clockSetting(this.settings.reminderTime, DEFAULT_SETTINGS.reminderTime);
		this.settings.defaultReminders = reminderSetting(this.settings.defaultReminders);
		this.settings.fundingSeen = this.settings.fundingSeen === true;
		this.settings.accountToken = typeof this.settings.accountToken === "string" ? this.settings.accountToken : "";
		const hadVaultKey = typeof this.settings.vaultKey === "string" && this.settings.vaultKey !== "";
		if (!hadVaultKey) this.settings.vaultKey = crypto.randomUUID();
		const hadRefSalt = typeof this.settings.refSalt === "string" && this.settings.refSalt !== "";
		if (!hadRefSalt) this.settings.refSalt = crypto.randomUUID();
		this.settings.digestHour = clockSetting(this.settings.digestHour, DEFAULT_SETTINGS.digestHour);
		this.settings.connectLastError = typeof this.settings.connectLastError === "string" ? this.settings.connectLastError : "";
		this.settings.connectLastOk = typeof this.settings.connectLastOk === "string" ? this.settings.connectLastOk : "";
		this.settings.reminded = pruneReminded(
			Array.isArray(this.settings.reminded) ? this.settings.reminded.filter((x): x is string => typeof x === "string") : [],
			new Date(),
		);
		const language = languageSetting(this.settings.language);
		const languageFixed = language !== this.settings.language;
		this.settings.language = language;
		if (upgraded || droppedInboxScope || languageFixed || !hadVaultKey || !hadRefSalt) void this.saveSettings();
		setLanguage(this.settings.language);
		this.applyCheckboxShape();

		const cachePath = `${this.manifest.dir}/ics-cache.json`;
		this.ics = new IcsService({
			feeds: () => this.settings.calendarFeeds,
			urlOf: (feed) => this.feedUrl(feed),
			fetchText: async (url) => {
				const res = await requestUrl({ url, method: "GET", throw: false });
				return { status: res.status, text: res.text };
			},
			now: () => Date.now(),
			tz: () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
			load: async () => {
				const adapter = this.app.vault.adapter;
				if (!(await adapter.exists(cachePath))) return {};
				return JSON.parse(await adapter.read(cachePath)) as CacheMap;
			},
			save: (cache) => this.app.vault.adapter.write(cachePath, JSON.stringify(cache)),
		});
		void this.ics.init();

		this.index = new TaskIndex(this.app, () => this.settings);
		this.index.attach(this);
		this.editor = new TaskEditor(this.app, this.index, () => this.settings);
		// every change offers to be undone
		this.editor.onCommit = (entry) => showUndoToast(entry.label, () => void this.undoLast());

		this.registerView(VIEW_TYPE, (leaf) => new TasksView(leaf, this));
		this.addRibbonIcon("obdoist", t("view.openCmd"), () => void this.activateView());

		this.addCommand({ id: "open", name: t("view.openCmd"), callback: () => void this.activateView() });
		this.addCommand({ id: "undo", name: t("undo.cmd"), callback: () => void this.undoLast() });
		this.addCommand({ id: "quick-add", name: t("view.quickAdd"), callback: () => this.openQuickAdd() });
		for (const [id, nav] of [
			["go-inbox", "inbox"],
			["go-today", "today"],
			["go-upcoming", "upcoming"],
			["go-dashboard", "dashboard"],
			["go-goals", "goals"],
			["go-habits", "habits"],
			["go-filters", "filters"],
			["go-members", "members"],
			["go-completed", "completed"],
		] as const) {
			this.addCommand({
				id,
				name: `${t("view.openCmd")}: ${t(`nav.${nav}`)}`,
				callback: () => void this.activateView(nav),
			});
		}
		this.addCursorCommands();
		const settingTab = new ObdoistSettingTab(this.app, this);
		this.addSettingTab(settingTab);
		if (this.settings.aiAccess && Platform.isDesktopApp) await this.syncMcp();
		startReminderWatch(this);
		startScheduleSync(this);
		this.calendarSync = startCalendarSync(this);
		// The server ends sign-in with obsidian://obdoist-connect?token=…&vault=…
		const connect = (params: Record<string, string>) => {
			const token = params.token;
			if (!token || token.length < 20) return;
			// The link names the vault it was made for. Another open vault ignores it.
			if (params.vault && params.vault !== this.app.vault.getName()) return;
			this.settings.accountToken = token;
			this.settings.connectLastError = "";
			void this.saveSettings();
			if (settingTab.containerEl.isShown()) settingTab.display();
			new Notice(t("connect.connected"));
		};
		this.registerObsidianProtocolHandler("obdoist-connect", connect);
		// A task or project link from an email: obsidian://obdoist-open?vault=…&ref=…&project=…
		this.registerObsidianProtocolHandler("obdoist-open", (params) => {
			this.app.workspace.onLayoutReady(() => void this.openFromLink(params));
		});
	}

	/** Open the project the link names, then the task on top of it. Falls back to the project, then the inbox. */
	async openFromLink(params: Record<string, string>): Promise<void> {
		const link = parseOpenLink(params);
		// The link names the vault it was made for. Another open vault ignores it.
		if (link.vault && link.vault !== this.app.vault.getName()) return;
		await this.index.ensureBuilt();
		const task = link.ref ? findByRef(this.index.activeTasks, this.settings.refSalt, link.ref) : null;
		const where = landing(task, link.project);
		this.openTasks(where.nav);
		if (where.task) new TaskDetailModal(this.app, this, where.task).open();
		else if (link.ref) new Notice(t("connect.linkGone"));
	}

	onunload(): void {
		void this.mcpClose?.();
		this.mcpClose = null;
		document.body.classList.remove("tdt-check-circle", "tdt-check-rounded", "tdt-check-square");
		this.app.workspace.detachLeavesOfType(VIEW_TYPE);
	}

	/** Start or stop the loopback server so it matches Settings → AI access. */
	async syncMcp(): Promise<void> {
		await this.mcpClose?.();
		this.mcpClose = null;
		this.mcpPort = null;
		this.mcpError = null;
		if (!this.settings.aiAccess || !Platform.isDesktopApp) return;
		try {
			const running = await startMcpServer({
				port: preferredPort(this.settings.aiPort, vaultKey(this)),
				token: mcpToken(this),
				name: serverName(this.app.vault.getName()),
				version: this.manifest.version,
				vault: this.app.vault.getName(),
				api: createApi(this),
			});
			this.mcpPort = running.port;
			this.mcpClose = running.close;
			if (running.port !== this.settings.aiPort) {
				this.settings.aiPort = running.port;
				await this.saveSettings();
			}
		} catch (e) {
			this.mcpError = e instanceof Error ? e.message : String(e);
			console.error("[obdoist] mcp", e);
		}
	}

	/** The block a user pastes into Cursor or Claude. Null while the server is off. */
	mcpClientConfig(): string | null {
		if (!this.mcpPort) return null;
		return clientConfig(this.app.vault.getName(), this.mcpPort, mcpToken(this));
	}

	/** URL of a feed: from the secret storage when the feed lives there, else from `data.json`. */
	feedUrl(feed: CalendarFeed): string {
		if (!feed.secret) return feed.url;
		return this.app.secretStorage?.getSecret(feedSecretId(feed.id)) ?? "";
	}

	/** Keep a feed's URL in the secret storage when this Obsidian has one, else in `data.json`. */
	setFeedUrl(feed: CalendarFeed, url: string): void {
		const storage = this.app.secretStorage;
		if (storage && typeof storage.setSecret === "function") {
			try {
				storage.setSecret(feedSecretId(feed.id), url);
				feed.secret = true;
				feed.url = "";
				return;
			} catch {
				/* fall back to data.json */
			}
		}
		delete feed.secret;
		feed.url = url;
	}

	dropFeedUrl(feed: CalendarFeed): void {
		if (feed.secret) {
			try {
				this.app.secretStorage?.setSecret(feedSecretId(feed.id), "");
			} catch {
				/* nothing to clear */
			}
		}
	}

	async saveSettings(): Promise<void> {
		this.applyCheckboxShape();
		await this.saveData(this.settings);
	}

	/** The task dialog lives outside the view, so the shape is a class on the page. */
	private applyCheckboxShape(): void {
		const body = document.body.classList;
		body.remove("tdt-check-circle", "tdt-check-rounded", "tdt-check-square");
		body.add(`tdt-check-${checkboxShapeOf(this.settings.checkboxShape)}`);
	}

	async activateView(nav?: string): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getLeaf("tab");
			await leaf.setViewState({ type: VIEW_TYPE, active: true, state: nav ? { nav } : undefined });
		} else if (nav) {
			await leaf.setViewState({ type: VIEW_TYPE, active: true, state: { nav } });
		}
		void workspace.revealLeaf(leaf);
	}

	/** Open the tasks view on a project, the inbox, or any other screen. */
	openTasks(nav: NavTarget): void {
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
		if (!leaf || !(leaf.view instanceof TasksView)) {
			void this.activateView(navKey(nav));
			return;
		}
		void workspace.revealLeaf(leaf);
		leaf.view.go(nav);
	}

	/** Undo the last change made through the plugin, and say how it went. */
	async undoLast(): Promise<void> {
		hideUndoToast();
		try {
			const res = await this.editor.undoLast();
			new Notice(t(res === "ok" ? "undo.done" : res === "conflict" ? "undo.conflict" : "undo.empty"));
		} catch (e) {
			console.error("[obdoist]", e);
			new Notice(t("undo.failed"));
		}
	}

	openQuickAdd(prefill?: QuickAddPrefill): void {
		new QuickAddModal(this.app, this, prefill).open();
	}

	/** Commands that edit the task under the cursor in a note. They stay disabled on any other line. */
	private addCursorCommands(): void {
		const taskLine = (line: string) => parseLine(line) !== null;
		const skipLine = (line: string) => {
			const parsed = parseLine(line);
			return !!parsed?.recurrence && !isDoneStatus(parsed.status);
		};
		this.addCursorCommand("toggle-task", t("cmd.toggle"), taskLine, () => true, (task) => {
			void this.editor.run(() => this.editor.toggle(task));
		});
		this.addCursorCommand("schedule-today", t("cmd.today"), taskLine, () => true, (task) => this.scheduleCursor(task, today()));
		this.addCursorCommand("schedule-tomorrow", t("cmd.tomorrow"), taskLine, () => true, (task) => this.scheduleCursor(task, addDays(today(), 1)));
		this.addCursorCommand("open-task", t("cmd.open"), taskLine, () => true, (task) => this.openCursorTask(task));
		this.addCursorCommand("skip-task", t("cmd.skip"), skipLine, canSkipOccurrence, (task) => {
			void this.editor.run(() => this.editor.skipHabit(task));
		});
	}

	private addCursorCommand(
		id: string,
		name: string,
		pending: (line: string) => boolean,
		ready: (task: Task) => boolean,
		run: (task: Task) => void,
	): void {
		this.addCommand({
			id,
			name,
			editorCheckCallback: (checking, editor, ctx) => {
				const path = ctx.file?.path;
				if (!path) return false;
				const line = editor.getCursor().line;
				if (!this.index.built) {
					// The index builds at startup. Until then, the line itself decides if the command shows.
					if (!pending(editor.getLine(line))) return false;
					if (!checking) void this.withCursorTask(path, line, ready, run);
					return true;
				}
				const task = taskCovering(this.index.all, path, line);
				if (!task || !ready(task)) return false;
				if (!checking) run(task);
				return true;
			},
		});
	}

	/** The index was still building when the command ran. Find the task now, or say this line is not one Obdoist reads. */
	private async withCursorTask(path: string, line: number, ready: (task: Task) => boolean, run: (task: Task) => void): Promise<void> {
		await this.index.ensureBuilt();
		const task = taskCovering(this.index.all, path, line);
		if (!task) {
			new Notice(t("cmd.notHere"));
			return;
		}
		if (ready(task)) run(task);
	}

	private scheduleCursor(task: Task, date: string): void {
		if (taskDate(task) === date) return;
		void this.editor.run(() => this.editor.update(task, datePatch(task, date)));
	}

	private openCursorTask(task: Task): void {
		this.openTasks(landing(task).nav);
		new TaskDetailModal(this.app, this, task).open();
	}

	refreshViews(): void {
		setLanguage(this.settings.language);
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			(leaf.view as TasksView).refresh?.();
		}
	}
}
