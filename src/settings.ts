import { App, PluginSettingTab, Setting } from "obsidian";
import type ObdoistPlugin from "./main";
import type { CustomFilter, ViewState } from "./model";
import { t } from "./i18n";
import { memberKey } from "./members";

export interface Settings {
	inboxFile: string;
	projectsFolder: string;
	/** folder whose notes are the members (people tasks can be assigned to) */
	membersFolder: string;
	/** key of the member that means "me" (default author of comments) */
	me: string;
	inboxScope: "all" | "file";
	language: "auto" | "es" | "en";
	weekStart: number;
	excludeFolders: string;
	lastNav: string;
	sidebarCollapsed: boolean;
	/** accent: tinted with the accent; content: same as the task list; obsidian: vault sidebar */
	sidebarColor: "accent" | "content" | "obsidian";
	/** complete-button shape: circle or rounded square */
	checkboxShape: CheckboxShape;
	views: Record<string, ViewState>;
	filters: CustomFilter[];
}

export type CheckboxShape = "circle" | "rounded";

const CHECKBOX_SHAPES: readonly CheckboxShape[] = ["circle", "rounded"];

export const checkboxShapeOf = (value: string | undefined): CheckboxShape =>
	CHECKBOX_SHAPES.includes(value as CheckboxShape) ? (value as CheckboxShape) : "circle";

export const DEFAULT_SETTINGS: Settings = {
	inboxFile: "Obdoist/inbox.md",
	projectsFolder: "Obdoist/projects",
	membersFolder: "Obdoist/members",
	me: "",
	inboxScope: "all",
	language: "auto",
	weekStart: 1,
	excludeFolders: "",
	lastNav: "today",
	sidebarCollapsed: false,
	sidebarColor: "accent",
	checkboxShape: "circle",
	views: {},
	filters: [],
};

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
	showCompleted: false,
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

		new Setting(el)
			.setName(t("set.inboxFile"))
			.setDesc(t("set.inboxFile.desc"))
			.addText((x) => x.setValue(s.inboxFile).onChange(async (v) => { s.inboxFile = v.trim(); await save(true); }));
		new Setting(el)
			.setName(t("set.inboxScope"))
			.setDesc(t("set.inboxScope.desc"))
			.addDropdown((d) =>
				d
					.addOption("all", t("set.inboxScope.all"))
					.addOption("file", t("set.inboxScope.file"))
					.setValue(s.inboxScope)
					.onChange(async (v) => { s.inboxScope = v as Settings["inboxScope"]; await save(true); }),
			);
		new Setting(el)
			.setName(t("set.projects"))
			.setDesc(t("set.projects.desc"))
			.addText((x) => x.setValue(s.projectsFolder).onChange(async (v) => { s.projectsFolder = v.trim().replace(/\/$/, ""); await save(true); }));
		new Setting(el)
			.setName(t("set.members"))
			.setDesc(t("set.members.desc"))
			.addText((x) => x.setValue(s.membersFolder).onChange(async (v) => { s.membersFolder = v.trim().replace(/\/$/, ""); await save(true); }));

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
			.setName(t("set.exclude"))
			.setDesc(t("set.exclude.desc"))
			.addText((x) => x.setValue(s.excludeFolders).onChange(async (v) => { s.excludeFolders = v; await save(true); }));
		new Setting(el)
			.setName(t("set.weekStart"))
			.addDropdown((d) =>
				d
					.addOption("1", t("set.monday"))
					.addOption("0", t("set.sunday"))
					.setValue(String(s.weekStart))
					.onChange(async (v) => { s.weekStart = Number(v); await save(); this.plugin.refreshViews(); }),
			);
		new Setting(el)
			.setName(t("set.language"))
			.addDropdown((d) =>
				d
					.addOption("auto", "Auto")
					.addOption("es", "Español")
					.addOption("en", "English")
					.setValue(s.language)
					.onChange(async (v) => { s.language = v as Settings["language"]; await save(); this.plugin.refreshViews(); }),
			);
		new Setting(el)
			.setName(t("set.sidebarColor"))
			.setDesc(t("set.sidebarColor.desc"))
			.addDropdown((d) =>
				d
					.addOption("accent", t("set.sidebarColor.accent"))
					.addOption("content", t("set.sidebarColor.content"))
					.addOption("obsidian", t("set.sidebarColor.obsidian"))
					.setValue(s.sidebarColor)
					.onChange(async (v) => { s.sidebarColor = v as Settings["sidebarColor"]; await save(); this.plugin.refreshViews(); }),
			);
		new Setting(el)
			.setName(t("set.checkboxShape"))
			.setDesc(t("set.checkboxShape.desc"))
			.addDropdown((d) =>
				d
					.addOption("circle", t("set.checkboxShape.circle"))
					.addOption("rounded", t("set.checkboxShape.rounded"))
					.setValue(s.checkboxShape)
					.onChange(async (v) => { s.checkboxShape = v as Settings["checkboxShape"]; await save(); }),
			);
	}
}
