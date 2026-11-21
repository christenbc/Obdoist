import { App, Notice, Platform, PluginSettingTab, Setting, SettingGroup } from "obsidian";
import type ObdoistPlugin from "./main";
import type { CustomFilter, ReminderOffset, ViewState } from "./model";
import { locale, t, type LanguagePref } from "./i18n";
import { clockSetting } from "./reminders";
import { DEFAULT_GOALS_LAYOUT, goalKey, type GoalsLayout } from "./goals";
import { renderReminderEditor } from "./views/ReminderEditor";
import { deliverAccountUrl, openExternal } from "./deliverSync";
import { appendFundingNote } from "./views/FundingNote";
import { memberKey } from "./members";
import { attachPathSuggest } from "./pathsuggest";
import { rewriteLabelQuery, rewriteProjectQuery } from "./query";

export interface Settings {
	inboxFile: string;
	projectsFolder: string;
	/** folder whose notes are the members (people tasks can be assigned to) */
	membersFolder: string;
	/** folder of the habit logs (one note per recurring task, one line per day) */
	habitsFolder: string;
	/** folder where a task dialog creates the note that holds attachments */
	notesFolder: string;
	/** folder of goal notes (`type: goal`). `Obdoist/goals` by default. Empty turns the page off. */
	goalsFolder: string;
	/** key of the member that means "me" (default author of comments) */
	me: string;
	language: LanguagePref;
	weekStart: number;
	/** shade off-hours on the week, 3-day, and day calendars */
	shadeRest: boolean;
	/** rest window start hour, 0–23. Later than `restEnd` means the window crosses midnight. */
	restStart: number;
	/** rest window end hour, 0–23 */
	restEnd: number;
	/** all-day chips shown per day before +N on the week, 3-day, and day calendars */
	allDayLimit: number;
	/** start the all-day row expanded, so every chip is visible until folded */
	allDayOpen: boolean;
	excludeFolders: string;
	lastNav: string;
	sidebarCollapsed: boolean;
	/** phone: swiping right opens the Obdoist drawer instead of Obsidian's sidebar */
	swipeDrawer: boolean;
	/** accent: tinted with the accent; content: same as the task list; obsidian: vault sidebar */
	sidebarColor: "accent" | "content" | "obsidian";
	/** complete-button shape: circle or rounded square */
	checkboxShape: CheckboxShape;
	views: Record<string, ViewState>;
	/** how the Goals page groups, sorts and lays out its cards */
	goalsLayout: GoalsLayout;
	/** manual order of the goals (their keys); the rest follow alphabetically */
	goalOrder: string[];
	filters: CustomFilter[];
	/** manual order of the sidebar's projects (names) and saved filters (ids); the rest follow alphabetically */
	projectOrder: string[];
	filterOrder: string[];
	/** built-in filter ids pinned in the sidebar, in that order */
	pinnedFilters: string[];
	/** label names pinned in the sidebar, in that order */
	pinnedLabels: string[];
	/** label name -> palette colour (accent, p1, p2, p3, gray) */
	labelColors: Record<string, string>;
	/** desktop: let an AI client call the loopback MCP server. Off until the user turns it on. */
	aiAccess: boolean;
	/** Notice and system notification when a reminder is due. */
	remindersOn: boolean;
	/** clock used when a task with a reminder has no ⏰. `HH:mm`. */
	reminderTime: string;
	/** written on every task Obdoist creates, unless that create passes its own list (including an empty one). */
	defaultReminders: ReminderOffset[];
	/** `${identity}|${fireMs}` of reminders already announced. Not shown in settings. */
	reminded: string[];
	/** The funding note was closed or a link was followed. It is not shown again. */
	fundingSeen: boolean;
	/** Device token from the server. Empty means the paid path is off. */
	deliverToken: string;
	/** Random id for this vault, sent with every upload so the server keeps each vault's reminders apart on a shared account. Not a secret. */
	deliverVaultKey: string;
	/** Random salt kept in this vault and never sent. It turns a task's identity into the opaque `ref` in an email link, so the server cannot test a guessed path against it. */
	deliverRefSalt: string;
	/** Local clock for the morning email. `HH:mm`. */
	deliverHour: string;
	/** HTTP status or "network" from the last failed upload. Empty when the last one worked. */
	deliverLastError: string;
	/** ISO time of the last accepted upload. */
	deliverLastOk: string;
	/** port the server last bound. 0 picks one from the vault path. Not a secret. */
	aiPort: number;
}

export type CheckboxShape = "circle" | "rounded";

const CHECKBOX_SHAPES: readonly CheckboxShape[] = ["circle", "rounded"];

export const checkboxShapeOf = (value: string | undefined): CheckboxShape =>
	CHECKBOX_SHAPES.includes(value as CheckboxShape) ? (value as CheckboxShape) : "circle";

export function hourSetting(value: unknown, fallback: number): number {
	const n = typeof value === "number" ? value : Number(value);
	return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

/** Whole number in `0…max`. Anything else keeps the fallback. */
export function countSetting(value: unknown, fallback: number, max = 99): number {
	if (typeof value === "string" && value.trim() === "") return fallback;
	const n = typeof value === "number" ? value : Number(value);
	return Number.isInteger(n) && n >= 0 && n <= max ? n : fallback;
}

/**
 * Saved layout, sidebar order, the last open view and filter queries hold a project by name.
 * Point them at `to` after a rename. Returns whether anything changed.
 */
export function followProjectRename(s: Settings, from: string, to: string): boolean {
	if (!from || from === to) return false;
	let changed = false;
	const oldKey = `project:${from}`;
	const newKey = `project:${to}`;
	if (s.views[oldKey]) {
		if (!s.views[newKey]) s.views[newKey] = s.views[oldKey];
		delete s.views[oldKey];
		changed = true;
	}
	if (s.projectOrder.includes(from)) {
		s.projectOrder = s.projectOrder.map((n) => (n === from ? to : n));
		changed = true;
	}
	if (s.lastNav === oldKey) {
		s.lastNav = newKey;
		changed = true;
	}
	for (const f of s.filters) {
		const next = rewriteProjectQuery(f.query, from, to);
		if (next !== f.query) {
			f.query = next;
			changed = true;
		}
	}
	return changed;
}

/**
 * A goal's own layout, its place in the manual order and the last open view hold it by name.
 * Point them at `to` after a rename. Returns whether anything changed.
 */
export function followGoalRename(s: Settings, from: string, to: string): boolean {
	if (!from || from === to) return false;
	let changed = false;
	const oldKey = `goal:${from}`;
	const newKey = `goal:${to}`;
	if (s.views[oldKey]) {
		if (!s.views[newKey]) s.views[newKey] = s.views[oldKey];
		delete s.views[oldKey];
		changed = true;
	}
	const fromKey = goalKey(from);
	const toKey = goalKey(to);
	if (s.goalOrder.includes(fromKey)) {
		s.goalOrder = s.goalOrder.map((k) => (k === fromKey ? toKey : k));
		changed = true;
	}
	if (s.lastNav === oldKey) {
		s.lastNav = newKey;
		changed = true;
	}
	return changed;
}

/**
 * Saved layout, the last open view, pins, colours and filter queries hold a label by name.
 * Point them at `to` after a rename. Returns whether anything changed.
 */
export function followLabelRename(s: Settings, from: string, to: string): boolean {
	if (!from || from === to) return false;
	let changed = false;
	const oldKey = `label:${from}`;
	const newKey = `label:${to}`;
	if (s.views[oldKey]) {
		if (!s.views[newKey]) s.views[newKey] = s.views[oldKey];
		delete s.views[oldKey];
		changed = true;
	}
	for (const v of Object.values(s.views)) {
		if (v.label === from) {
			v.label = to;
			changed = true;
		}
	}
	if (s.pinnedLabels.includes(from)) {
		const next: string[] = [];
		for (const n of s.pinnedLabels) {
			const name = n === from ? to : n;
			if (!next.includes(name)) next.push(name);
		}
		s.pinnedLabels = next;
		changed = true;
	}
	if (Object.prototype.hasOwnProperty.call(s.labelColors, from)) {
		if (!Object.prototype.hasOwnProperty.call(s.labelColors, to)) s.labelColors[to] = s.labelColors[from];
		delete s.labelColors[from];
		changed = true;
	}
	if (s.lastNav === oldKey) {
		s.lastNav = newKey;
		changed = true;
	}
	for (const f of s.filters) {
		const next = rewriteLabelQuery(f.query, from, to);
		if (next !== f.query) {
			f.query = next;
			changed = true;
		}
	}
	return changed;
}

export const DEFAULT_SETTINGS: Settings = {
	inboxFile: "Obdoist/inbox.md",
	projectsFolder: "Obdoist/projects",
	membersFolder: "Obdoist/members",
	habitsFolder: "Obdoist/habits",
	notesFolder: "Obdoist/notes",
	goalsFolder: "Obdoist/goals",
	me: "",
	language: "auto",
	weekStart: 1,
	shadeRest: true,
	restStart: 0,
	restEnd: 8,
	allDayLimit: 3,
	allDayOpen: false,
	excludeFolders: "",
	lastNav: "today",
	sidebarCollapsed: false,
	swipeDrawer: true,
	sidebarColor: "accent",
	checkboxShape: "circle",
	views: {},
	goalsLayout: { ...DEFAULT_GOALS_LAYOUT },
	goalOrder: [],
	filters: [],
	projectOrder: [],
	filterOrder: [],
	pinnedFilters: [],
	pinnedLabels: [],
	labelColors: {},
	aiAccess: false,
	aiPort: 0,
	remindersOn: true,
	reminderTime: "09:00",
	defaultReminders: [],
	reminded: [],
	fundingSeen: false,
	deliverToken: "",
	deliverVaultKey: "",
	deliverRefSalt: "",
	deliverHour: "09:00",
	deliverLastError: "",
	deliverLastOk: "",
};

/** A saved listen port. Anything else means "pick one". */
export function portSetting(value: unknown): number {
	const n = typeof value === "number" ? value : Number(value);
	return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : 0;
}

function cleanPath(path: string): string {
	return path.trim().replace(/\\/g, "/").replace(/\/+$/, "");
}

/**
 * The inbox file as a markdown note: `Obdoist/inbox` is `Obdoist/inbox.md`. Without the extension
 * Obsidian does not treat the file as a note, so tasks written there were never read back.
 * An empty setting stays empty (the editor then falls back to its own default).
 */
export function inboxFileOf(raw: string): string {
	const p = cleanPath(raw);
	return p && !/\.md$/i.test(p) ? `${p}.md` : p;
}

/** Directory of a file path. Empty when the file sits at the vault root. */
function parentDir(path: string): string {
	const p = cleanPath(path);
	const i = p.lastIndexOf("/");
	return i === -1 ? "" : p.slice(0, i);
}

/** Inbox directory plus the projects, members, habits and notes folders. Empty entries are dropped. */
export function obdoistLocations(s: Settings): string[] {
	const dirs = [parentDir(s.inboxFile), s.projectsFolder, s.membersFolder, s.habitsFolder, s.notesFolder]
		.map(cleanPath)
		.filter(Boolean);
	return [...new Set(dirs)];
}

/**
 * Shared parent of the inbox file and the projects, members, habits and notes folders.
 * `Obdoist` with the defaults. Empty when those paths do not share a folder.
 */
export function obdoistFolder(s: Settings): string {
	const dirs = obdoistLocations(s);
	if (!dirs.length) return "";
	const split = dirs.map((d) => d.split("/"));
	const first = split[0];
	let n = 0;
	while (n < first.length && split.every((p) => p[n] === first[n])) n++;
	return first.slice(0, n).join("/");
}

function under(path: string, dir: string): boolean {
	return !!dir && (path === dir || path.startsWith(dir + "/"));
}

/**
 * A note Obdoist may read tasks from.
 * When the configured paths share a folder, that folder. Otherwise only those locations, never the whole vault.
 * The inbox file itself always counts, even if it sits outside the shared folder.
 */
export function inObdoistFolder(path: string, s: Settings): boolean {
	const p = cleanPath(path);
	const inbox = inboxFileOf(s.inboxFile);
	if (inbox && p === inbox) return true;
	const root = obdoistFolder(s);
	if (root) return under(p, root);
	return obdoistLocations(s).some((dir) => under(p, dir));
}

export const DEFAULT_VIEW: ViewState = {
	mode: "list",
	calRange: "month",
	ganttZoom: "week",
	groupBy: "none",
	sortBy: "priority",
	descending: true,
	priority: 0,
	label: "",
	assignee: "",
	hideBlocked: false,
	onlyInProgress: false,
	showCompleted: false,
	showCancelled: false,
};

export class ObdoistSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: ObdoistPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl: el } = this;
		el.empty();
		const s = this.plugin.settings;
		const save = async (reindex = false) => {
			await this.plugin.saveSettings();
			if (reindex) this.plugin.index.rebuild();
		};

		const folders = new SettingGroup(el).addClass("tdt-setting-group");
		const pathSetting = (
			name: string,
			desc: string,
			value: string,
			kind: "file" | "folder" | "folders",
			write: (v: string) => void,
		) => {
			folders.addSetting((setting) =>
				setting.setName(name).setDesc(desc).addText((x) => {
					x.setValue(value).onChange(async (v) => {
						write(v);
						await save(true);
					});
					attachPathSuggest(this.app, x.inputEl, kind);
				}),
			);
		};
		const folder = (v: string) => v.trim().replace(/\/+$/, "");
		pathSetting(t("set.inboxFile"), t("set.inboxFile.desc"), s.inboxFile, "file", (v) => { s.inboxFile = inboxFileOf(v); });
		pathSetting(t("set.projects"), t("set.projects.desc"), s.projectsFolder, "folder", (v) => { s.projectsFolder = folder(v); });
		pathSetting(t("set.members"), t("set.members.desc"), s.membersFolder, "folder", (v) => { s.membersFolder = folder(v); });
		pathSetting(t("set.habits"), t("set.habits.desc"), s.habitsFolder, "folder", (v) => { s.habitsFolder = folder(v); });
		pathSetting(t("set.notes"), t("set.notes.desc"), s.notesFolder, "folder", (v) => { s.notesFolder = folder(v); });
		pathSetting(t("set.goals"), t("set.goals.desc"), s.goalsFolder, "folder", (v) => { s.goalsFolder = folder(v); });
		pathSetting(t("set.exclude"), t("set.exclude.desc"), s.excludeFolders, "folders", (v) => { s.excludeFolders = v; });

		// "Me": the default member (author of your comments). Typing a new name creates the member note.
		this.plugin.index.refreshMembers();
		const meSetting = new Setting(el).setName(t("set.me"));
		const showMe = () => {
			const m = this.plugin.index.members.find((x) => x.key === memberKey(s.me));
			meSetting.setDesc(m ? `${t("set.me.desc")} ${m.name} · ${m.path}` : t("set.me.desc"));
			return m;
		};
		meSetting.addText((x) => {
			x.setPlaceholder(t("set.me.ph")).setValue(showMe()?.name ?? "");
			const list = el.createEl("datalist", { attr: { id: "tdt-members-list" } });
			for (const m of this.plugin.index.members) list.createEl("option", { value: m.name });
			x.inputEl.setAttr("list", "tdt-members-list");
			x.inputEl.addEventListener("change", async () => {
				const v = x.inputEl.value.trim();
				if (!v) s.me = "";
				else {
					const member = await this.plugin.editor.run(() => this.plugin.editor.createMember(v));
					if (!member) return;
					s.me = member.key;
					x.setValue(member.name);
				}
				await this.plugin.saveSettings();
				showMe();
				this.plugin.refreshViews();
			});
		});
		new Setting(el)
			.setName(t("set.weekStart"))
			.addDropdown((d) =>
				d
					.addOption("1", t("set.monday"))
					.addOption("0", t("set.sunday"))
					.setValue(String(s.weekStart))
					.onChange(async (v) => { s.weekStart = Number(v); await save(); this.plugin.refreshViews(); }),
			);
		const rest = new Setting(el).setName(t("set.restHours")).setDesc(t("set.restHours.desc"));
		const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
		rest.addDropdown((d) => {
			for (let h = 0; h < 24; h++) d.addOption(String(h), hourLabel(h));
			d.setValue(String(s.restStart)).onChange(async (v) => {
				s.restStart = Number(v);
				await save();
				this.plugin.refreshViews();
			});
			d.selectEl.setAttr("aria-label", t("set.restStart"));
		});
		rest.controlEl.createSpan({ cls: "tdt-rest-sep", text: "–" });
		rest.addDropdown((d) => {
			for (let h = 0; h < 24; h++) d.addOption(String(h), hourLabel(h));
			d.setValue(String(s.restEnd)).onChange(async (v) => {
				s.restEnd = Number(v);
				await save();
				this.plugin.refreshViews();
			});
			d.selectEl.setAttr("aria-label", t("set.restEnd"));
		});
		rest.addToggle((tog) => {
			tog.setValue(s.shadeRest).onChange(async (v) => {
				s.shadeRest = v;
				await save();
				this.plugin.refreshViews();
			});
			tog.toggleEl.setAttr("aria-label", t("set.restToggle"));
		});
		new SettingGroup(el)
			.addClass("tdt-setting-group")
			.addSetting((setting) =>
				setting.setName(t("set.allDayLimit")).setDesc(t("set.allDayLimit.desc")).addText((x) => {
					x.setValue(String(s.allDayLimit));
					x.inputEl.type = "number";
					x.inputEl.min = "0";
					x.inputEl.max = "99";
					x.inputEl.addEventListener("change", async () => {
						s.allDayLimit = countSetting(x.inputEl.value, DEFAULT_SETTINGS.allDayLimit);
						x.setValue(String(s.allDayLimit));
						await save();
						this.plugin.refreshViews();
					});
				}),
			)
			.addSetting((setting) =>
				setting
					.setName(t("set.allDayOpen"))
					.setDesc(t("set.allDayOpen.desc"))
					.addToggle((tog) =>
						tog.setValue(s.allDayOpen).onChange(async (v) => {
							s.allDayOpen = v;
							await save();
							this.plugin.refreshViews();
						}),
					),
			);
		new Setting(el)
			.setName(t("set.language"))
			.addDropdown((d) =>
				d
					.addOption("auto", "Auto")
					.addOption("es", "Español")
					.addOption("en", "English")
					.addOption("de", "Deutsch")
					.addOption("fr", "Français")
					.addOption("pt-BR", "Português (Brasil)")
					.setValue(s.language)
					.onChange(async (v) => { s.language = v as Settings["language"]; await save(); this.plugin.refreshViews(); }),
			);
		new SettingGroup(el)
			.addClass("tdt-setting-group")
			.addSetting((setting) =>
				setting
					.setName(t("set.sidebarColor"))
					.setDesc(t("set.sidebarColor.desc"))
					.addDropdown((d) =>
						d
							.addOption("accent", t("set.sidebarColor.accent"))
							.addOption("content", t("set.sidebarColor.content"))
							.addOption("obsidian", t("set.sidebarColor.obsidian"))
							.setValue(s.sidebarColor)
							.onChange(async (v) => { s.sidebarColor = v as Settings["sidebarColor"]; await save(); this.plugin.refreshViews(); }),
					),
			)
			.addSetting((setting) =>
				setting
					.setName(t("set.checkboxShape"))
					.setDesc(t("set.checkboxShape.desc"))
					.addDropdown((d) =>
						d
							.addOption("circle", t("set.checkboxShape.circle"))
							.addOption("rounded", t("set.checkboxShape.rounded"))
							.setValue(s.checkboxShape)
							.onChange(async (v) => { s.checkboxShape = v as Settings["checkboxShape"]; await save(); }),
					),
			);
		new Setting(el)
			.setName(t("set.swipeDrawer"))
			.setDesc(t("set.swipeDrawer.desc"))
			.addToggle((tg) => tg.setValue(s.swipeDrawer).onChange(async (v) => { s.swipeDrawer = v; await save(); }));
		const reminders = new SettingGroup(el).addClass("tdt-setting-group");
		reminders.addSetting((setting) =>
			setting
				.setName(t("set.remindersOn"))
				.setDesc(t("set.remindersOn.desc"))
				.addToggle((tg) => tg.setValue(s.remindersOn).onChange(async (v) => { s.remindersOn = v; await save(); })),
		);
		reminders.addSetting((setting) =>
			setting
				.setName(t("set.reminderTime"))
				.setDesc(t("set.reminderTime.desc"))
				.addText((x) => {
					x.inputEl.type = "time";
					x.setValue(s.reminderTime).onChange(async (v) => {
						const next = clockSetting(v, DEFAULT_SETTINGS.reminderTime);
						if (next !== v) x.setValue(next);
						s.reminderTime = next;
						await save();
					});
				}),
		);
		reminders.addSetting((setting) => {
			setting.setName(t("set.defaultReminders")).setDesc(t("set.defaultReminders.desc"));
			const holder = setting.settingEl.createDiv({ cls: "tdt-rem-editor" });
			const paintDefaults = () => {
				holder.empty();
				renderReminderEditor(holder, s.defaultReminders, (next) => {
					s.defaultReminders = next;
					void save().then(paintDefaults);
				});
			};
			paintDefaults();
		});

		if (!Platform.isDesktopApp) {
			new Setting(el).setName(t("set.ai")).setDesc(t("set.ai.desktop"));
			this.renderDeliver();
			this.mountFunding();
			return;
		}
		const address = this.plugin.mcpPort ? `http://127.0.0.1:${this.plugin.mcpPort}/mcp` : "";
		const aiDesc = !s.aiAccess
			? t("set.ai.desc")
			: this.plugin.mcpError
				? t("set.ai.failed", this.plugin.mcpError)
				: address
					? t("set.ai.address", address, `Obdoist — ${this.app.vault.getName()}`)
					: t("set.ai.desc");
		const ai = new Setting(el).setName(t("set.ai")).setDesc(aiDesc);
		ai.addToggle((tg) =>
			tg.setValue(s.aiAccess).onChange(async (v) => {
				s.aiAccess = v;
				await save();
				await this.plugin.syncMcp();
				this.display();
			}),
		);
		if (s.aiAccess && this.plugin.mcpPort) {
			ai.addButton((b) =>
				b.setButtonText(t("set.ai.copy")).onClick(async () => {
					const text = this.plugin.mcpClientConfig();
					if (!text) return;
					try {
						await copyText(text);
						new Notice(t("set.ai.copied"));
					} catch (e) {
						console.error("[obdoist] mcp", e);
						new Notice(t("set.ai.copyFailed"));
					}
				}),
			);
		}
		this.renderDeliver();
		this.mountFunding();
	}

	/** Account for the morning email. The local reminder watch does not read this. */
	private renderDeliver(): void {
		const s = this.plugin.settings;
		const group = new SettingGroup(this.containerEl).addClass("tdt-setting-group");
		group.addSetting((setting) => setting.setName(t("deliver.title")).setDesc(t("deliver.desc")));
		group.addSetting((setting) =>
			setting.setName(t("deliver.hour")).addText((x) => {
				x.inputEl.type = "time";
				x.setValue(s.deliverHour).onChange(async (v) => {
					const next = clockSetting(v, DEFAULT_SETTINGS.deliverHour);
					if (next !== v) x.setValue(next);
					s.deliverHour = next;
					await this.plugin.saveSettings();
				});
			}),
		);
		const connected = !!s.deliverToken;
		group.addSetting((setting) => {
			setting.setName(connected ? t("deliver.connected") : t("deliver.signIn"));
			if (s.deliverLastError) setting.setDesc(t("deliver.failed", s.deliverLastError));
			setting.addButton((b) =>
				b.setButtonText(connected ? t("deliver.manage") : t("deliver.signIn")).onClick(() => {
					openExternal(deliverAccountUrl(locale(), this.app.vault.getName()));
				}),
			);
			if (connected) {
				setting.addButton((b) =>
					b.setButtonText(t("deliver.disconnect")).onClick(async () => {
						s.deliverToken = "";
						s.deliverLastError = "";
						await this.plugin.saveSettings();
						this.display();
					}),
				);
			}
		});
	}

	/** Last block in the settings list. It stays; only the task-view note can be dismissed. */
	private mountFunding(): void {
		const funding = this.containerEl.createDiv({ cls: "tdt-setting-funding" });
		appendFundingNote(funding, {
			onLinkFollow: () => void this.dismissFundingFromSettings(),
		});
	}

	private async dismissFundingFromSettings(): Promise<void> {
		if (this.plugin.settings.fundingSeen) return;
		this.plugin.settings.fundingSeen = true;
		await this.plugin.saveSettings();
		this.plugin.refreshViews();
	}
}

declare const require: ((id: string) => { clipboard: { writeText: (s: string) => void } }) | undefined;

async function copyText(text: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		return;
	} catch {
		/* the desktop app can copy without the browser clipboard */
	}
	if (typeof require !== "function") throw new Error("clipboard");
	require("electron").clipboard.writeText(text);
}
