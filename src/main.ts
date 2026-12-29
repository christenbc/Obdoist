import { Notice, Platform, Plugin, addIcon, requestUrl, WorkspaceLeaf } from "obsidian";
import { dayHoursSetting, hiddenBlocks } from "./dashboard";
import { OBDOIST_ICON } from "./brandIcon";
import { TaskEditor } from "./editor";
import { openHabit } from "./views/openHabit";
import { languageSetting, setLanguage, t } from "./i18n";
import { TaskIndex } from "./index";
import { cleanSavedColors, forgetColor, rememberColor } from "./colors";
import { cleanLabelColors, isDoneStatus, parseLine } from "./codec";
import { canSkipOccurrence, taskCovering } from "./cursor";
import { addDays, today } from "./dates";
import { datePatch, taskDate } from "./taskdates";
import { CONNECT_ORIGIN } from "./connect/client";
import { resolveMe, type MeSource } from "./connect/me";
import { CONNECT_ARM_MS, armedUntil, connectHandoff, readConnectToken, storeConnectToken, withoutToken } from "./connect/token";
import { cleanFeeds, feedSecretId, type CalendarFeed } from "./ics";
import { IcsService, type CacheMap } from "./icsService";
import { isBuiltinFilterId, navKey, type CustomFilter, type NavTarget, type Task } from "./model";
import { idInNote, legacyFilters, planMigration, withSidebar } from "./filternotes";
import { QuickAddModal, type QuickAddPrefill } from "./quickadd";
import { createApi, mcpToken, vaultKey } from "./mcp/bridge";
import { clientConfig, preferredPort, serverName } from "./mcp/config";
import { startMcpServer } from "./mcp/server";
import { findByRef, landing, parseOpenLink } from "./connect/link";
import { Freshness, syncStateOf } from "./connect/freshness";
import { startScheduleSync } from "./connect/scheduleSync";
import { startCalendarSync } from "./connect/calendarWire";
import { cleanCalendarSync } from "./connect/calendarState";
import type { CalendarSync } from "./connect/calendarSync";
import { startReminderWatch } from "./reminderwatch";
import { clockSetting, pruneReminded, reminderSetting } from "./reminders";
import { checkboxShapeOf, countSetting, DEFAULT_SETTINGS, hourSetting, inboxFileOf, ObdoistSettingTab, portSetting, type Settings } from "./settings";
import { SearchModal } from "./views/SearchModal";
import { TaskDetailModal } from "./views/TaskDetail";
import { TasksView, VIEW_TYPE } from "./views/TasksView";
import { hideUndoToast, showUndoToast } from "./views/UndoToast";

/** Per device and per vault, like the token it belongs to. */
const ACCOUNT_EMAIL_KEY = "obdoist-account-email";
const DEVICE_KEY = "obdoist-device";
/** Until when this vault accepts `obsidian://obdoist-connect`. Survives a reload; the token does not. */
const CONNECT_UNTIL_KEY = "obdoist-connect-until";

export default class ObdoistPlugin extends Plugin {
	settings!: Settings;
	index!: TaskIndex;
	editor!: TaskEditor;
	/** Calendar sync with Google and Outlook (Obdoist Connect). Idle until it is switched on and a calendar is connected. */
	calendarSync: CalendarSync | null = null;
	/** Whether what the other devices did has arrived. The uploads wait for it. */
	readonly freshness = new Freshness(() => Date.now(), () => syncStateOf(this.app));
	/** Subscribed calendars, read only. Downloads only feeds the user added. */
	ics!: IcsService;
	/** Port the loopback MCP server is actually bound to, when AI access is on. */
	mcpPort: number | null = null;
	mcpError: string | null = null;
	private mcpClose: (() => Promise<void>) | null = null;
	/** Until when a Sign in click in this vault may accept `obsidian://obdoist-connect`. Restored in `onload`. */
	private connectUntil = 0;
	/** The `filters` array of an older `data.json`, kept (and written back) until the migration to notes has worked. */
	private legacyFilters: unknown[] | null = null;
	/** "Me" as saved in `data.json`. `settings.me` is who "Me" is on this device (see `connect/me.ts`). */
	private savedMe = "";
	/** what the search window had typed; kept while Obsidian runs */
	lastSearch = "";
	meSource: MeSource = "manual";
	private filterConflictShown = false;

	async onload(): Promise<void> {
		addIcon("obdoist", OBDOIST_ICON);
		// Keep startup minimal: no vault scanning here. The index builds
		// lazily the first time a view is opened.
		const saved = (await this.loadData()) as Partial<Settings> | null;
		const unsaved = this.readSaved(saved);
		if (unsaved) void this.saveSettings();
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
		// a member note that gains or loses the account's email changes who "Me" is
		this.registerEvent(this.index.on("changed", () => {
			if (this.applyMe()) this.refreshViews();
		}));
		this.registerEvent(this.index.on("changed", () => this.warnFilterConflicts()));
		this.editor = new TaskEditor(this.app, this.index, () => this.settings);
		// every change offers to be undone
		this.editor.onCommit = (entry) => showUndoToast(entry.label, () => void this.undoLast());

		this.registerView(VIEW_TYPE, (leaf) => new TasksView(leaf, this));
		this.addRibbonIcon("obdoist", t("view.openCmd"), () => void this.activateView());

		this.addCommand({ id: "open", name: t("view.openCmd"), callback: () => void this.activateView() });
		this.addCommand({ id: "undo", name: t("undo.cmd"), callback: () => void this.undoLast() });
		this.addCommand({ id: "quick-add", name: t("view.quickAdd"), callback: () => this.openQuickAdd() });
		this.addCommand({ id: "search", name: t("search.cmd"), callback: () => this.openSearch() });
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
		// notes are listed by now: the filters an older data.json held can become notes
		this.app.workspace.onLayoutReady(() => void this.migrateLegacyFilters());
		startReminderWatch(this);
		this.registerInterval(window.setInterval(() => this.freshness.tick(), 60_000));
		let hiddenAt = 0;
		this.registerDomEvent(document, "visibilitychange", () => {
			if (document.hidden) hiddenAt = Date.now();
			else if (hiddenAt && Date.now() - hiddenAt > 60_000) this.freshness.wake();
		});
		const uploadNow = startScheduleSync(this);
		this.calendarSync = startCalendarSync(this);
		// The server ends sign-in with obsidian://obdoist-connect?token=…&vault=…
		// A reload between Sign in and this link would otherwise forget that this vault asked.
		this.connectUntil = armedUntil(this.app.loadLocalStorage(CONNECT_UNTIL_KEY), Date.now());
		const connect = (params: Record<string, string>) => {
			const token = connectHandoff(params, Date.now() < this.connectUntil, this.app.vault.getName());
			if (!token) {
				if ((params.token ?? "").length >= 20) new Notice(t("connect.ignored"));
				return;
			}
			this.clearConnectArm();
			this.settings.accountToken = token;
			this.settings.connectLastError = "";
			// a new sign-in can be another account
			this.setAccountEmail("");
			void this.saveSettings();
			void this.loadAccountEmail();
			if (settingTab.containerEl.isShown()) settingTab.display();
			new Notice(t("connect.connected"));
			uploadNow();
		};
		this.registerObsidianProtocolHandler("obdoist-connect", connect);
		this.app.workspace.onLayoutReady(() => void this.loadAccountEmail());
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

	/** The email of the account signed in on this device, as last heard. Empty when signed out. */
	get accountEmail(): string {
		const kept: unknown = this.settings.accountToken ? this.app.loadLocalStorage(ACCOUNT_EMAIL_KEY) : null;
		return typeof kept === "string" ? kept : "";
	}

	private setAccountEmail(email: string): void {
		this.app.saveLocalStorage(ACCOUNT_EMAIL_KEY, email || null);
		if (this.applyMe()) this.refreshViews();
	}

	/** Ask the server whose token this is. Offline, the last answer stands. */
	private async loadAccountEmail(): Promise<void> {
		const token = this.settings.accountToken;
		if (!token) return this.setAccountEmail("");
		try {
			const res = await requestUrl({ url: `${CONNECT_ORIGIN}/v1/account`, headers: { authorization: `Bearer ${token}` }, throw: false });
			const email: unknown = res.status === 200 ? (res.json as { email?: unknown } | null)?.email : undefined;
			if (typeof email === "string" && token === this.settings.accountToken) this.setAccountEmail(email);
		} catch (error) {
			console.error("[obdoist] connect account", error);
		}
	}

	/** Work out who "Me" is on this device. True when that changed. */
	applyMe(): boolean {
		const { me, source } = resolveMe(this.savedMe, this.accountEmail, this.index.members);
		const changed = me !== this.settings.me || source !== this.meSource;
		this.settings.me = me;
		this.meSource = source;
		return changed;
	}

	/** The person chose "Me", or a note it named was renamed or deleted. The caller saves. */
	setMe(key: string): void {
		this.savedMe = key;
		this.settings.me = key;
		this.applyMe();
	}

	/** A member note was renamed: both the saved "Me" and this device's follow it. */
	renameMe(oldKey: string, newKey: string): boolean {
		if (this.settings.me === oldKey) this.settings.me = newKey;
		if (this.savedMe !== oldKey) return false;
		this.savedMe = newKey;
		return true;
	}

	/** This vault asked to sign in. A connect link is accepted only until this window ends. */
	armConnect(): void {
		this.connectUntil = Date.now() + CONNECT_ARM_MS;
		this.app.saveLocalStorage(CONNECT_UNTIL_KEY, String(this.connectUntil));
	}

	/** The window closed: the link was used, or the account was disconnected. */
	private clearConnectArm(): void {
		this.connectUntil = 0;
		this.app.saveLocalStorage(CONNECT_UNTIL_KEY, null);
	}

	/** Forget the account on this device. */
	async disconnectAccount(): Promise<void> {
		this.clearConnectArm();
		this.settings.accountToken = "";
		this.settings.connectLastError = "";
		this.setAccountEmail("");
		await this.saveSettings();
	}

	/** Make `this.settings` out of what `data.json` holds. True when it has to be written back: something was missing or no longer belongs there. */
	private readSaved(saved: Partial<Settings> | null): boolean {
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
		this.settings.savedColors = cleanSavedColors(saved?.savedColors);
		this.settings.sidebarFilters = unique(strings(saved?.sidebarFilters), (s) => s.length > 0);
		// Filters used to live here. They stay in `data.json`, untouched, until each one is a note.
		const oldFilters = (saved as Record<string, unknown> | null)?.filters;
		delete legacy.filters;
		this.legacyFilters = Array.isArray(oldFilters) ? oldFilters : null;
		this.settings.calendarFeeds = cleanFeeds(saved?.calendarFeeds);
		Object.assign(this.settings, cleanCalendarSync(this.settings));
		this.settings.checkboxShape = checkboxShapeOf(this.settings.checkboxShape);
		this.settings.shadeRest = this.settings.shadeRest !== false;
		this.settings.restStart = hourSetting(this.settings.restStart, DEFAULT_SETTINGS.restStart);
		this.settings.restEnd = hourSetting(this.settings.restEnd, DEFAULT_SETTINGS.restEnd);
		this.settings.allDayLimit = countSetting(this.settings.allDayLimit, DEFAULT_SETTINGS.allDayLimit);
		this.settings.dashHidden = hiddenBlocks(this.settings.dashHidden);
		this.settings.dayHours = dayHoursSetting(this.settings.dayHours);
		this.settings.allDayOpen = this.settings.allDayOpen === true;
		this.settings.aiAccess = this.settings.aiAccess === true;
		this.settings.aiPort = portSetting(this.settings.aiPort);
		this.settings.remindersOn = this.settings.remindersOn !== false;
		this.settings.reminderTime = clockSetting(this.settings.reminderTime, DEFAULT_SETTINGS.reminderTime);
		this.settings.defaultReminders = reminderSetting(this.settings.defaultReminders);
		this.settings.fundingSeen = this.settings.fundingSeen === true;
		const hadVaultKey = typeof this.settings.vaultKey === "string" && this.settings.vaultKey !== "";
		if (!hadVaultKey) this.settings.vaultKey = crypto.randomUUID();
		// A token an older version left in `data.json` may be someone else's, so it is dropped, not moved: this device signs in again.
		const tokenInData = saved != null && "accountToken" in saved;
		this.settings.accountToken = readConnectToken(this.app.secretStorage, this.settings.vaultKey);
		this.savedMe = typeof this.settings.me === "string" ? this.settings.me : "";
		const hadRefSalt = typeof this.settings.refSalt === "string" && this.settings.refSalt !== "";
		if (!hadRefSalt) this.settings.refSalt = crypto.randomUUID();
		this.settings.memberEmailProp = typeof this.settings.memberEmailProp === "string" && this.settings.memberEmailProp.trim() ? this.settings.memberEmailProp.trim() : DEFAULT_SETTINGS.memberEmailProp;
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
		return droppedInboxScope || languageFixed || tokenInData || !hadVaultKey || !hadRefSalt;
	}

	/**
	 * Sync brought the settings another device saved. Without taking them, the next save here would put the old ones back.
	 * The sign-in and how each view is laid out stay as they are on this device.
	 */
	async onExternalSettingsChange(): Promise<void> {
		const saved = (await this.loadData()) as Partial<Settings> | null;
		// a file caught half written, or not ours
		if (!saved || typeof saved !== "object" || typeof saved.vaultKey !== "string" || !saved.vaultKey) return;
		const live = this.settings;
		const { accountToken, views, reminded } = live;
		this.readSaved(saved);
		const reminders = pruneReminded([...new Set([...reminded, ...this.settings.reminded])], new Date());
		// the same object: the syncs hold on to it
		this.settings = Object.assign(live, this.settings, { accountToken, views, reminded: reminders });
		// two devices that started apart each made up a key, and one of the two is left
		storeConnectToken(this.app.secretStorage, live.vaultKey, accountToken);
		setLanguage(live.language);
		this.applyCheckboxShape();
		this.applyMe();
		this.refreshViews();
	}

	/** A name for this device, made up here and kept out of the synced settings, so the server can tell apart two that have the vault open. */
	deviceId(): string {
		const kept: unknown = this.app.loadLocalStorage(DEVICE_KEY);
		if (typeof kept === "string" && kept) return kept;
		const made = crypto.randomUUID();
		this.app.saveLocalStorage(DEVICE_KEY, made);
		return made;
	}

	async saveSettings(): Promise<void> {
		this.applyCheckboxShape();
		storeConnectToken(this.app.secretStorage, this.settings.vaultKey, this.settings.accountToken);
		const data = { ...withoutToken(this.settings), me: this.savedMe };
		await this.saveData(this.legacyFilters ? { ...data, filters: this.legacyFilters } : data);
	}

	/**
	 * Move the filters an older `data.json` held into notes in the filters folder. A filter whose `id`
	 * already has a note is not written again (another device may have done it), but the sidebar
	 * choice is still taken. `filters` leaves `data.json` only when every note is there; any failure
	 * keeps it for the next start.
	 */
	async migrateLegacyFilters(): Promise<void> {
		if (!this.legacyFilters) return;
		try {
			const list = legacyFilters(this.legacyFilters);
			if (list.length) {
				if (!this.settings.filtersFolder.trim()) return;
				await this.index.ensureBuilt();
				// ids that already have a note. The metadata cache can lag at startup, so the notes are read too,
				// and again before each write: another device (or a second load of the plugin) may be writing them.
				const noteIds = async (): Promise<Set<string>> => {
					this.index.refreshFilters();
					const have = new Set(this.index.filters.map((f) => f.id));
					for (const f of this.app.vault.getMarkdownFiles()) {
						if (!this.index.isFilterFile(f.path)) continue;
						const id = idInNote(await this.app.vault.cachedRead(f));
						if (id) have.add(id);
					}
					return have;
				};
				const plan = planMigration(list, await noteIds(), this.settings.sidebarFilters);
				for (const f of plan.create) {
					if ((await noteIds()).has(f.id)) continue;
					const made = await this.editor.importFilter({ name: f.name, query: f.query, color: f.color }, f.id);
					if (!made) throw new Error(`could not write the note of filter ${f.id}`);
				}
				this.settings.sidebarFilters = plan.sidebar;
			}
			this.legacyFilters = null;
			await this.saveSettings();
			this.refreshViews();
		} catch (e) {
			console.error("[obdoist] filter migration", e);
		}
	}

	/** Say once that two filter notes share an id. */
	private warnFilterConflicts(): void {
		if (this.filterConflictShown || !this.index.filterConflicts.length) return;
		this.filterConflictShown = true;
		new Notice(t("filter.conflict", this.index.filterConflicts.join(", ")));
	}

	/** Put a filter in this user's sidebar, or take it out. The filters themselves are notes; this choice stays in `data.json`. */
	async setFilterInSidebar(id: string, on: boolean): Promise<void> {
		const next = withSidebar(this.settings.sidebarFilters, id, on);
		if (next === this.settings.sidebarFilters) return;
		this.settings.sidebarFilters = next;
		await this.saveSettings();
	}

	/** Trash a filter's note, then forget what this device kept about it: sidebar place, order and layout. */
	async deleteFilter(filter: CustomFilter): Promise<boolean> {
		const gone = await this.editor.run(() => this.editor.deleteFilter(filter));
		if (!gone) return false;
		const s = this.settings;
		s.sidebarFilters = s.sidebarFilters.filter((x) => x !== filter.id);
		s.filterOrder = s.filterOrder.filter((x) => x !== filter.id);
		delete s.views[`custom:${filter.id}`];
		await this.saveSettings();
		this.refreshViews();
		return true;
	}

	/** Remember a custom colour, newest first, so every picker can offer it again. */
	async rememberSavedColor(hex: string): Promise<void> {
		const next = rememberColor(this.settings.savedColors, hex);
		if (next === this.settings.savedColors) return;
		this.settings.savedColors = next;
		await this.saveSettings();
	}

	/** Drop a custom colour from the shared library. */
	async forgetSavedColor(hex: string): Promise<void> {
		const next = forgetColor(this.settings.savedColors, hex);
		if (next === this.settings.savedColors) return;
		this.settings.savedColors = next;
		await this.saveSettings();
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

	/** The Obdoist screen the user is looking at, or null when another tab is in front. */
	currentNav(): NavTarget | null {
		return this.app.workspace.getActiveViewOfType(TasksView)?.screen ?? null;
	}

	openQuickAdd(prefill?: QuickAddPrefill): void {
		new QuickAddModal(this.app, this, prefill).open();
	}

	openSearch(): void {
		new SearchModal(this).open();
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
		this.addCursorCommand("open-habit", t("cmd.openHabit"), skipLine, () => !!this.settings.habitsFolder, (task) => void openHabit(this, task));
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
