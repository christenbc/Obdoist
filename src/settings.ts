import { App, Notice, Platform, PluginSettingTab, Setting, SettingGroup } from "obsidian";
import { dayHoursSetting, type DashBlock } from "./dashboard";
import type ObdoistPlugin from "./main";
import { asHandler } from "./dom";
import type { ReminderOffset, ViewState } from "./model";
import { locale, t, type LanguagePref } from "./i18n";
import { clockSetting } from "./reminders";
import { DEFAULT_GOALS_LAYOUT, goalKey, type GoalsLayout } from "./goals";
import { DEFAULT_HABITS_LAYOUT, type HabitsLayout } from "./habits";
import { renderReminderEditor } from "./views/ReminderEditor";
import { connectAccountUrl, openExternal } from "./connect/client";
import { uploadErrorText } from "./connect/errorText";
import { forgetColor } from "./colors";
import { FEED_COLORS, feedRequestUrl, type CalendarFeed } from "./ics";
import { openColorPopover } from "./views/ColorPicker";
import type { CalendarLink } from "./connect/calendarSync";
import type { CalendarProviderId } from "./connect/calendarPlan";
import { appendFundingNote } from "./views/FundingNote";
import { DEFAULT_EMAIL_PROP, memberKey } from "./members";
import { attachPathSuggest } from "./pathsuggest";

export interface Settings {
	inboxFile: string;
	projectsFolder: string;
	/** folder whose notes are the members (people tasks can be assigned to) */
	membersFolder: string;
	/** frontmatter property of a member note that holds their email. Obdoist Connect offers it when you invite them. */
	memberEmailProp: string;
	/** folder of the habit logs (one note per recurring task, one line per day) */
	habitsFolder: string;
	/** folder where a task dialog creates the note that holds attachments */
	notesFolder: string;
	/** folder of goal notes (`type: goal`). `Obdoist/goals` by default. Empty turns the page off. */
	goalsFolder: string;
	/** folder of the custom filters (one note per filter, `type: filter`). `Obdoist/filters` by default. Empty turns custom filters off. */
	filtersFolder: string;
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
	/** grid or a single line of day cells on the Habits page */
	habitsLayout: HabitsLayout;
	/** blocks of the Overview the user has hidden */
	dashHidden: DashBlock[];
	/** hours a day for tasks, the limit the Overview draws on each day. 0 = not set */
	dayHours: number;
	/** manual order of the goals (their keys); the rest follow alphabetically */
	goalOrder: string[];
	/** ids of the custom filters this user keeps in the sidebar. Personal: the filters themselves are notes. */
	sidebarFilters: string[];
	/** manual order of the sidebar's projects (names) and saved filters (ids); the rest follow alphabetically */
	projectOrder: string[];
	filterOrder: string[];
	/** built-in filter ids pinned in the sidebar, in that order */
	pinnedFilters: string[];
	/** label names pinned in the sidebar, in that order */
	pinnedLabels: string[];
	/** label name -> palette name or `#rrggbb` */
	labelColors: Record<string, string>;
	/** custom `#rrggbb` colours, newest first, shared by every colour picker */
	savedColors: string[];
	/** Subscribed calendars (ICS URLs), shown read only in the Calendar view. */
	calendarFeeds: CalendarFeed[];
	/** Obdoist Connect: keep a calendar for this vault in Google or Outlook with the tasks that have a date, and take what changes there back. */
	calendarSync: boolean;
	/** id of the saved filter that picks the tasks. Empty means every task with a date. */
	calendarFilter: string;
	calendarTitle: "task" | "generic";
	/** minutes, for a task with no ⏱️ */
	calendarDuration: number;
	/** who reminds for a synced task: the calendar and Obdoist, the calendar only, or Obdoist only */
	calendarReminders: "both" | "calendar" | "obdoist";
	/** the last connections the server reported. Not secret. */
	calendarLinks: CalendarLink[];
	calendarOffered: CalendarProviderId[];
	/** the server may hold events from this vault */
	calendarUploaded: boolean;
	/** tasks whose event was deleted on a calendar, as the server last said */
	calendarDeleted: string[];
	calendarLastOk: string;
	calendarLastError: string;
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
	/** Device token from the server. Empty means the paid path is off. Kept in secret storage, not in `data.json` (see `connect/token.ts`). */
	accountToken: string;
	/** Random id for this vault, sent with every upload so the server keeps each vault's reminders apart on a shared account. Not a secret. */
	vaultKey: string;
	/** Random salt kept in this vault and never sent. It turns a task's identity into the opaque `ref` in an email link, so the server cannot test a guessed path against it. */
	refSalt: string;
	/** Local clock for the morning email. `HH:mm`. */
	digestHour: string;
	/** HTTP status or "network" from the last failed upload. Empty when the last one worked. */
	connectLastError: string;
	/** ISO time of the last accepted upload. */
	connectLastOk: string;
	/** port the server last bound. 0 picks one from the vault path. Not a secret. */
	aiPort: number;
}

export type CheckboxShape = "circle" | "rounded";

const CHECKBOX_SHAPES: readonly CheckboxShape[] = ["circle", "rounded"];

/** Obdoist Connect is not open to users yet, so its settings card only says so. */
const CONNECT_AVAILABLE = false;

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
 * Saved layout, sidebar order and the last open view hold a project by name.
 * Point them at `to` after a rename. Returns whether anything changed.
 * Filter queries live in notes: `TaskEditor.rewriteFilterQueries` follows the rename there.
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
 * Saved layout, the last open view, pins and colours hold a label by name.
 * Point them at `to` after a rename. Returns whether anything changed.
 * Filter queries live in notes: `TaskEditor.rewriteFilterQueries` follows the rename there.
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
	return changed;
}

export const DEFAULT_SETTINGS: Settings = {
	inboxFile: "Obdoist/inbox.md",
	projectsFolder: "Obdoist/projects",
	membersFolder: "Obdoist/members",
	memberEmailProp: "email",
	habitsFolder: "Obdoist/habits",
	notesFolder: "Obdoist/notes",
	goalsFolder: "Obdoist/goals",
	filtersFolder: "Obdoist/filters",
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
	habitsLayout: { ...DEFAULT_HABITS_LAYOUT },
	dashHidden: [],
	dayHours: 0,
	goalOrder: [],
	sidebarFilters: [],
	projectOrder: [],
	filterOrder: [],
	pinnedFilters: [],
	pinnedLabels: [],
	labelColors: {},
	savedColors: [],
	calendarFeeds: [],
	calendarSync: false,
	calendarFilter: "",
	calendarTitle: "task",
	calendarDuration: 30,
	calendarReminders: "both",
	calendarLinks: [],
	calendarOffered: [],
	calendarUploaded: false,
	calendarDeleted: [],
	calendarLastOk: "",
	calendarLastError: "",
	aiAccess: false,
	aiPort: 0,
	remindersOn: true,
	reminderTime: "09:00",
	defaultReminders: [],
	reminded: [],
	fundingSeen: false,
	accountToken: "",
	vaultKey: "",
	refSalt: "",
	digestHour: "09:00",
	connectLastError: "",
	connectLastOk: "",
};

/** A saved listen port. Anything else means "pick one". */
export function portSetting(value: unknown): number {
	const n = typeof value === "number" ? value : Number(value);
	return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : 0;
}

/**
 * A path inside the vault. `..` is dropped entirely: `normalizePath` does not resolve it, so a folder
 * setting could otherwise point a write outside the folders the user named.
 */
export function safeVaultPath(raw: string): string {
	const kept: string[] = [];
	for (const part of raw.trim().replace(/\\/g, "/").split("/")) {
		if (!part || part === ".") continue;
		if (part === ".." || part.includes("\0")) return "";
		kept.push(part);
	}
	return kept.join("/");
}

function cleanPath(path: string): string {
	return safeVaultPath(path);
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
			if (reindex) void this.plugin.index.rebuild();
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
		const folder = (v: string) => safeVaultPath(v);
		pathSetting(t("set.inboxFile"), t("set.inboxFile.desc"), s.inboxFile, "file", (v) => { s.inboxFile = inboxFileOf(v); });
		pathSetting(t("set.projects"), t("set.projects.desc"), s.projectsFolder, "folder", (v) => { s.projectsFolder = folder(v); });
		pathSetting(t("set.members"), t("set.members.desc"), s.membersFolder, "folder", (v) => { s.membersFolder = folder(v); });
		folders.addSetting((setting) =>
			setting.setName(t("set.memberEmail")).setDesc(t("set.memberEmail.desc")).addText((x) => {
				x.setPlaceholder(DEFAULT_EMAIL_PROP).setValue(s.memberEmailProp);
				x.inputEl.addEventListener("change", asHandler(async () => {
					s.memberEmailProp = x.inputEl.value.trim() || DEFAULT_EMAIL_PROP;
					x.setValue(s.memberEmailProp);
					await save(true);
				}));
			}),
		);
		pathSetting(t("set.habits"), t("set.habits.desc"), s.habitsFolder, "folder", (v) => { s.habitsFolder = folder(v); });
		pathSetting(t("set.notes"), t("set.notes.desc"), s.notesFolder, "folder", (v) => { s.notesFolder = folder(v); });
		pathSetting(t("set.goals"), t("set.goals.desc"), s.goalsFolder, "folder", (v) => { s.goalsFolder = folder(v); });
		pathSetting(t("set.filters"), t("set.filters.desc"), s.filtersFolder, "folder", (v) => { s.filtersFolder = folder(v); });
		pathSetting(t("set.exclude"), t("set.exclude.desc"), s.excludeFolders, "folders", (v) => {
			s.excludeFolders = v.split(",").map((part) => safeVaultPath(part)).filter(Boolean).join(", ");
		});

		// "Me": the default member (author of your comments). Typing a new name creates the member note.
		this.plugin.index.refreshMembers();
		this.plugin.applyMe();
		const meSetting = new Setting(el).setName(t("set.me"));
		const showMe = () => {
			const m = this.plugin.index.members.find((x) => x.key === memberKey(s.me));
			const source = this.plugin.meSource;
			const desc = source === "account" ? t("set.me.account", this.plugin.accountEmail) : source === "unmatched" ? t("set.me.unmatched", this.plugin.accountEmail) : t("set.me.desc");
			meSetting.setDesc(m ? `${desc} ${m.name} · ${m.path}` : desc);
			return m;
		};
		meSetting.addText((x) => {
			x.setPlaceholder(t("set.me.ph")).setValue(showMe()?.name ?? "");
			const list = el.createEl("datalist", { attr: { id: "tdt-members-list" } });
			for (const m of this.plugin.index.members) list.createEl("option", { value: m.name });
			x.inputEl.setAttr("list", "tdt-members-list");
			x.setDisabled(this.plugin.meSource !== "manual");
			x.inputEl.addEventListener("change", asHandler(async () => {
				const v = x.inputEl.value.trim();
				if (!v) this.plugin.setMe("");
				else {
					const member = await this.plugin.editor.run(() => this.plugin.editor.createMember(v));
					if (!member) return;
					this.plugin.setMe(member.key);
					x.setValue(member.name);
				}
				await this.plugin.saveSettings();
				showMe();
				this.plugin.refreshViews();
			}));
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
		new Setting(el)
			.setName(t("set.dayHours"))
			.setDesc(t("set.dayHours.desc"))
			.addText((x) => {
				const show = () => x.setValue(s.dayHours ? String(s.dayHours) : "");
				show();
				x.setPlaceholder("—");
				x.inputEl.type = "number";
				x.inputEl.min = "0";
				x.inputEl.max = "24";
				x.inputEl.step = "0.5";
				x.inputEl.addEventListener("change", asHandler(async () => {
					s.dayHours = dayHoursSetting(x.inputEl.value);
					show();
					await save();
					this.plugin.refreshViews();
				}));
			});
		new SettingGroup(el)
			.addClass("tdt-setting-group")
			.addSetting((setting) =>
				setting.setName(t("set.allDayLimit")).setDesc(t("set.allDayLimit.desc")).addText((x) => {
					x.setValue(String(s.allDayLimit));
					x.inputEl.type = "number";
					x.inputEl.min = "0";
					x.inputEl.max = "99";
					x.inputEl.addEventListener("change", asHandler(async () => {
						s.allDayLimit = countSetting(x.inputEl.value, DEFAULT_SETTINGS.allDayLimit);
						x.setValue(String(s.allDayLimit));
						await save();
						this.plugin.refreshViews();
					}));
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
		this.renderSavedColors(el);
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
			this.renderCalendars();
			this.renderConnect();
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
		this.renderCalendars();
		this.renderConnect();
		this.mountFunding();
	}

	/** Subscribed calendars. The URL is a secret: it goes to the device's secret storage when Obsidian has one. */
	/** Custom colours the pickers offer again. A click removes one. */
	private renderSavedColors(el: HTMLElement): void {
		const s = this.plugin.settings;
		const setting = new Setting(el).setName(t("set.savedColors")).setDesc(t("set.savedColors.desc"));
		const box = setting.settingEl.createDiv({ cls: "tdt-saved-colors" });
		if (!s.savedColors.length) {
			box.createSpan({ cls: "tdt-muted", text: t("set.savedColors.empty") });
			return;
		}
		for (const hex of s.savedColors) {
			const b = box.createEl("button", {
				cls: "tdt-swatch tdt-fcolor-custom",
				attr: { type: "button", "aria-label": t("color.forget"), title: hex },
			});
			b.style.setProperty("--tdt-fc", hex);
			b.addEventListener("click", asHandler(async () => {
				s.savedColors = forgetColor(s.savedColors, hex);
				await this.plugin.saveSettings();
				this.display();
			}));
		}
	}

	private renderCalendars(): void {
		const s = this.plugin.settings;
		const group = new SettingGroup(this.containerEl).addClass("tdt-setting-group");
		group.addSetting((setting) => setting.setName(t("set.cal.title")).setDesc(t("set.cal.desc")));
		const persist = async () => {
			await this.plugin.saveSettings();
			this.plugin.refreshViews();
		};
		for (const feed of s.calendarFeeds) {
			const missing = !!feed.secret && !this.plugin.feedUrl(feed);
			const err = this.plugin.ics.errorOf(feed.id);
			group.addSetting((setting) => {
				setting.settingEl.addClass("tdt-feed-row");
				setting.setName(feed.name || t("cal.ext.feed"));
				setting.setDesc(missing ? t("set.cal.missing") : err ? t("set.cal.failed", err) : feed.secret ? t("set.cal.secret") : t("set.cal.plain"));
				// the URL stays hidden once saved. Only a feed whose secret is missing on this device asks for it again.
				if (missing) {
					setting.addText((x) => {
						x.setPlaceholder(t("set.cal.url")).setValue("");
						x.inputEl.type = "password";
						x.inputEl.autocomplete = "off";
						x.inputEl.addEventListener("change", asHandler(async () => {
							const url = x.inputEl.value.trim();
							if (!url) return;
							if (!feedRequestUrl(url)) {
								new Notice(t("set.cal.badUrl"));
								return;
							}
							this.plugin.setFeedUrl(feed, url);
							x.setValue("");
							await persist();
							void this.plugin.ics.refresh(true).then(() => this.plugin.refreshViews());
							this.display();
						}));
					});
				}
				setting.addExtraButton((b) =>
					b
						.setIcon("refresh-cw")
						.setTooltip(t("set.cal.refresh"))
						.onClick(() => void this.plugin.ics.refresh(true).then(() => { this.plugin.refreshViews(); this.display(); })),
				);
				setting.addText((x) => {
					x.setValue(feed.name).onChange(async (v) => { feed.name = v; await this.plugin.saveSettings(); });
					x.inputEl.setAttr("aria-label", t("set.cal.name"));
				});
				const colorBtn = setting.controlEl.createEl("button", {
					cls: "tdt-swatch tdt-fcolor-custom",
					attr: { type: "button", "aria-label": t("color.custom") },
				});
				colorBtn.style.setProperty("--tdt-fc", feed.color);
				colorBtn.addEventListener("click", () => {
					openColorPopover(colorBtn, {
						value: feed.color,
						asHex: true,
						saved: this.plugin.settings.savedColors,
						onPick: (color) => {
							if (!color) return;
							feed.color = color;
							colorBtn.style.setProperty("--tdt-fc", color);
							void persist();
						},
						onRemember: (hex) => void this.plugin.rememberSavedColor(hex),
						onForget: (hex) => void this.plugin.forgetSavedColor(hex),
					});
				});
				setting.addToggle((tg) => tg.setValue(feed.enabled).onChange(async (v) => { feed.enabled = v; await persist(); void this.plugin.ics.refresh().then(() => this.plugin.refreshViews()); }));
				setting.addExtraButton((b) =>
					b
						.setIcon("trash")
						.setTooltip(t("set.cal.remove"))
						.onClick(async () => {
							this.plugin.dropFeedUrl(feed);
							s.calendarFeeds = s.calendarFeeds.filter((f) => f.id !== feed.id);
							await persist();
							void this.plugin.ics.refresh().then(() => this.plugin.refreshViews());
							this.display();
						}),
				);
			});
		}
		let name = "";
		let url = "";
		group.addSetting((setting) => {
			setting.setName(t("set.cal.add"));
			setting.addText((x) => {
				x.setPlaceholder(t("set.cal.name")).onChange((v) => { name = v; });
			});
			setting.addText((x) => {
				x.setPlaceholder(t("set.cal.url")).onChange((v) => { url = v; });
				x.inputEl.type = "password";
				x.inputEl.autocomplete = "off";
			});
			setting.addButton((b) =>
				b.setButtonText(t("set.cal.addBtn")).setCta().onClick(async () => {
					const clean = url.trim();
					if (!feedRequestUrl(clean)) {
						new Notice(t("set.cal.badUrl"));
						return;
					}
					const feed: CalendarFeed = {
						id: crypto.randomUUID().slice(0, 8),
						name: name.trim() || t("cal.ext.feed"),
						url: "",
						color: FEED_COLORS[s.calendarFeeds.length % FEED_COLORS.length],
						enabled: true,
					};
					this.plugin.setFeedUrl(feed, clean);
					s.calendarFeeds = [...s.calendarFeeds, feed];
					await persist();
					void this.plugin.ics.refresh(true).then(() => { this.plugin.refreshViews(); this.display(); });
					this.display();
				}),
			);
		});
	}

	/** Tasks with a date and a time on a calendar named Obdoist in Google or Outlook, and its moves back into the tasks. */
	private renderCalendarSync(group: SettingGroup): void {
		const s = this.plugin.settings;
		// Signed out, the one Sign in button above carries the note: a second button here would do the same.
		if (!s.accountToken) return;
		const sync = this.plugin.calendarSync;
		// what the server says now: a connection made in the browser shows up when the tab is opened
		const before = JSON.stringify([s.calendarLinks, s.calendarOffered, sync?.guest]);
		void sync?.loadLinks().then(() => {
			if (JSON.stringify([s.calendarLinks, s.calendarOffered, sync?.guest]) !== before) this.display();
		});
		// the calendars come with a subscription
		if (sync?.guest) return;
		const save = async () => {
			await this.plugin.saveSettings();
			void sync?.run();
		};
		const providers: Array<{ id: CalendarProviderId; name: string }> = [
			{ id: "google", name: t("cal.sync.google") },
			{ id: "microsoft", name: t("cal.sync.microsoft") },
		];
		let shown = 0;
		for (const p of providers) {
			const link = s.calendarLinks.find((l) => l.provider === p.id);
			if (!link && !s.calendarOffered.includes(p.id)) continue;
			shown++;
			group.addSetting((setting) => {
				setting.setName(p.name);
				setting.setDesc(!link ? t("cal.sync.none") : link.status === "reauth" ? t("cal.sync.reauth") : t("cal.sync.connectedAs", link.email || "—", link.calendarName));
				setting.addButton((b) => {
					b.setButtonText(!link ? t("cal.sync.connect") : link.status === "reauth" ? t("cal.sync.reconnect") : t("cal.sync.manage"));
					if (!link || link.status === "reauth") b.setCta();
					// The vault already has a token, so the page opens without ?vault= and does not offer to connect it again.
					b.onClick(() => openExternal(connectAccountUrl(locale())));
				});
			});
		}
		if (!shown) {
			group.addSetting((setting) => setting.setDesc(t("cal.sync.unavailable")));
			return;
		}
		if (!s.calendarLinks.length) return;
		group.addSetting((setting) =>
			setting.setName(t("cal.sync.on")).setDesc(t("cal.sync.on.desc")).addToggle((tg) =>
				tg.setValue(s.calendarSync).onChange(async (v) => {
					s.calendarSync = v;
					await save();
					this.display();
				}),
			),
		);
		if (!s.calendarSync) return;
		group.addSetting((setting) =>
			setting.setName(t("cal.sync.filter")).setDesc(t("cal.sync.filter.desc")).addDropdown((d) => {
				d.addOption("", t("cal.sync.filter.all"));
				const filters = this.plugin.index.filters;
				for (const f of filters) d.addOption(f.id, f.name);
				if (s.calendarFilter && !filters.some((f) => f.id === s.calendarFilter)) d.addOption(s.calendarFilter, t("cal.sync.filter.gone"));
				d.setValue(s.calendarFilter).onChange(async (v) => {
					s.calendarFilter = v;
					await save();
				});
			}),
		);
		group.addSetting((setting) =>
			setting.setName(t("cal.sync.titleMode")).setDesc(t("cal.sync.titleMode.desc")).addDropdown((d) =>
				d
					.addOption("task", t("cal.sync.titleMode.task"))
					.addOption("generic", t("cal.sync.titleMode.generic"))
					.setValue(s.calendarTitle)
					.onChange(async (v) => {
						s.calendarTitle = v === "generic" ? "generic" : "task";
						await save();
					}),
			),
		);
		group.addSetting((setting) =>
			setting.setName(t("cal.sync.duration")).setDesc(t("cal.sync.duration.desc")).addText((x) => {
				x.inputEl.type = "number";
				x.inputEl.min = "5";
				x.inputEl.max = "480";
				x.setValue(String(s.calendarDuration)).onChange(async (v) => {
					const n = Number(v);
					if (!Number.isInteger(n) || n < 5 || n > 480) return;
					s.calendarDuration = n;
					await save();
				});
			}),
		);
		group.addSetting((setting) =>
			setting.setName(t("cal.sync.reminders")).setDesc(t("cal.sync.reminders.desc")).addDropdown((d) =>
				d
					.addOption("both", t("cal.sync.reminders.both"))
					.addOption("calendar", t("cal.sync.reminders.calendar"))
					.addOption("obdoist", t("cal.sync.reminders.obdoist"))
					.setValue(s.calendarReminders)
					.onChange(async (v) => {
						s.calendarReminders = v === "calendar" || v === "obdoist" ? v : "both";
						await save();
						// the email's bells and the local watch read this too
						this.plugin.index.trigger("changed");
					}),
			),
		);
		group.addSetting((setting) => {
			const when = s.calendarLastOk ? new Date(s.calendarLastOk).toLocaleString() : "";
			setting.setName(t("cal.sync.status")).setDesc(s.calendarLastError ? uploadErrorText(s.calendarLastError, "cal.sync.failed") : when ? t("cal.sync.last", when) : t("cal.sync.never"));
			setting.addButton((b) =>
				b.setButtonText(t("cal.sync.now")).onClick(async () => {
					await sync?.run(true);
					this.display();
				}),
			);
		});
	}

	/** One card for the Obdoist account: the sign-in and the calendar sync. The morning email hour is set on the account page. */
	private renderConnect(): void {
		const s = this.plugin.settings;
		const group = new SettingGroup(this.containerEl).addClass("tdt-setting-group");
		group.addSetting((setting) => setting.setName(t("connect.card.title")).setDesc(t("connect.card.desc")));
		// Connect is not open to users yet. Flip this to bring back the sign-in and the calendar sync below.
		if (!CONNECT_AVAILABLE) {
			group.addSetting((setting) => setting.setName(t("connect.comingSoon")));
			return;
		}
		const connected = !!s.accountToken;
		const guest = this.plugin.calendarSync?.guest === true;
		group.addSetting((setting) => {
			setting.setName(guest ? t("connect.guest") : connected ? t("connect.connected") : t("connect.signIn"));
			if (guest) setting.setDesc(t("connect.guest.desc"));
			else if (s.connectLastError) setting.setDesc(uploadErrorText(s.connectLastError, "connect.failed"));
			else if (!connected) setting.setDesc(t("cal.sync.needAccount"));
			setting.addButton((b) =>
				b.setButtonText(connected ? t("connect.manage") : t("connect.signIn")).onClick(() => {
					this.plugin.armConnect();
					openExternal(connectAccountUrl(locale(), connected ? undefined : this.app.vault.getName()));
				}),
			);
			if (connected) {
				setting.addButton((b) =>
					b.setButtonText(t("connect.disconnect")).onClick(async () => {
						await this.plugin.disconnectAccount();
						this.display();
					}),
				);
			}
		});
		this.renderCalendarSync(group);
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
