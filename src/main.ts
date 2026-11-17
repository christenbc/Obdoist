import { Notice, Plugin, WorkspaceLeaf } from "obsidian";
import { TaskEditor } from "./editor";
import { setLanguage, t } from "./i18n";
import { TaskIndex } from "./index";
import { cleanLabelColors } from "./codec";
import { isBuiltinFilterId } from "./model";
import { translateLegacyQuery } from "./query";
import { QuickAddModal, type QuickAddPrefill } from "./quickadd";
import { checkboxShapeOf, countSetting, DEFAULT_SETTINGS, hourSetting, ObdoistSettingTab, type Settings } from "./settings";
import { TasksView, VIEW_TYPE } from "./views/TasksView";
import { hideUndoToast, showUndoToast } from "./views/UndoToast";

export default class ObdoistPlugin extends Plugin {
	settings!: Settings;
	index!: TaskIndex;
	editor!: TaskEditor;

	async onload(): Promise<void> {
		// Keep startup minimal: no vault scanning here. The index builds
		// lazily the first time a view is opened.
		const saved = (await this.loadData()) as Partial<Settings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(saved ?? {}), views: { ...(saved?.views ?? {}) } };
		const legacy = this.settings as unknown as Record<string, unknown>;
		delete legacy.archiveFile; // removed setting
		const droppedInboxScope = saved != null && "inboxScope" in saved;
		delete legacy.inboxScope;
		const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
		this.settings.projectOrder = strings(saved?.projectOrder);
		this.settings.filterOrder = strings(saved?.filterOrder);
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
		this.settings.checkboxShape = checkboxShapeOf(this.settings.checkboxShape);
		this.settings.shadeRest = this.settings.shadeRest !== false;
		this.settings.restStart = hourSetting(this.settings.restStart, DEFAULT_SETTINGS.restStart);
		this.settings.restEnd = hourSetting(this.settings.restEnd, DEFAULT_SETTINGS.restEnd);
		this.settings.allDayLimit = countSetting(this.settings.allDayLimit, DEFAULT_SETTINGS.allDayLimit);
		this.settings.allDayOpen = this.settings.allDayOpen === true;
		if (upgraded || droppedInboxScope) void this.saveSettings();
		setLanguage(this.settings.language);
		this.applyCheckboxShape();

		this.index = new TaskIndex(this.app, () => this.settings);
		this.index.attach(this);
		this.editor = new TaskEditor(this.app, this.index, () => this.settings);
		// every change offers to be undone
		this.editor.onCommit = (entry) => showUndoToast(entry.label, () => void this.undoLast());

		this.registerView(VIEW_TYPE, (leaf) => new TasksView(leaf, this));
		this.addRibbonIcon("check-circle-2", t("view.openCmd"), () => void this.activateView());

		this.addCommand({ id: "open", name: t("view.openCmd"), callback: () => void this.activateView() });
		this.addCommand({ id: "undo", name: t("undo.cmd"), callback: () => void this.undoLast() });
		this.addCommand({ id: "quick-add", name: t("view.quickAdd"), callback: () => this.openQuickAdd() });
		for (const [id, nav] of [
			["go-inbox", "inbox"],
			["go-today", "today"],
			["go-upcoming", "upcoming"],
		] as const) {
			this.addCommand({
				id,
				name: `${t("view.openCmd")}: ${t(`nav.${nav}`)}`,
				callback: () => void this.activateView(nav),
			});
		}
		this.addSettingTab(new ObdoistSettingTab(this.app, this));
	}

	onunload(): void {
		document.body.classList.remove("tdt-check-circle", "tdt-check-rounded", "tdt-check-square");
		this.app.workspace.detachLeavesOfType(VIEW_TYPE);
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

	refreshViews(): void {
		setLanguage(this.settings.language);
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			(leaf.view as TasksView).refresh?.();
		}
	}
}
