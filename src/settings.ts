import { App, PluginSettingTab, Setting } from "obsidian";
import type ObdoistPlugin from "./main";
import type { ViewState } from "./model";
import { t } from "./i18n";

export interface Settings {
	inboxFile: string;
	archiveFile: string;
	projectsFolder: string;
	inboxScope: "all" | "file";
	language: "auto" | "es" | "en";
	weekStart: number;
	excludeFolders: string;
	lastNav: string;
	sidebarCollapsed: boolean;
	views: Record<string, ViewState>;
}

export const DEFAULT_SETTINGS: Settings = {
	inboxFile: "tasks/active.md",
	archiveFile: "tasks/archive.md",
	projectsFolder: "projects",
	inboxScope: "all",
	language: "auto",
	weekStart: 1,
	excludeFolders: "",
	lastNav: "today",
	sidebarCollapsed: false,
	views: {},
};

export const DEFAULT_VIEW: ViewState = {
	mode: "list",
	calRange: "month",
	groupBy: "none",
	sortBy: "priority",
	descending: true,
	priority: 0,
	label: "",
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
			.setName(t("set.archive"))
			.setDesc(t("set.archive.desc"))
			.addText((x) => x.setValue(s.archiveFile).onChange(async (v) => { s.archiveFile = v.trim(); await save(true); }));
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
	}
}
