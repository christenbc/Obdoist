import { ItemView, Menu, Notice, Platform, TFile, WorkspaceLeaf, setIcon, type EventRef } from "obsidian";
import { blocksSoon, type DashBlock } from "../dashboard";
import { addDays, today } from "../dates";
import { bestDayStreak, doneCount, fundingDue } from "../funding";
import { clearRecentlyDone, countOpen, groupTasks, overdueTasks, sectionGroups, selectTasks, taskDate, taskMatchesQuery } from "../filters";
import { taskDeadline } from "../taskdates";
import { t } from "../i18n";
import { appendHighlighted, renderInline } from "../inline";
import type ObdoistPlugin from "../main";
import { BUILTIN_FILTER_IDS, isBuiltinFilterId, navKey, type BuiltinFilterId, type CustomFilter, type NavTarget, type Task, type ViewState } from "../model";
import { compileFilter, matchesSearch } from "../query";
import { inSidebar } from "../filternotes";
import { TaskEditor } from "../editor";
import { DEFAULT_VIEW, followGoalRename, followLabelRename, followProjectRename } from "../settings";
import { renderBoard } from "./BoardView";
import { conceptHelpButton } from "./ConceptHelp";
import { renderDashboard, type DashState } from "./DashboardView";
import { openDashLayoutMenu } from "./DashLayoutMenu";
import { renderGoalBanner, renderGoalHabits, renderGoalMissing, renderGoals, type GoalPeople, type LinkedHabit } from "./GoalsView";
import { GoalDialog, goalCoverSrc } from "./GoalDialog";
import { DEFAULT_GOALS_LAYOUT, goalKey, type Goal, type GoalsLayout } from "../goals";
import { habitsPending, habitStats, habitsLayoutOf, type HabitsLayout } from "../habits";
import { FilterDialog } from "./FilterDialog";
import { memberKey, memberReferences } from "../members";
import { memberAvatar } from "./Avatar";
import { renderAvatar } from "./Avatar";
import { confirmDeleteMember, MemberDialog } from "./MemberDialog";
import { attachLinkSuggest } from "./LinkSuggest";
import { promptSection } from "./Prompt";
import { renderCalendar } from "./CalendarView";
import { renderGantt } from "./GanttView";
import { renderHabits, type HabitTaskLink } from "./HabitsView";
import { openHabitsLayoutMenu } from "./HabitsLayoutMenu";
import { compareTitles, plainTitle } from "../parentmatch";
import { effectiveTarget, type HabitState } from "../habitlog";
import { parseRecurrence } from "../recurrence";
import { renderGoalsGantt } from "./GoalsGanttView";
import { appendFundingNote } from "./FundingNote";
import { openGoalsLayoutMenu } from "./GoalsLayoutMenu";
import { linkExistingButton } from "./LinkGoalTasks";
import { openLayoutMenu } from "./LayoutMenu";
import { renderList } from "./ListView";
import { TaskDetailModal } from "./TaskDetail";
import { applyToDragged, blockerNames, currentDrag, endTaskDrag, submenu, toggleTask, type UICtx } from "./TaskRow";
import { armPlaceLink, clearPlaceLink, tasksToRelocate } from "./relocate";
import { endSelection, openBulkMenu, renderBulkBar, type BulkHost } from "./BulkBar";
import { rescheduleButton } from "./Reschedule";
import { Selection } from "./selection";
import { enableDrawerSwipe } from "./drawerswipe";
import { enableSidebarResize } from "./sidebarwidth";
import type { ProjectNode } from "../projects";
import { moveInOrder, neighbour, sortByOrder } from "../order";
import { applyColor, normalizeColor } from "../colors";
import { labelColor } from "../codec";
import { colorMenuItem, openColorPopover } from "./ColorPicker";
import { activeViewFilters, clearAll, type ActiveViewFilter } from "../viewfilters";

export const VIEW_TYPE = "obdoist-view";

/** The sidebar row being dragged to a new place (dataTransfer data is unreadable during dragover). */
let draggedNav: { group: string; key: string } | null = null;

/** The tab history of a leaf. Obsidian does not type it, so the parts used here are listed. */
interface HistoryLeaf {
	on(name: "history-change", callback: () => void): EventRef;
	history?: {
		back?: () => unknown;
		forward?: () => unknown;
		backHistory?: unknown[];
		forwardHistory?: unknown[];
	};
}

/**
 * What a pane remembers of its screens. Opening a note in the same tab destroys the view, and going
 * back builds a new one, so this outlives the view: it is kept per tab.
 */
interface PaneMemory {
	/** Vertical scroll of each screen, so back/forward returns to where it was left. */
	content: Map<string, number>;
	/** Horizontal scroll of a board on that screen. */
	board: Map<string, number>;
	sidebar: number;
	/** Per-view text filter. Not written to settings. */
	queries: Map<string, string>;
	dash: DashState;
}
const paneMemory = new WeakMap<WorkspaceLeaf, PaneMemory>();
/** The last view that closed. A phone may bring Obdoist back in another tab, which then starts from these scrolls. */
let lastClosed: PaneMemory | undefined;

function memoryOf(leaf: WorkspaceLeaf): PaneMemory {
	let m = paneMemory.get(leaf);
	if (!m) {
		m = { content: new Map(lastClosed?.content), board: new Map(lastClosed?.board), sidebar: lastClosed?.sidebar ?? 0, queries: new Map(), dash: { allProjects: false, graph: {} } };
		paneMemory.set(leaf, m);
	}
	return m;
}

const historyLeaf = (leaf: WorkspaceLeaf): HistoryLeaf => leaf as unknown as HistoryLeaf;

/** An open task that still repeats: it writes its habit log. */
const isLiveHabit = (task: Task): boolean => !task.done && !task.cancelled && !!task.recurrence && !!parseRecurrence(task.recurrence);

const COMPACT_W = 640;
const NARROW_W = 900;

export function parseNav(key: string | undefined): NavTarget {
	if (!key) return { type: "today" };
	if (key.startsWith("project:")) return { type: "project", name: key.slice(8) };
	if (key.startsWith("label:")) return { type: "label", name: key.slice(6) };
	if (key.startsWith("custom:")) return { type: "custom", id: key.slice(7) };
	if (key.startsWith("habit:")) return { type: "habit", id: key.slice(6) };
	if (key.startsWith("goal:")) return { type: "goal", name: key.slice(5) };
	if (key.startsWith("filter:")) return { type: "filter", id: key.slice(7) as "p1" };
	if (key === "inbox" || key === "today" || key === "upcoming" || key === "dashboard" || key === "goals" || key === "habits" || key === "filters" || key === "members" || key === "completed") return { type: key };
	return { type: "today" };
}

export class TasksView extends ItemView {
	private nav: NavTarget;
	private rootEl!: HTMLElement;
	private sidebarEl!: HTMLElement;
	/** apply the width the user gave the sidebar, as far as the pane allows */
	private fitSidebar?: () => void;
	private mainEl!: HTMLElement;
	private topEl!: HTMLElement;
	private fundingEl!: HTMLElement;
	private contentEl2!: HTMLElement;
	private compact = false;
	private backBtn?: HTMLButtonElement;
	private fwdBtn?: HTMLButtonElement;
	private projectsOpen = true;
	private filtersOpen = true;
	private ro?: ResizeObserver;
	private saveTimer?: number;
	private memory: PaneMemory;
	/** Obsidian has not said yet which screen this new view shows. */
	private fresh = true;
	/** A scroll that could not be put back because the pane is hidden. Applied once it has a size. */
	private pendingTop: { key: string; top: number } | null = null;
	/** Nav key the content currently on screen belongs to. */
	private scrolledNav = "";
	/** Views whose search field is expanded. A non-empty query also keeps it open. */
	private searchOpen = new Set<string>();
	private searchInput?: HTMLInputElement;
	/** tasks picked for a bulk edit; cleared when the view changes */
	private selection = new Selection();
	private bulkEl!: HTMLElement;

	constructor(leaf: WorkspaceLeaf, private plugin: ObdoistPlugin) {
		super(leaf);
		this.navigation = true; // enables the back/forward arrows in the tab header
		this.nav = parseNav(plugin.settings.lastNav);
		this.memory = memoryOf(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE;
	}
	getDisplayText(): string {
		return t("view.title");
	}
	getIcon(): string {
		return "obdoist";
	}

	getState(): Record<string, unknown> {
		return { nav: navKey(this.nav) };
	}
	async setState(state: { nav?: string }, result: Parameters<ItemView["setState"]>[1]): Promise<void> {
		if (state?.nav) {
			const next = parseNav(state.nav);
			this.fresh = false;
			// ask Obsidian to push the previous state onto the leaf history
			if (navKey(next) !== navKey(this.nav)) {
				result.history = true;
				clearRecentlyDone();
				this.selection.clear();
			}
			this.nav = next;
			this.plugin.settings.lastNav = navKey(next);
			window.clearTimeout(this.saveTimer);
			this.saveTimer = window.setTimeout(() => void this.plugin.saveSettings(), 400);
			if (this.rootEl) {
				this.setDrawer(false);
				this.render();
			}
		}
		await super.setState(state, result);
	}

	async onOpen(): Promise<void> {
		const el = this.contentEl;
		el.empty();
		el.addClass("tdt-host");
		this.rootEl = el.createDiv({ cls: "tdt-root" });
		if (Platform.isMobile) this.rootEl.addClass("is-mobile-platform");
		this.sidebarEl = this.rootEl.createDiv({ cls: "tdt-sidebar" });
		this.registerDomEvent(this.sidebarEl, "scroll", () => {
			if (this.sidebarEl.clientHeight) this.memory.sidebar = this.sidebarEl.scrollTop;
		});
		this.fitSidebar = enableSidebarResize(this.app, this, this.rootEl, this.sidebarEl);
		const backdrop = this.rootEl.createDiv({ cls: "tdt-drawer-backdrop" });
		this.mainEl = this.rootEl.createDiv({ cls: "tdt-main" });
		this.topEl = this.mainEl.createDiv({ cls: "tdt-topbar" });
		this.fundingEl = this.mainEl.createDiv({ cls: "tdt-funding" });
		this.contentEl2 = this.mainEl.createDiv({ cls: "tdt-content" });
		// by the time the view closes its elements may be gone, so the position is noted as it changes
		// (captured: a board scrolls sideways in an element of its own)
		this.registerDomEvent(this.contentEl2, "scroll", () => this.snapshotScroll(), { capture: true, passive: true });
		this.bulkEl = this.mainEl.createDiv({ cls: "tdt-bulkbar" });

		this.registerDomEvent(backdrop, "click", () => this.setDrawer(false));
		this.registerDomEvent(this.rootEl, "keydown", (e) => {
			if (e.key === "Escape" && this.rootEl.hasClass("is-drawer-open")) {
				e.stopPropagation();
				this.setDrawer(false);
			} else if (e.key === "Escape" && this.selection.selecting && !(e.target as Node | null)?.instanceOf(HTMLInputElement)) {
				e.stopPropagation();
				endSelection(this.bulkHost());
			}
		});

		enableDrawerSwipe({
			root: this.rootEl,
			enabled: () => this.compact && this.plugin.settings.swipeDrawer,
			isOpen: () => this.rootEl.hasClass("is-drawer-open"),
			setOpen: (open) => this.setDrawer(open),
			listen: (el, type, cb, options) => this.registerDomEvent(el, type, cb, options),
		});

		this.ro = new ResizeObserver(() => this.measure());
		this.ro.observe(this.rootEl);
		this.measure();

		this.registerEvent(this.plugin.index.on("changed", () => this.render()));
		// keep the back/forward arrows in sync with the tab history
		this.registerEvent(historyLeaf(this.leaf).on("history-change", () => this.updateHistoryButtons()));
		this.render();
		await this.plugin.index.ensureBuilt();
		this.render();
	}

	async onClose(): Promise<void> {
		lastClosed = this.memory;
		this.ro?.disconnect();
		window.clearTimeout(this.saveTimer);
	}

	/** The screen on display. */
	get screen(): NavTarget {
		return this.nav;
	}

	/** Called by the plugin when settings that affect rendering changed. */
	refresh(): void {
		if (this.rootEl) this.render();
	}

	go(nav: NavTarget): void {
		if (navKey(nav) === navKey(this.nav)) {
			this.setDrawer(false);
			return;
		}
		// goes through setViewState so the leaf history (back/forward) is recorded
		void this.leaf.setViewState({ type: VIEW_TYPE, state: { nav: navKey(nav) }, active: true });
	}

	private measure(): void {
		const w = this.rootEl.clientWidth;
		if (!w) return;
		const pending = this.pendingTop;
		if (pending) this.placeScroll(this.contentEl2, pending.key, pending.top);
		const compact = w < COMPACT_W;
		this.rootEl.toggleClass("is-compact", compact);
		this.rootEl.toggleClass("is-narrow", w < NARROW_W);
		this.fitSidebar?.();
		if (compact !== this.compact) {
			this.compact = compact;
			if (!compact) this.setDrawer(false);
			this.renderTop();
		}
	}

	private setDrawer(open: boolean): void {
		this.rootEl.toggleClass("is-drawer-open", open);
	}

	private viewState(): ViewState {
		return { ...DEFAULT_VIEW, ...(this.plugin.settings.views[navKey(this.nav)] ?? {}) };
	}

	private viewQuery(): string {
		return this.memory.queries.get(navKey(this.nav)) ?? "";
	}

	private setViewQuery(q: string): void {
		const key = navKey(this.nav);
		if (q) this.memory.queries.set(key, q);
		else this.memory.queries.delete(key);
		this.renderContent();
	}

	/** Every list gets the field. The Overview and the page of one habit have nothing to narrow. */
	private showsViewSearch(n: NavTarget): boolean {
		return n.type !== "dashboard" && n.type !== "habit" && !(n.type === "custom" && !this.customFilter(n.id));
	}

	private searchPlaceholder(n: NavTarget): string {
		// the field is narrow and these pages name themselves in the title: a long placeholder would be cut
		if (n.type === "habits" || n.type === "goals" || n.type === "filters" || n.type === "members") return t("search.ph.short");
		return t("search.ph");
	}

	private isSearchOpen(): boolean {
		const key = navKey(this.nav);
		return this.searchOpen.has(key) || this.viewQuery().length > 0;
	}

	private goalsLayout(): GoalsLayout {
		return { ...DEFAULT_GOALS_LAYOUT, ...this.plugin.settings.goalsLayout };
	}

	private setGoalsLayout(next: GoalsLayout): void {
		this.plugin.settings.goalsLayout = next;
		window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => void this.plugin.saveSettings(), 400);
		this.render();
	}

	private habitsLayout(): HabitsLayout {
		return habitsLayoutOf(this.plugin.settings.habitsLayout);
	}

	private setHabitsLayout(next: HabitsLayout): void {
		this.plugin.settings.habitsLayout = next;
		window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => void this.plugin.saveSettings(), 400);
		this.render();
	}

	private setDashHidden(hidden: DashBlock[]): void {
		this.plugin.settings.dashHidden = hidden;
		window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => void this.plugin.saveSettings(), 400);
		this.renderContent();
	}

	private setViewState(next: ViewState): void {
		this.plugin.settings.views[navKey(this.nav)] = next;
		window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => void this.plugin.saveSettings(), 400);
		this.render();
	}

	// ------------------------------------------------------------- rendering

	/** Desktop: collapse/expand the sidebar (remembered). Compact: open/close the drawer. */
	private toggleSidebar(open: boolean): void {
		if (this.compact) {
			this.setDrawer(open);
			return;
		}
		this.plugin.settings.sidebarCollapsed = !open;
		this.rootEl.toggleClass("is-sidebar-collapsed", !open);
		window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => void this.plugin.saveSettings(), 400);
	}

	private render(): void {
		if (!this.rootEl) return;
		this.rootEl.toggleClass("is-sidebar-collapsed", this.plugin.settings.sidebarCollapsed);
		const sidebarColor = this.plugin.settings.sidebarColor;
		this.rootEl.toggleClass("is-sb-content", sidebarColor === "content");
		this.rootEl.toggleClass("is-sb-obsidian", sidebarColor === "obsidian");
		// tasks that moved, were renamed or deleted drop out of the selection
		this.selection.prune(this.plugin.index.all);
		this.renderSidebar();
		this.renderTop();
		this.renderFunding();
		this.renderContent();
		this.syncSelection();
	}

	private bulkHost(): BulkHost {
		return {
			plugin: this.plugin,
			owner: this,
			nav: this.nav,
			selection: this.selection,
			visibleIds: () => Array.from(this.contentEl2.querySelectorAll<HTMLElement>(".tdt-row[data-id]")).map((r) => r.dataset.id!),
			changed: () => this.syncSelection(),
		};
	}

	/** Repaint the selection boxes and the action bar without rebuilding the list. */
	private syncSelection(): void {
		if (!this.rootEl) return;
		const sel = this.selection;
		this.rootEl.toggleClass("is-selecting", sel.selecting);
		this.contentEl2.querySelectorAll<HTMLElement>(".tdt-row[data-id]").forEach((r) => r.toggleClass("is-selected", sel.hasId(r.dataset.id!)));
		renderBulkBar(this.bulkEl, this.bulkHost());
		const sb = this.topEl.querySelector<HTMLElement>(".tdt-select-btn");
		sb?.toggleClass("is-active", sel.selecting);
		sb?.setAttr("aria-pressed", String(sel.selecting));
	}

	/** Sidebar entry that opens the search window over whatever is on screen. */
	private searchItem(parent: HTMLElement): void {
		const item = parent.createDiv({ cls: "tdt-nav-item", attr: { role: "button", tabindex: "0" } });
		setIcon(item.createSpan({ cls: "tdt-nav-ico" }), "search");
		item.createSpan({ cls: "tdt-nav-label", text: t("nav.search") });
		const open = () => {
			this.setDrawer(false);
			this.plugin.openSearch();
		};
		this.registerDomEvent(item, "click", open);
		this.registerDomEvent(item, "keydown", (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				open();
			}
		});
	}

	private navItem(
		parent: HTMLElement,
		icon: string,
		label: string,
		nav: NavTarget,
		count?: number,
		cls = "",
		/** row actions: "⋯" on hover, right click, long press on touch */
		onMenu?: (at: MouseEvent | { x: number; y: number }) => void,
		/** project rows: nesting level */
		tree?: { depth: number },
		/** rows that can be dragged (mouse) to another place among their siblings: same `group` */
		reorder?: { group: string; key: string; onDrop(from: string, where: "before" | "after"): void },
		/** palette name or `#rrggbb` painted on the row */
		tint?: string,
		/** tasks can be dropped here to move them: a project name, or null for the inbox */
		dropProject?: string | null,
	): void {
		const item = parent.createDiv({ cls: `tdt-nav-item ${cls}`, attr: { role: "button", tabindex: "0" } });
		if (tint) applyColor(item, tint);
		// a habit in detail still belongs to the Habits entry
		const active = navKey(nav) === navKey(this.nav) || (nav.type === "habits" && this.nav.type === "habit") || (nav.type === "goals" && this.nav.type === "goal");
		if (active) item.addClass("is-active");
		if (tree) {
			item.style.setProperty("--tdt-depth", String(tree.depth));
			item.addClass("is-tree");
		}
		if (reorder) {
			const r = reorder;
			const clear = () => item.removeClasses(["is-drop-before", "is-drop-after"]);
			// fingers use the row menu (a long press opens it); only a mouse drags
			this.registerDomEvent(item, "pointerdown", (e) => {
				item.draggable = e.pointerType !== "touch";
			});
			this.registerDomEvent(item, "dragstart", (e) => {
				draggedNav = { group: r.group, key: r.key };
				e.dataTransfer?.setData("text/tdt-nav", r.key);
				if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
				item.addClass("is-dragging");
			});
			this.registerDomEvent(item, "dragend", () => {
				draggedNav = null;
				item.removeClass("is-dragging");
				this.sidebarEl.querySelectorAll(".is-drop-before, .is-drop-after").forEach((el) => el.removeClasses(["is-drop-before", "is-drop-after"]));
			});
			this.registerDomEvent(item, "dragover", (e) => {
				if (!draggedNav || draggedNav.group !== r.group || draggedNav.key === r.key) return;
				e.preventDefault();
				const rect = item.getBoundingClientRect();
				const before = e.clientY < rect.top + rect.height / 2;
				item.toggleClass("is-drop-before", before);
				item.toggleClass("is-drop-after", !before);
			});
			this.registerDomEvent(item, "dragleave", (e) => {
				if (!item.contains(e.relatedTarget as Node)) clear();
			});
			this.registerDomEvent(item, "drop", (e) => {
				const from = draggedNav;
				const rect = item.getBoundingClientRect();
				clear();
				if (!from || from.group !== r.group || from.key === r.key) return;
				e.preventDefault();
				r.onDrop(from.key, e.clientY < rect.top + rect.height / 2 ? "before" : "after");
			});
		}
		if (dropProject !== undefined) this.acceptTasks(item, dropProject ?? undefined);
		setIcon(item.createSpan({ cls: "tdt-nav-ico" }), icon);
		item.createSpan({ cls: "tdt-nav-label", text: label });
		if (onMenu) {
			const more = item.createEl("button", { cls: "clickable-icon tdt-nav-more", attr: { "aria-label": "More", type: "button" } });
			setIcon(more, "more-horizontal");
			this.registerDomEvent(more, "click", (e) => {
				e.stopPropagation();
				onMenu(e);
			});
		}
		if (count) item.createSpan({ cls: "tdt-nav-count", text: String(count) });
		let menuShownAt = 0;
		if (onMenu) {
			const show = (at: MouseEvent | { x: number; y: number }) => {
				menuShownAt = Date.now();
				onMenu(at);
			};
			this.registerDomEvent(item, "contextmenu", (e) => {
				e.preventDefault();
				if (Date.now() - menuShownAt > 600) show(e); // a touch long press already opened it
			});
			// iOS fires no contextmenu for a long press: do it by hand on touch
			let timer = 0;
			let origin: { x: number; y: number } | null = null;
			const cancel = () => {
				window.clearTimeout(timer);
				origin = null;
			};
			this.registerDomEvent(item, "pointerdown", (e) => {
				if (e.pointerType !== "touch") return;
				origin = { x: e.clientX, y: e.clientY };
				timer = window.setTimeout(() => {
					if (!origin) return;
					navigator.vibrate?.(10);
					show(origin);
					origin = null;
				}, 450);
			});
			this.registerDomEvent(item, "pointermove", (e) => {
				if (origin && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10) cancel();
			});
			this.registerDomEvent(item, "pointerup", cancel);
			this.registerDomEvent(item, "pointercancel", cancel);
		}
		const go = () => {
			if (Date.now() - menuShownAt < 600) return; // the tap that ends a long press is not a click
			this.go(nav);
		};
		this.registerDomEvent(item, "click", go);
		this.registerDomEvent(item, "keydown", (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				go();
			}
		});
	}

	/** Dropping tasks on this sidebar row moves them to `project` (undefined: the inbox). */
	private acceptTasks(item: HTMLElement, project?: string): void {
		const movable = (e: DragEvent) =>
			e.dataTransfer?.types.includes("text/tdt-task") ? tasksToRelocate(currentDrag?.tasks ?? [], this.plugin.editor.targetPath(project)) : [];
		this.registerDomEvent(item, "dragover", (e) => {
			if (!movable(e).length) return;
			e.preventDefault();
			item.addClass("is-drop");
		});
		this.registerDomEvent(item, "dragleave", (e) => {
			if (!item.contains(e.relatedTarget as Node)) item.removeClass("is-drop");
		});
		this.registerDomEvent(item, "drop", (e) => {
			item.removeClass("is-drop");
			const tasks = movable(e);
			if (!tasks.length) return;
			e.preventDefault();
			endTaskDrag();
			const ed = this.plugin.editor;
			armPlaceLink(this.plugin, this.nav, project);
			void applyToDragged(ed, tasks, (x) => ed.moveTask(x, project)).finally(clearPlaceLink);
		});
	}

	private customFilter(id: string): CustomFilter | undefined {
		return this.plugin.index.filters.find((f) => f.id === id);
	}

	private sortedFilters(): CustomFilter[] {
		return sortByOrder(this.plugin.index.filters, this.plugin.settings.filterOrder, (f) => f.id, (f) => f.name);
	}

	private customCount(f: CustomFilter): number {
		const c = compileFilter(f.query, today(), { me: this.plugin.settings.me });
		if (!c.ok) return 0;
		let n = 0;
		for (const x of this.plugin.index.activeTasks) if ((c.includesDone || !x.done) && c.test(x)) n++;
		return n;
	}

	private builtinMeta(id: BuiltinFilterId): { icon: string; cls: string } {
		switch (id) {
			case "p1":
			case "p2":
			case "p3":
			case "p4":
				return { icon: "flag", cls: id };
			case "overdue":
				return { icon: "alarm-clock", cls: "is-overdue" };
			case "deadline":
				return { icon: "target", cls: "" };
			case "mine":
				return { icon: "user", cls: "" };
			case "blocked":
				return { icon: "lock", cls: "" };
			case "inprogress":
				return { icon: "play", cls: "is-progress" };
			case "nodate":
				return { icon: "calendar-x", cls: "" };
			case "started":
				return { icon: "calendar-clock", cls: "" };
			case "blocking":
				return { icon: "octagon-alert", cls: "" };
			case "cancelled":
				return { icon: "ban", cls: "is-cancelled" };
		}
	}

	private builtinCount(id: BuiltinFilterId): number {
		const tasks = this.plugin.index.activeTasks;
		const todayS = today();
		switch (id) {
			case "p1":
				return countOpen(tasks, (x) => x.priority === 1);
			case "p2":
				return countOpen(tasks, (x) => x.priority === 2);
			case "p3":
				return countOpen(tasks, (x) => x.priority === 3);
			case "p4":
				return countOpen(tasks, (x) => x.priority === 4);
			case "overdue":
				return countOpen(tasks, (x) => !!taskDate(x) && taskDate(x)! < todayS);
			case "deadline":
				return countOpen(tasks, (x) => !!taskDeadline(x));
			case "mine":
				return countOpen(tasks, (x) => !!x.assignee && memberKey(x.assignee) === this.plugin.settings.me);
			case "blocked":
				return countOpen(tasks, (x) => x.isBlocked);
			case "inprogress":
				return countOpen(tasks, (x) => x.inProgress);
			case "nodate":
				return countOpen(tasks, (x) => !taskDate(x));
			case "started":
				return countOpen(tasks, (x) => !!x.start && x.start < todayS);
			case "blocking":
				return countOpen(tasks, (x) => blocksSoon(x, addDays(todayS, 6)));
			case "cancelled":
				return tasks.filter((x) => x.cancelled).length;
		}
	}

	/** Pin button on a Filters & Labels row. Stops the click from opening the row. */
	private pinButton(parent: HTMLElement, on: boolean, toggle: () => void): void {
		const b = parent.createEl("button", {
			cls: `clickable-icon tdt-pin${on ? " is-on" : ""}`,
			attr: { type: "button", "aria-label": on ? t("pin.remove") : t("pin.add"), "aria-pressed": String(on) },
		});
		setIcon(b, "pin");
		this.registerDomEvent(b, "click", (e) => {
			e.stopPropagation();
			toggle();
		});
		this.registerDomEvent(b, "keydown", (e) => e.stopPropagation());
	}

	private async togglePin(field: "pinnedFilters" | "pinnedLabels", key: string): Promise<void> {
		const list = this.plugin.settings[field];
		const i = list.indexOf(key);
		if (i >= 0) list.splice(i, 1);
		else list.push(key);
		await this.plugin.saveSettings();
		this.plugin.refreshViews();
	}

	private async toggleCustomSidebar(f: CustomFilter): Promise<void> {
		await this.plugin.setFilterInSidebar(f.id, !inSidebar(this.plugin.settings, f.id));
		this.plugin.refreshViews();
	}

	/** Palette, saved colours and a custom hex. `null` clears the colour. */
	private pickLabelColor(anchor: HTMLElement, name: string, at?: { x: number; y: number }): void {
		const current = labelColor(this.plugin.settings.labelColors, name);
		openColorPopover(anchor, {
			value: current,
			clear: { label: t("color.default") },
			saved: this.plugin.settings.savedColors,
			onPick: (color) => {
				const next = color ? normalizeColor(color) ?? null : null;
				if ((current ?? null) !== next) void this.setLabelColor(name, next);
			},
			onRemember: (hex) => void this.plugin.rememberSavedColor(hex),
			onForget: (hex) => void this.plugin.forgetSavedColor(hex),
		}, at);
	}

	private async setLabelColor(name: string, color: string | null): Promise<void> {
		const map = this.plugin.settings.labelColors;
		const stored = color ? normalizeColor(color) : undefined;
		if (color && !stored) return;
		if (stored) map[name] = stored;
		else delete map[name];
		await this.plugin.saveSettings();
		this.plugin.refreshViews();
	}

	private renderSidebar(): void {
		const sb = this.sidebarEl;
		// the first draw of a new view starts from where the last one was left
		const scroll = sb.childElementCount && sb.clientHeight ? sb.scrollTop : this.memory.sidebar;
		sb.empty();
		const idx = this.plugin.index;
		const todayS = today();

		const head = sb.createDiv({ cls: "tdt-sidebar-head" });
		const brand = head.createDiv({ cls: "tdt-sidebar-brand" });
		setIcon(brand.createSpan({ cls: "tdt-sidebar-logo" }), "obdoist");
		brand.createSpan({ cls: "tdt-sidebar-title", text: t("view.title") });
		const toggle = head.createEl("button", { cls: "clickable-icon tdt-sidebar-toggle", attr: { "aria-label": "Close sidebar", type: "button" } });
		setIcon(toggle, "panel-left");
		this.registerDomEvent(toggle, "click", () => this.toggleSidebar(false));

		const add = sb.createEl("button", { cls: "tdt-add-task", type: "button" });
		setIcon(add.createSpan({ cls: "tdt-add-ico" }), "plus");
		add.createSpan({ text: t("nav.addTask") });
		this.registerDomEvent(add, "click", () => {
			this.setDrawer(false);
			this.plugin.openQuickAdd(this.contextPrefill());
		});

		const nav = sb.createDiv({ cls: "tdt-nav" });
		this.searchItem(nav);
		const inboxCount = idx.built
			? countOpen(idx.activeTasks, (x) => !x.project && !x.parent)
			: 0;
		this.navItem(nav, "inbox", t("nav.inbox"), { type: "inbox" }, inboxCount, "", undefined, undefined, undefined, undefined, null);
		const todayCount = idx.built ? countOpen(idx.activeTasks, (x) => !!taskDate(x) && taskDate(x)! <= todayS) : 0;
		this.navItem(nav, "calendar-check", t("nav.today"), { type: "today" }, todayCount, "is-today");
		this.navItem(nav, "calendar-days", t("nav.upcoming"), { type: "upcoming" });
		this.navItem(nav, "pie-chart", t("nav.dashboard"), { type: "dashboard" });
		const goalCount = idx.built ? idx.goals.filter((g) => g.status === "active").length : 0;
		this.navItem(nav, "compass", t("nav.goals"), { type: "goals" }, goalCount || undefined);
		const habitTasks = idx.built ? this.habitTasks() : undefined;
		const habitCount = habitTasks ? habitsPending(idx.habits.values(), (id) => this.habitTaskLink(habitTasks.get(id)), todayS) : 0;
		this.navItem(nav, "repeat", t("nav.habits"), { type: "habits" }, habitCount);
		this.navItem(nav, "layout-grid", t("nav.filters"), { type: "filters" });
		this.navItem(nav, "users", t("nav.members"), { type: "members" }, idx.built ? idx.members.length : 0);
		this.navItem(nav, "check-circle-2", t("nav.completed"), { type: "completed" });

		const customPinned = this.sortedFilters().filter((f) => inSidebar(this.plugin.settings, f.id));
		const builtinPinned = this.plugin.settings.pinnedFilters.filter(isBuiltinFilterId);
		const labelPinned = this.plugin.settings.pinnedLabels.filter((name) => name.length > 0);
		if ((customPinned.length || builtinPinned.length || labelPinned.length) && idx.built) {
			const fsec = sb.createDiv({ cls: "tdt-nav-section" });
			const fhead = fsec.createDiv({ cls: "tdt-nav-section-head" });
			fhead.createSpan({ text: t("nav.pinned") });
			const fchev = fhead.createSpan({ cls: "tdt-chev" });
			setIcon(fchev, this.filtersOpen ? "chevron-down" : "chevron-right");
			const flist = fsec.createDiv({ cls: "tdt-nav" });
			flist.toggleClass("is-collapsed", !this.filtersOpen);
			this.registerDomEvent(fhead, "click", () => {
				this.filtersOpen = !this.filtersOpen;
				flist.toggleClass("is-collapsed", !this.filtersOpen);
				setIcon(fchev, this.filtersOpen ? "chevron-down" : "chevron-right");
			});
			const show = (menu: Menu, at: MouseEvent | { x: number; y: number }) => {
				if (at instanceof MouseEvent) menu.showAtMouseEvent(at);
				else menu.showAtPosition(at);
			};
			const ids = customPinned.map((f) => f.id);
			for (const f of customPinned) {
				this.navItem(
					flist,
					"filter",
					f.name,
					{ type: "custom", id: f.id },
					this.customCount(f),
					"",
					(at) => {
						const menu = new Menu();
						menu.addItem((i) => i.setTitle(t("filter.edit")).setIcon("pencil").onClick(() => new FilterDialog(this.plugin, f).open()));
						menu.addItem((i) => i.setTitle(t("pin.remove")).setIcon("pin-off").onClick(() => void this.toggleCustomSidebar(f)));
						this.addMoveItems(menu, "filter", ids, f.id);
						show(menu, at);
					},
					undefined,
					{ group: "filters", key: f.id, onDrop: (from, where) => void this.reorderNav("filter", ids, from, f.id, where) },
					normalizeColor(f.color) ?? "accent",
				);
			}
			for (const id of builtinPinned) {
				const meta = this.builtinMeta(id);
				this.navItem(
					flist,
					meta.icon,
					this.titleFor({ type: "filter", id }),
					{ type: "filter", id },
					this.builtinCount(id),
					meta.cls,
					(at) => {
						const menu = new Menu();
						this.addMoveItems(menu, "pinnedFilter", builtinPinned, id);
						menu.addItem((i) => i.setTitle(t("pin.remove")).setIcon("pin-off").onClick(() => void this.togglePin("pinnedFilters", id)));
						show(menu, at);
					},
					undefined,
					{ group: "pinned-filters", key: id, onDrop: (from, where) => void this.reorderNav("pinnedFilter", builtinPinned, from, id, where) },
				);
			}
			const labelCounts = idx.labelCounts();
			for (const name of labelPinned) {
				this.navItem(
					flist,
					"tag",
					name,
					{ type: "label", name },
					labelCounts.get(name) ?? 0,
					"",
					(at) => {
						const menu = new Menu();
						menu.addItem((i) => i.setTitle(t("label.rename")).setIcon("pencil").onClick(() => void this.renameLabel(name)));
						colorMenuItem(menu, t("label.color"), (x, y) => this.pickLabelColor(document.body, name, { x, y }));
						this.addMoveItems(menu, "pinnedLabel", labelPinned, name);
						menu.addItem((i) => i.setTitle(t("pin.remove")).setIcon("pin-off").onClick(() => void this.togglePin("pinnedLabels", name)));
						show(menu, at);
					},
					undefined,
					{ group: "pinned-labels", key: name, onDrop: (from, where) => void this.reorderNav("pinnedLabel", labelPinned, from, name, where) },
					labelColor(this.plugin.settings.labelColors, name),
				);
			}
		}

		const sec = sb.createDiv({ cls: "tdt-nav-section" });
		const head2 = sec.createDiv({ cls: "tdt-nav-section-head" });
		head2.createSpan({ text: t("nav.projects") });
		const actions = head2.createSpan({ cls: "tdt-nav-section-actions" });
		const addProject = actions.createEl("button", { cls: "clickable-icon tdt-section-menu", attr: { "aria-label": t("project.add"), type: "button" } });
		setIcon(addProject, "plus");
		this.registerDomEvent(addProject, "click", async (e) => {
			e.stopPropagation(); // do not fold/unfold the section
			const r = await promptSection(this.app, t("project.add"), { placeholder: t("project.name") });
			if (!r) return;
			const name = await this.plugin.editor.run(() => this.plugin.editor.createProject(r.name, undefined, r.description));
			if (!name) return;
			await this.plugin.index.reindexPath(`${this.plugin.settings.projectsFolder}/${name}.md`);
			this.go({ type: "project", name });
		});
		const more = actions.createEl("button", { cls: "clickable-icon tdt-section-menu", attr: { "aria-label": t("nav.archived"), type: "button" } });
		setIcon(more, "more-horizontal");
		this.registerDomEvent(more, "click", (e) => {
			e.stopPropagation(); // do not fold/unfold the section
			const menu = new Menu();
			menu.addItem((i) => i.setTitle(t("nav.archived")).setIcon("archive").setDisabled(true));
			menu.addSeparator();
			const names = this.plugin.index.archivedProjectNames();
			if (!names.length) menu.addItem((i) => i.setTitle(t("project.noneArchived")).setDisabled(true));
			for (const name of names) {
				menu.addItem((i) => i.setTitle(name).setIcon("hash").onClick(() => this.go({ type: "project", name })));
			}
			menu.showAtMouseEvent(e);
		});
		const chev = actions.createSpan({ cls: "tdt-chev" });
		setIcon(chev, this.projectsOpen ? "chevron-down" : "chevron-right");
		const list = sec.createDiv({ cls: "tdt-nav" });
		list.toggleClass("is-collapsed", !this.projectsOpen);
		this.registerDomEvent(head2, "click", () => {
			this.projectsOpen = !this.projectsOpen;
			list.toggleClass("is-collapsed", !this.projectsOpen);
			setIcon(chev, this.projectsOpen ? "chevron-down" : "chevron-right");
		});
		if (idx.built) {
			const tree = idx.projectTree();
			const namesUnder = (node: ProjectNode): Set<string> => {
				const out = new Set<string>([node.name]);
				for (const c of node.children) for (const n of namesUnder(c)) out.add(n);
				return out;
			};
			const renderNodes = (nodes: ProjectNode[], into: HTMLElement, group: string) => {
				const siblings = nodes.map((n) => n.name);
				for (const node of nodes) {
					const name = node.name;
					const scope = namesUnder(node);
					this.navItem(
						into,
						"hash",
						name,
						{ type: "project", name },
						countOpen(idx.all, (x) => !!x.project && scope.has(x.project) && !x.parent),
						"",
						this.projectFile(name) ? (at) => this.projectMenu(name, at, siblings) : undefined,
						{ depth: node.depth },
						{ group, key: name, onDrop: (from, where) => void this.reorderNav("project", siblings, from, name, where) },
						idx.projectColor(name),
						name,
					);
					if (node.children.length) {
						const kids = into.createDiv({ cls: "tdt-nav-children" });
						renderNodes(node.children, kids, `projects:${name}`);
					}
				}
			};
			renderNodes(tree, list, "projects:");
		}
		sb.scrollTop = scroll;
	}

	private renderFunding(): void {
		const el = this.fundingEl;
		el.empty();
		if (this.plugin.settings.fundingSeen || !this.plugin.index.built) return;
		const habits = this.plugin.index.habits.values();
		const done = doneCount(this.plugin.index.all, habits);
		const streak = bestDayStreak(this.plugin.index.habits.values(), today(), this.plugin.settings.weekStart);
		if (!fundingDue(done, streak)) return;
		const follow = () => void this.dismissFunding();
		appendFundingNote(el, { onDismiss: () => void this.dismissFunding(), onLinkFollow: follow });
	}

	/** Remember that the funding note was closed, and take it off every open view. */
	private async dismissFunding(): Promise<void> {
		if (this.plugin.settings.fundingSeen) return;
		this.plugin.settings.fundingSeen = true;
		await this.plugin.saveSettings();
		this.plugin.refreshViews();
	}

	private renderTop(): void {
		const prev = this.searchInput;
		const focused = prev && document.activeElement === prev ? prev : undefined;
		const start = focused ? focused.selectionStart : null;
		const end = focused ? focused.selectionEnd : null;
		const top = this.topEl;
		top.empty();
		this.searchInput = undefined;
		const row = top.createDiv({ cls: "tdt-toprow" });

		const menu = row.createEl("button", { cls: "clickable-icon tdt-menu-btn", attr: { "aria-label": t("nav.menu"), type: "button" } });
		setIcon(menu, "panel-left");
		this.registerDomEvent(menu, "click", () => this.toggleSidebar(true));

		// Obsidian's own header (with back/forward) is hidden on desktop, so the arrows live here
		this.backBtn = this.fwdBtn = undefined;
		if (!Platform.isMobile) {
			const mk = (dir: "back" | "forward", icon: string, label: string) => {
				const b = row.createEl("button", { cls: "clickable-icon tdt-hist-btn", attr: { "aria-label": label, type: "button" } });
				setIcon(b, icon);
				this.registerDomEvent(b, "click", () => {
					void historyLeaf(this.leaf).history?.[dir]?.();
				});
				return b;
			};
			this.backBtn = mk("back", "arrow-left", "Back");
			this.fwdBtn = mk("forward", "arrow-right", "Forward");
			this.updateHistoryButtons();
		}

		row.createDiv({ cls: "tdt-toprow-spacer" });

		const n = this.nav;
		// on a phone or tablet the sidebar, with its "add task", is usually tucked away. The pages left out list other things
		if (Platform.isMobile && !["filters", "members", "goals", "habits", "habit"].includes(n.type)) {
			const add = row.createEl("button", { cls: "tdt-layout-btn", type: "button", attr: { "aria-label": t("nav.addTask") } });
			setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
			this.registerDomEvent(add, "click", () => this.plugin.openQuickAdd(this.contextPrefill()));
		}
		if (n.type === "members") {
			const add = row.createEl("button", { cls: "tdt-layout-btn", type: "button", attr: { "aria-label": t("member.add") } });
			setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
			this.registerDomEvent(add, "click", () => new MemberDialog(this.plugin).open());
		}
		if (n.type === "custom" && this.customFilter(n.id)) {
			const f = this.customFilter(n.id)!;
			const edit = row.createEl("button", { cls: "clickable-icon tdt-filter-edit", attr: { "aria-label": t("filter.edit"), type: "button" } });
			setIcon(edit, "pencil");
			this.registerDomEvent(edit, "click", () => new FilterDialog(this.plugin, f).open());
		}
		if (n.type === "dashboard") {
			const btn = row.createEl("button", { cls: "tdt-layout-btn", type: "button", attr: { "aria-label": t("dash.blocks") } });
			setIcon(btn.createSpan({ cls: "tdt-ico" }), "sliders-horizontal");
			this.registerDomEvent(btn, "click", () =>
				openDashLayoutMenu({
					anchor: btn,
					hidden: this.plugin.settings.dashHidden,
					compact: this.compact,
					onChange: (hidden) => this.setDashHidden(hidden),
				}),
			);
		}
		if (n.type === "goals" && this.plugin.settings.goalsFolder) {
			const add = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("goals.new"), type: "button" } });
			setIcon(add, "plus");
			this.registerDomEvent(add, "click", () => this.openGoalDialog());
		}
		if (n.type === "goal") {
			const goal = this.plugin.index.goalByName(n.name);
			if (goal) {
				const note = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("goals.openNote"), type: "button" } });
				setIcon(note, "file-text");
				this.registerDomEvent(note, "click", () => void this.app.workspace.openLinkText(goal.path, "", false));
				const edit = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("goals.edit"), type: "button" } });
				setIcon(edit, "pencil");
				this.registerDomEvent(edit, "click", () => this.openGoalDialog(goal));
			}
		}
		if (n.type === "habit") {
			const task = this.habitTaskLink(this.habitTasks().get(n.id));
			if (task) {
				const open = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("habits.openTask"), type: "button" } });
				setIcon(open, "check-square");
				this.registerDomEvent(open, "click", () => task.open());
			}
			const path = this.plugin.index.habits.get(n.id)?.path;
			if (path) {
				const note = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("habits.openNote"), type: "button" } });
				setIcon(note, "file-text");
				this.registerDomEvent(note, "click", () => void this.app.workspace.openLinkText(path, "", false));
			}
		}
		if (n.type === "label") {
			const rename = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("label.rename"), type: "button" } });
			setIcon(rename, "pencil");
			this.registerDomEvent(rename, "click", () => void this.renameLabel(n.name));
			const paint = row.createEl("button", { cls: "clickable-icon tdt-label-color", attr: { "aria-label": t("label.color"), type: "button" } });
			applyColor(paint, labelColor(this.plugin.settings.labelColors, n.name));
			setIcon(paint, "palette");
			this.registerDomEvent(paint, "click", () => this.pickLabelColor(paint, n.name));
		}
		if (this.showsViewSearch(n)) {
			const key = navKey(n);
			const wrap = row.createDiv({ cls: "tdt-view-search" });
			if (this.isSearchOpen()) {
				wrap.addClass("is-open");
				this.searchOpen.add(key);
			}
			const toggle = wrap.createEl("button", { cls: "tdt-layout-btn tdt-view-search-toggle", attr: { type: "button", "aria-label": t("nav.search") } });
			setIcon(toggle.createSpan({ cls: "tdt-ico" }), "search");
			const field = wrap.createDiv({ cls: "tdt-view-search-field" });
			const input = field.createEl("input", {
				cls: "tdt-view-search-input",
				type: "search",
				value: this.viewQuery(),
				attr: { placeholder: this.searchPlaceholder(n), "aria-label": t("nav.search"), spellcheck: "false", autocomplete: "off" },
			});
			const clear = field.createEl("button", { cls: "clickable-icon tdt-view-search-clear", attr: { type: "button", "aria-label": t("search.clear") } });
			setIcon(clear, "x");
			const closeSearch = () => {
				input.value = "";
				this.searchOpen.delete(key);
				wrap.removeClass("is-open");
				this.setViewQuery("");
			};
			this.searchInput = input;
			this.registerDomEvent(toggle, "click", () => {
				this.searchOpen.add(key);
				wrap.addClass("is-open");
				input.focus();
			});
			this.registerDomEvent(input, "input", () => {
				this.searchOpen.add(key);
				this.setViewQuery(input.value);
			});
			this.registerDomEvent(input, "keydown", (e) => {
				if (e.key !== "Escape") return;
				e.preventDefault();
				e.stopPropagation();
				closeSearch();
			});
			this.registerDomEvent(clear, "mousedown", (e) => e.preventDefault());
			this.registerDomEvent(clear, "click", () => closeSearch());
		}
		if ((n.type === "habits" || n.type === "habit") && this.plugin.index.habits.size) {
			const btn = row.createEl("button", { cls: "tdt-layout-btn", type: "button", attr: { "aria-label": t("layout") } });
			setIcon(btn.createSpan({ cls: "tdt-ico" }), "sliders-horizontal");
			this.registerDomEvent(btn, "click", () => {
				const tasks = this.habitTasks();
				openHabitsLayoutMenu({
					anchor: btn,
					layout: this.habitsLayout(),
					projects: [...new Set([...this.plugin.index.habits.values()].map((h) => h.project).filter((p): p is string => !!p))].sort((a, b) => a.localeCompare(b)),
					goals: [...new Set([...this.plugin.index.habits.values()].map((h) => this.goalNameOf(tasks.get(h.id), h.goal)).filter((g): g is string => !!g))].sort((a, b) => a.localeCompare(b)),
					compact: this.compact,
					onChange: (next) => this.setHabitsLayout(next),
				});
			});
		}
		if (n.type === "goals" && this.plugin.settings.goalsFolder && this.plugin.index.goals.length) {
			const btn = row.createEl("button", { cls: "tdt-layout-btn", type: "button", attr: { "aria-label": t("layout") } });
			setIcon(btn.createSpan({ cls: "tdt-ico" }), "sliders-horizontal");
			this.registerDomEvent(btn, "click", () =>
				openGoalsLayoutMenu({
					anchor: btn,
					layout: this.goalsLayout(),
					areas: [...new Set(this.plugin.index.goals.map((g) => g.area).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
					members: this.plugin.index.members,
					hasMe: !!this.plugin.settings.me,
					compact: this.compact,
					onChange: (next) => this.setGoalsLayout(next),
				}),
			);
		}
		if (n.type !== "filters" && n.type !== "members" && n.type !== "completed" && n.type !== "dashboard" && n.type !== "goals" && n.type !== "habits" && n.type !== "habit" && !(n.type === "custom" && !this.customFilter(n.id))) {
			// bulk edit: pick several tasks (Gantt labels are not task rows)
			if (this.viewState().mode !== "gantt") {
				const sb = row.createEl("button", { cls: `tdt-layout-btn tdt-select-btn${this.selection.selecting ? " is-active" : ""}`, type: "button", attr: { "aria-label": t("nav.select"), "aria-pressed": String(this.selection.selecting) } });
				setIcon(sb.createSpan({ cls: "tdt-ico" }), "check-square");
				this.registerDomEvent(sb, "click", () => {
					if (this.selection.selecting) endSelection(this.bulkHost());
					else {
						this.selection.active = true;
						this.syncSelection();
					}
				});
			}
			const btn = row.createEl("button", { cls: "tdt-layout-btn", type: "button", attr: { "aria-label": t("layout") } });
			setIcon(btn.createSpan({ cls: "tdt-ico" }), "sliders-horizontal");
			this.registerDomEvent(btn, "click", () =>
				openLayoutMenu({
					anchor: btn,
					state: this.viewState(),
					labels: [...this.plugin.index.labelCounts().keys()].sort(),
					members: this.plugin.index.members,
					hasMe: !!this.plugin.settings.me,
					compact: this.compact,
					onChange: (next) => this.setViewState(next),
				}),
			);
		}

		const titleBox = top.createDiv({ cls: "tdt-page-title" });
		if (n.type === "project") {
			// sub-projects show the way down from their top-level project
			const above = this.plugin.index.ancestorsOf(n.name).reverse();
			if (above.length) {
				const crumbs = titleBox.createDiv({ cls: "tdt-crumbs" });
				above.forEach((a, k) => {
					if (k) crumbs.createSpan({ cls: "tdt-crumb-sep", text: "/" });
					const b = crumbs.createEl("button", { cls: "tdt-crumb", text: a, type: "button" });
					this.registerDomEvent(b, "click", () => this.go({ type: "project", name: a }));
				});
			}
		}
		// the Goals and Habits pages explain key results, tasks and habits next to their title
		const helps = n.type === "goals" || n.type === "habits";
		const line = helps ? titleBox.createDiv({ cls: "tdt-page-title-line" }) : titleBox;
		const heading = line.createEl("h1", { text: this.titleFor(n) });
		if (helps) conceptHelpButton(line, n.type === "goals" ? "kr" : "habit");
		if (n.type === "label") applyColor(heading, labelColor(this.plugin.settings.labelColors, n.name));
		if (n.type === "project") this.mountProjectDescription(titleBox, n.name);
		if (focused && this.searchInput) {
			this.searchInput.focus();
			if (start !== null && end !== null) this.searchInput.setSelectionRange(start, end);
		}
	}

	private updateHistoryButtons(): void {
		const h = historyLeaf(this.leaf).history;
		const set = (b: HTMLButtonElement | undefined, enabled: boolean) => {
			if (!b) return;
			b.disabled = !enabled;
			b.toggleClass("is-disabled", !enabled);
		};
		set(this.backBtn, !!h?.backHistory?.length);
		set(this.fwdBtn, !!h?.forwardHistory?.length);
	}

	private titleFor(n: NavTarget): string {
		switch (n.type) {
			case "inbox":
				return t("nav.inbox");
			case "today":
				return t("nav.today");
			case "upcoming":
				return t("nav.upcoming");
			case "dashboard":
				return t("nav.dashboard");
			case "goals":
				return t("nav.goals");
			case "goal":
				return this.plugin.index.goalByName(n.name)?.note ?? n.name;
			case "habits":
				return t("nav.habits");
			case "habit": {
				const log = this.plugin.index.habits.get(n.id);
				return log ? plainTitle(log.title) || log.id : t("nav.habits");
			}
			case "filters":
				return t("filters.title");
			case "members":
				return t("members.title");
			case "completed":
				return t("nav.completed");
			case "custom":
				return this.customFilter(n.id)?.name ?? t("filter.notfound");
			case "project":
				return n.name;
			case "label":
				return `#${n.name}`;
			case "filter": {
				const titles: Record<string, string> = {
					overdue: "filters.overdue",
					deadline: "filters.deadline",
					mine: "filters.mine",
					blocked: "filters.blocked",
					inprogress: "filters.inProgress",
					nodate: "filters.noDate",
					started: "filters.started",
					blocking: "filters.blocking",
					cancelled: "filters.cancelled",
				};
				return t(titles[n.id] ?? `filters.${n.id}`);
			}
		}
	}

	private contextPrefill(): { due?: string; project?: string; label?: string; goal?: string } {
		const n = this.nav;
		if (n.type === "today") return { due: today() };
		if (n.type === "project") return { project: n.name };
		if (n.type === "label") return { label: n.name };
		if (n.type === "goal") return { goal: n.name };
		return {};
	}

	/**
	 * Scroll to put back after a rebuild.
	 * The screen on display keeps its live offset. A screen we are returning to uses the offset it was left at.
	 * A scroller that has not been laid out yet still reads 0, so a saved offset wins until the list has a height.
	 */
	private contentTop(el: HTMLElement, key: string): number {
		if (this.pendingTop?.key === key) return this.pendingTop.top;
		const live = el.scrollTop;
		const saved = this.memory.content.get(key) ?? 0;
		if (this.scrolledNav !== key) return saved;
		const laidOut = el.scrollHeight > el.clientHeight + 1;
		if (!laidOut && live === 0 && saved > 0) return saved;
		return live;
	}

	/** Remember the scroll of the screen still on display, before it is rebuilt or replaced. */
	private snapshotScroll(): void {
		if (!this.scrolledNav) return;
		const el = this.contentEl2;
		if (!el.clientHeight) return; // hidden: it reads 0 whatever the position
		const top = el.scrollTop;
		const saved = this.memory.content.get(this.scrolledNav) ?? 0;
		// a rebuild can zero the scroller before layout; don't let that erase a real position
		const laidOut = el.scrollHeight > el.clientHeight + 1;
		if (laidOut || top > 0 || saved === 0) this.memory.content.set(this.scrolledNav, top);
		const board = el.querySelector<HTMLElement>(".tdt-board");
		if (board) this.memory.board.set(this.scrolledNav, board.scrollLeft);
	}

	private placeScroll(el: HTMLElement, key: string, top: number): void {
		const boardX = this.memory.board.get(key) ?? 0;
		this.pendingTop = el.clientHeight ? null : { key, top };
		const apply = () => {
			if (!el.isConnected || this.scrolledNav !== key) return;
			el.scrollTop = top;
			const board = el.querySelector<HTMLElement>(".tdt-board");
			if (board) board.scrollLeft = boardX;
		};
		apply();
		// the list's height is sometimes not ready in the same turn the DOM is built
		if (top > 0 && el.scrollTop + 1 < top) window.requestAnimationFrame(apply);
	}

	private renderContent(): void {
		const el = this.contentEl2;
		const key = navKey(this.nav);
		this.snapshotScroll();
		const top = this.contentTop(el, key);
		this.scrolledNav = key;
		el.empty();
		el.removeClass("is-fill"); // only the calendar time grids fill the pane
		const idx = this.plugin.index;
		if (!idx.built) {
			el.createDiv({ cls: "tdt-muted tdt-loading", text: t("loading") });
		} else if (this.nav.type === "dashboard") {
			this.renderDashboard(el);
		} else if (this.nav.type === "goals") {
			this.renderGoalsPage(el);
		} else if (this.nav.type === "goal") {
			this.renderGoal(el);
		} else if (this.nav.type === "habits" || this.nav.type === "habit") {
			this.renderHabits(el);
		} else if (this.nav.type === "filters") {
			this.renderFilters(el);
		} else if (this.nav.type === "members") {
			this.renderMembers(el);
		} else if (this.nav.type === "custom" && !this.customFilter(this.nav.id)) {
			const box = el.createDiv({ cls: "tdt-empty" });
			box.createEl("h3", { text: t("filter.notfound") });
			const b = box.createEl("button", { cls: "tdt-link-btn", type: "button" });
			setIcon(b.createSpan({ cls: "tdt-ico" }), "layout-grid");
			b.createSpan({ text: t("nav.filters") });
			this.registerDomEvent(b, "click", () => this.go({ type: "filters" }));
		} else {
			this.renderTasks(el, this.nav);
		}
		this.placeScroll(el, key, top);
	}

	private makeCtx(view: ViewState, visible: Set<Task>): UICtx {
		const nav = this.nav;
		const projectPath = nav.type === "project" ? `${this.plugin.settings.projectsFolder}/${nav.name}.md` : undefined;
		return {
			sections: projectPath ? this.plugin.index.sectionsOf(projectPath) : undefined,
			projectPath,
			app: this.app,
			plugin: this.plugin,
			owner: this,
			todayS: today(),
			nav: this.nav,
			view,
			visible,
			query: this.viewQuery(),
			openDetail: (task) => new TaskDetailModal(this.app, this.plugin, task).open(),
			quickAdd: (o) => this.plugin.openQuickAdd(o),
			setView: (patch) => this.setViewState({ ...view, ...patch }),
			selection: this.selection,
			onSelectionChange: () => this.syncSelection(),
			bulkMenu: (at) => openBulkMenu(this.bulkHost(), at),
		};
	}

	/** Tasks of archived projects only appear in that project, in Completed and in the search window. */
	private poolFor(nav: NavTarget): Task[] {
		const idx = this.plugin.index;
		return nav.type === "project" || nav.type === "completed" ? idx.all : idx.activeTasks;
	}

	private projectFile(name: string): TFile | null {
		const f = this.app.vault.getAbstractFileByPath(`${this.plugin.settings.projectsFolder}/${name}.md`);
		return f instanceof TFile ? f : null;
	}

	/** Actions of a project in the sidebar: edit it, add a sub-project, move it, archive or delete it. */
	private projectMenu(name: string, at: MouseEvent | { x: number; y: number }, siblings: string[]): void {
		const menu = new Menu();
		menu.addItem((i) =>
			i
				.setTitle(t("project.edit"))
				.setIcon("pencil")
				.onClick(() => void this.renameProject(name)),
		);
		menu.addItem((i) =>
			i
				.setTitle(t("project.addSub"))
				.setIcon("folder-plus")
				.onClick(() => void this.addSubProject(name)),
		);
		const idx = this.plugin.index;
		const current = idx.ancestorsOf(name)[0];
		const blocked = new Set([name, ...idx.descendantsOf(name)]);
		const targets: { name: string; depth: number }[] = [];
		const walk = (nodes: ProjectNode[]) => {
			for (const n of nodes) {
				if (blocked.has(n.name)) continue;
				targets.push({ name: n.name, depth: n.depth });
				walk(n.children);
			}
		};
		walk(idx.projectTree());
		if (current || targets.length)
			submenu(menu, t("project.moveTo"), "corner-down-right", (sub) => {
				sub.addItem((i) =>
					i
						.setTitle(t("project.topLevel"))
						.setIcon("layout-list")
						.setChecked(!current)
						.onClick(() => {
							if (current) void this.plugin.editor.run(() => this.plugin.editor.setProjectParent(name, null));
						}),
				);
				for (const tg of targets) {
					sub.addItem((i) =>
						i
							.setTitle(`${"\u2003".repeat(tg.depth)}${tg.name}`)
							.setIcon("hash")
							.setChecked(tg.name === current)
							.onClick(() => {
								if (tg.name !== current) void this.plugin.editor.run(() => this.plugin.editor.setProjectParent(name, tg.name));
							}),
					);
				}
			});
		this.addMoveItems(menu, "project", siblings, name);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle(t("project.archive"))
				.setIcon("archive")
				.onClick(() => {
					if (window.confirm(t("project.archive.confirm"))) void this.setArchived(name, true);
				}),
		);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle(t("project.delete"))
				.setIcon("trash-2")
				.onClick(() => {
					if (window.confirm(t("project.delete.confirm"))) void this.deleteProject(name);
				}),
		);
		if (at instanceof MouseEvent) menu.showAtMouseEvent(at);
		else menu.showAtPosition(at);
	}

	/** "Move up" / "Move down" among `siblings` (shown only when there is somewhere to go). */
	private addMoveItems(menu: Menu, kind: "project" | "filter" | "pinnedFilter" | "pinnedLabel", siblings: string[], key: string): void {
		const up = neighbour(siblings, key, -1);
		const down = neighbour(siblings, key, 1);
		if (up) menu.addItem((i) => i.setTitle(t("reorder.up")).setIcon("arrow-up").onClick(() => void this.reorderNav(kind, siblings, key, up, "before")));
		if (down) menu.addItem((i) => i.setTitle(t("reorder.down")).setIcon("arrow-down").onClick(() => void this.reorderNav(kind, siblings, key, down, "after")));
	}

	/** Put a sidebar project or saved filter before/after a sibling and remember it. */
	private async reorderNav(kind: "project" | "filter" | "pinnedFilter" | "pinnedLabel", siblings: string[], moved: string, target: string, where: "before" | "after"): Promise<void> {
		const s = this.plugin.settings;
		const field = kind === "project" ? "projectOrder" : kind === "filter" ? "filterOrder" : kind === "pinnedFilter" ? "pinnedFilters" : "pinnedLabels";
		const next = moveInOrder(siblings, s[field], moved, target, where);
		if (next === s[field]) return;
		s[field] = next;
		await this.plugin.saveSettings();
		this.render();
	}

	/** True when some task, pin or colour already uses this label name. */
	private labelTaken(name: string): boolean {
		const s = this.plugin.settings;
		return this.plugin.index.all.some((t) => t.labels.includes(name)) || s.pinnedLabels.includes(name) || Object.prototype.hasOwnProperty.call(s.labelColors, name);
	}

	/** Ask for a new name and rewrite the label on every task, plus pins, colours and filters. */
	private async renameLabel(name: string): Promise<void> {
		const r = await promptSection(this.app, t("label.rename"), { withDescription: false, name, placeholder: t("label.name") });
		if (!r) return;
		const clean = TaskEditor.labelName(r.name);
		if (!clean) {
			new Notice(t("label.invalid"));
			return;
		}
		if (clean === name) return;
		if (this.labelTaken(clean) && !window.confirm(t("label.merge", name, clean))) return;
		const next = await this.plugin.editor.run(() => this.plugin.editor.renameLabel(name, clean));
		if (!next || next === name) return;
		if (followLabelRename(this.plugin.settings, name, next)) await this.plugin.saveSettings();
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			(leaf.view as TasksView).retargetLabel(name, next);
		}
		this.plugin.refreshViews();
	}

	/** Point an open label page at the name it just received, without a history step. */
	retargetLabel(from: string, to: string): void {
		if (this.nav.type !== "label" || this.nav.name !== from) return;
		this.nav = { type: "label", name: to };
		void this.leaf.setViewState({ type: VIEW_TYPE, state: { nav: navKey(this.nav) } });
	}

	/** The paragraph under the project title. Click it to edit, the same way a section description works. */
	private mountProjectDescription(box: HTMLElement, name: string): void {
		const path = `${this.plugin.settings.projectsFolder}/${name}.md`;
		const lines = this.plugin.index.projectDescription(name);
		const descEl = box.createDiv({ cls: "tdt-section-desc" });
		const show = () => {
			descEl.empty();
			descEl.removeClass("is-editing");
			descEl.toggleClass("is-empty", !lines.length);
			if (lines.length) renderInline(descEl, lines.join(" "), this.app, path, this);
		};
		const edit = () => {
			descEl.empty();
			descEl.addClass("is-editing");
			descEl.removeClass("is-empty");
			const ta = descEl.createEl("textarea", { cls: "tdt-detail-desc", attr: { rows: "2", placeholder: t("task.desc.ph") } });
			ta.value = lines.join("\n");
			attachLinkSuggest(this.app, ta, path);
			ta.focus();
			let cancelled = false;
			const save = () => {
				if (cancelled) return;
				const v = ta.value.trim();
				if (v === lines.join("\n")) return show();
				void this.plugin.editor.run(() => this.plugin.editor.setProjectDescription(name, v));
			};
			ta.addEventListener("blur", save);
			ta.addEventListener("keydown", (e) => {
				if (e.key === "Escape") {
					e.stopPropagation();
					cancelled = true;
					show();
				} else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
					e.preventDefault();
					ta.blur();
				}
			});
		};
		show();
		descEl.addEventListener("click", () => {
			if (!descEl.hasClass("is-editing")) edit();
		});
	}

	/** Ask for a new name, description and colour, then keep the open view on the project. */
	private async renameProject(name: string): Promise<void> {
		const before = this.plugin.index.projectDescription(name).join("\n");
		const beforeColor = this.plugin.index.projectColor(name) ?? null;
		const r = await promptSection(this.app, t("project.edit"), {
			name,
			description: before,
			placeholder: t("project.name"),
			color: {
				label: t("project.color"),
				value: beforeColor ?? undefined,
				clearLabel: t("color.default"),
				saved: this.plugin.settings.savedColors,
				onRemember: (hex) => void this.plugin.rememberSavedColor(hex),
				onForget: (hex) => void this.plugin.forgetSavedColor(hex),
			},
		});
		if (!r) return;
		const clean = TaskEditor.projectName(r.name);
		if (!clean) {
			new Notice(t("project.empty"));
			return;
		}
		const descChanged = r.description !== before;
		const nextColor = r.color ? normalizeColor(r.color) ?? null : null;
		const colorChanged = nextColor !== beforeColor;
		if (clean === name && !descChanged && !colorChanged) return;
		const next = await this.plugin.editor.run(async () => {
			const renamed = clean === name ? name : await this.plugin.editor.renameProject(name, clean);
			if (!renamed) return;
			if (descChanged) await this.plugin.editor.setProjectDescription(renamed, r.description);
			if (colorChanged) await this.plugin.editor.setProjectColor(renamed, nextColor);
			return renamed;
		});
		if (!next || next === name) return;
		if (followProjectRename(this.plugin.settings, name, next)) await this.plugin.saveSettings();
		await this.plugin.index.reindexPath(`${this.plugin.settings.projectsFolder}/${next}.md`);
		await this.plugin.index.refreshHabits();
		if (this.nav.type === "project" && this.nav.name === name) this.go({ type: "project", name: next });
		else this.render();
	}

	/** Ask for a name and create a project under `parent`, then open it. */
	private async addSubProject(parent: string): Promise<void> {
		const r = await promptSection(this.app, t("project.addSub"), { placeholder: t("project.name") });
		if (!r) return;
		const name = await this.plugin.editor.run(() => this.plugin.editor.createProject(r.name, parent, r.description));
		if (!name) return;
		await this.plugin.index.reindexPath(`${this.plugin.settings.projectsFolder}/${name}.md`);
		this.go({ type: "project", name });
	}

	/** Trash the project note. Leave the view when it was the open project. */
	private async deleteProject(name: string): Promise<void> {
		const ok = await this.plugin.editor.run(() => this.plugin.editor.deleteProject(name));
		if (ok && this.nav.type === "project" && this.nav.name === name) this.go({ type: "inbox" });
	}

	/** Archive = `status: archived` in the project note's frontmatter; restore removes the property. */
	private async setArchived(name: string, archived: boolean): Promise<void> {
		if (!this.projectFile(name)) return;
		await this.plugin.editor.run(() => this.plugin.editor.setProjectArchived(name, archived));
	}

	/** The members page: everyone with a note in the members folder, with create, edit and delete. */
	private renderMembers(el: HTMLElement): void {
		const idx = this.plugin.index;
		const s = this.plugin.settings;
		const wrap = el.createDiv({ cls: "tdt-filters tdt-members" });
		const list = wrap.createDiv({ cls: "tdt-filters-list" });
		const q = this.viewQuery().trim();
		const members = idx.members.filter((m) => matchesSearch([m.name, m.email], q));
		if (!members.length) list.createDiv({ cls: "tdt-muted", text: t(idx.members.length ? "search.nothing" : "members.empty") });
		for (const m of members) {
			const row = list.createDiv({ cls: "tdt-filters-row tdt-member-row", attr: { role: "button", tabindex: "0" } });
			memberAvatar(row, this.app, m);
			appendHighlighted(row.createSpan({ cls: "tdt-filters-label" }), m.name, q);
			if (s.me === m.key) row.createSpan({ cls: "tdt-member-me", text: t("assignee.me") });
			const open = memberReferences(idx.all, m.key).openAssigned;
			if (open) row.createSpan({ cls: "tdt-nav-count", text: String(open), attr: { title: t("member.tasks") } });
			const more = row.createEl("button", { cls: "clickable-icon tdt-filter-more", attr: { "aria-label": "More", type: "button" } });
			setIcon(more, "more-horizontal");
			this.registerDomEvent(more, "click", (e) => {
				e.stopPropagation();
				const menu = new Menu();
				menu.addItem((i) => i.setTitle(t("member.edit")).setIcon("pencil").onClick(() => new MemberDialog(this.plugin, m).open()));
				// with an Obdoist Connect account, "Me" follows its email and is not picked
				if (this.plugin.meSource === "manual")
					menu.addItem((i) =>
						i
							.setTitle(s.me === m.key ? t("member.unsetMe") : t("member.asMe"))
							.setIcon("user-check")
							.onClick(async () => {
								this.plugin.setMe(s.me === m.key ? "" : m.key);
								await this.plugin.saveSettings();
								this.plugin.refreshViews();
							}),
					);
				menu.addItem((i) => i.setTitle(t("member.openNote")).setIcon("file-text").onClick(() => void this.app.workspace.openLinkText(m.path, "", false)));
				menu.addSeparator();
				menu.addItem((i) =>
					i
						.setTitle(t("member.delete"))
						.setIcon("trash-2")
						.onClick(() => void confirmDeleteMember(this.plugin, m)),
				);
				menu.showAtMouseEvent(e);
			});
			this.registerDomEvent(row, "click", () => new MemberDialog(this.plugin, m).open());
			this.registerDomEvent(row, "keydown", (e) => {
				if (e.key === "Enter") new MemberDialog(this.plugin, m).open();
			});
		}
		// like "Add task" at the end of a task list
		const addRow = wrap.createEl("button", { cls: "tdt-add-inline", type: "button" });
		setIcon(addRow.createSpan({ cls: "tdt-ico" }), "plus");
		addRow.createSpan({ text: t("member.addRow") });
		this.registerDomEvent(addRow, "click", () => new MemberDialog(this.plugin).open());
	}

	/** What a Layout filter says, in words (a member key becomes the member's name). */
	private filterText(f: ActiveViewFilter, view: ViewState): string {
		switch (f.key) {
			case "priority":
				return t(`p${view.priority}`);
			case "label":
				return `#${view.label}`;
			case "hideBlocked":
				return t("layout.hideBlocked");
			case "onlyInProgress":
				return t("layout.onlyInProgress");
			case "assignee":
				if (view.assignee === "me") return t("assignee.me");
				if (view.assignee === "me+none") return t("assignee.meAndNone");
				if (view.assignee === "none") return t("assignee.none");
				return this.plugin.index.members.find((m) => m.key === view.assignee)?.name ?? view.assignee;
		}
	}

	/** A strip above the tasks naming the Layout filters that are hiding some of them, each with a way to drop it. */
	private renderFilterNotice(el: HTMLElement, view: ViewState): void {
		const active = activeViewFilters(view);
		if (!active.length) return;
		const bar = el.createDiv({ cls: "tdt-filter-notice" });
		setIcon(bar.createSpan({ cls: "tdt-ico" }), "filter");
		bar.createSpan({ cls: "tdt-filter-notice-text", text: t("filter.active") });
		for (const f of active) {
			const chip = bar.createSpan({ cls: "tdt-filter-chip" });
			const text = chip.createSpan({ text: this.filterText(f, view) });
			if (f.key === "label") applyColor(text, labelColor(this.plugin.settings.labelColors, view.label));
			const x = chip.createEl("button", { cls: "clickable-icon tdt-filter-chip-x", attr: { "aria-label": t("filter.clear"), type: "button" } });
			setIcon(x, "x");
			this.registerDomEvent(x, "click", () => this.setViewState({ ...view, ...f.clear }));
		}
		if (active.length > 1) {
			const all = bar.createEl("button", { cls: "tdt-link-btn", text: t("filter.clearAll"), type: "button" });
			this.registerDomEvent(all, "click", () => this.setViewState({ ...view, ...clearAll(active) }));
		}
	}

	private renderArchivedBanner(el: HTMLElement, name: string): void {
		const bar = el.createDiv({ cls: "tdt-archived-banner" });
		setIcon(bar.createSpan({ cls: "tdt-ico" }), "archive");
		// archived only because a project above it is: restoring means restoring that one
		const by = this.plugin.index.archivedBy(name) ?? name;
		bar.createSpan({ cls: "tdt-archived-text", text: by === name ? t("project.archived") : t("project.archivedWith", by) });
		const b = bar.createEl("button", { text: by === name ? t("project.restore") : t("project.restoreParent", by), type: "button" });
		this.registerDomEvent(b, "click", () => void this.setArchived(by, false));
		const del = bar.createEl("button", { text: t("project.delete"), type: "button" });
		this.registerDomEvent(del, "click", () => {
			if (window.confirm(t("project.delete.confirm"))) void this.deleteProject(name);
		});
	}

	private renderTasks(el: HTMLElement, nav: NavTarget): void {
		const view = this.viewState();
		const todayS = today();
		const calendar = view.mode === "calendar";
		const wide = calendar || view.mode === "gantt"; // Today/Upcoming: every dated task, not just today's
		const pool = this.poolFor(nav);
		const q = this.viewQuery();
		const tasks = q.trim()
			? selectTasks(nav, pool, todayS, this.plugin.settings, view, wide, this.plugin.index.filters).filter((x) => taskMatchesQuery(x, q))
			: selectTasks(nav, pool, todayS, this.plugin.settings, view, wide, this.plugin.index.filters);
		const ctx = this.makeCtx(view, new Set(tasks));
		if (nav.type === "project" && this.plugin.index.archived.has(nav.name)) this.renderArchivedBanner(el, nav.name);
		if (nav.type !== "completed") this.renderFilterNotice(el, view);

		const counted = (x: Task) => (nav.type === "filter" && nav.id === "cancelled" ? x.cancelled : !x.done);
		const open =
			nav.type === "completed"
				? tasks.length
				: tasks.filter((x) => counted(x) && (q.trim() ? !x.parent || !ctx.visible.has(x.parent) : !x.parent)).length;
		if (open || tasks.length) {
			const sub = el.createDiv({ cls: "tdt-subtitle" });
			sub.setText(open === 1 ? t("count.task") : t("count.tasks", open));
			// the Overdue page is not grouped by date, so the button of that group goes here
			if (nav.type === "filter" && nav.id === "overdue" && !calendar) rescheduleButton(sub, ctx, overdueTasks(tasks, todayS));
		}

		if (q.trim() && !tasks.length) {
			el.createDiv({ cls: "tdt-muted", text: t("search.empty") });
			return;
		}
		if (calendar) {
			this.renderLinkExisting(el);
			renderCalendar(el, tasks, ctx, () => this.renderContent());
			return;
		}
		const sections = ctx.sections ?? [];
		if (!tasks.length && !(nav.type === "project" && sections.length)) {
			this.renderEmpty(el, nav);
			// everything may be done or cancelled: keep the way to reach those tasks
			this.renderSettledToggles(el, nav, view, todayS);
			return;
		}
		const narrow = <T extends { tasks: unknown[] }>(groups: T[]): T[] => (q.trim() ? groups.filter((g) => g.tasks.length) : groups);
		// projects: headings of the note are sections (like Todoist), unless the user groups by something else
		const useSections = nav.type === "project" && view.groupBy === "none" && sections.length > 0;
		if (view.mode === "board" && nav.type !== "completed") {
			this.renderLinkExisting(el);
			if (useSections) {
				renderBoard(el, narrow(sectionGroups(nav, tasks, sections, todayS, view)), ctx, "section");
				return;
			}
			const eff = view.groupBy !== "none" ? view.groupBy : nav.type === "today" || nav.type === "upcoming" ? "date" : "priority";
			const groups = groupTasks(nav, tasks, todayS, { ...view, groupBy: eff }, { members: this.plugin.index.members, goals: this.plugin.index.goals });
			renderBoard(el, narrow(groups), ctx, eff);
			return;
		}
		if (view.mode === "gantt" && nav.type !== "completed") {
			this.renderLinkExisting(el);
			// Today/Upcoming would group by date; a Gantt reads better grouped by project
			const gv = (nav.type === "today" || nav.type === "upcoming") && view.groupBy === "none" ? { ...view, groupBy: "project" as const } : view;
			renderGantt(el, narrow(useSections ? sectionGroups(nav, tasks, sections, todayS, view) : groupTasks(nav, tasks, todayS, gv, { members: this.plugin.index.members, goals: this.plugin.index.goals })), ctx);
			return;
		}
		const listGroups = narrow(useSections ? sectionGroups(nav, tasks, sections, todayS, view) : groupTasks(nav, tasks, todayS, view, { members: this.plugin.index.members, goals: this.plugin.index.goals }));
		// grouping by assignee offers a group per member for the board; the list only shows the used ones
		renderList(el, view.groupBy === "assignee" ? listGroups.filter((g) => g.tasks.length) : listGroups, ctx);
		this.renderSettledToggles(el, nav, view, todayS);
	}

	/** "Show completed (N)" and "Show cancelled (N)" under the list. */
	private renderSettledToggles(el: HTMLElement, nav: NavTarget, view: ViewState, todayS: string): void {
		if (nav.type === "completed" || nav.type === "filter") return;
		const box = el.createDiv({ cls: "tdt-settled-toggles" });
		this.renderSettledToggle(box, view, todayS, "completed", nav);
		this.renderSettledToggle(box, view, todayS, "cancelled", nav);
		if (!box.childElementCount) box.remove();
	}

	private renderSettledToggle(el: HTMLElement, view: ViewState, todayS: string, kind: "completed" | "cancelled", nav: NavTarget): void {
		const on = kind === "completed" ? view.showCompleted : view.showCancelled;
		let label: string;
		if (on) label = t(kind === "completed" ? "completed.hide" : "cancelled.hide");
		else {
			const shown = selectTasks(nav, this.poolFor(nav), todayS, this.plugin.settings, {
				...view,
				...(kind === "completed" ? { showCompleted: true } : { showCancelled: true }),
			}, false, this.plugin.index.filters);
			const n = shown.filter((x) => (kind === "completed" ? x.done && !x.cancelled : x.cancelled)).length;
			if (!n) return;
			label = t(kind === "completed" ? "completed.show" : "cancelled.show", n);
		}
		const b = el.createEl("button", { cls: `tdt-link-btn tdt-show-${kind}`, type: "button" });
		setIcon(b.createSpan({ cls: "tdt-ico" }), kind === "completed" ? "check-circle-2" : "ban");
		b.createSpan({ text: label });
		this.registerDomEvent(b, "click", () => this.setViewState({ ...view, [kind === "completed" ? "showCompleted" : "showCancelled"]: !on }));
	}

	/** Board, Gantt and calendar have no single "Add task" row, so the link control sits above them. */
	private renderLinkExisting(el: HTMLElement): void {
		if (this.nav.type !== "goal") return;
		const goal = this.plugin.index.goalByName(this.nav.name);
		if (goal) linkExistingButton(el, this, this.plugin, goal);
	}

	private renderEmpty(el: HTMLElement, nav: NavTarget): void {
		const box = el.createDiv({ cls: "tdt-empty" });
		const art = box.createSvg("svg", { attr: { viewBox: "0 0 120 120", width: "120", height: "120", "aria-hidden": "true" } });
		art.createSvg("circle", { attr: { cx: "60", cy: "60", r: "44", fill: "var(--tdt-accent-soft)" } });
		const check = art.createSvg("g", {
			attr: { fill: "none", stroke: "var(--tdt-accent)", "stroke-width": "6", "stroke-linecap": "round", "stroke-linejoin": "round" },
		});
		check.createSvg("circle", { attr: { cx: "60", cy: "60", r: "26" } });
		check.createSvg("path", { attr: { d: "M48 61l9 9 17-19" } });
		const sparks = art.createSvg("g", { attr: { fill: "var(--tdt-yellow)" } });
		sparks.createSvg("path", { attr: { d: "M96 22l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" } });
		sparks.createSvg("path", { attr: { d: "M22 84l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" } });
		const key = ["today", "inbox", "upcoming", "completed", "project"].includes(nav.type) ? nav.type : "generic";
		box.createEl("h3", { text: t(`empty.${key}.title`) });
		box.createEl("p", { text: t(`empty.${key}.desc`) });
		if (nav.type !== "filter" && nav.type !== "completed" && nav.type !== "custom") {
			const actions = box.createDiv({ cls: "tdt-empty-actions" });
			const b = actions.createEl("button", { cls: "tdt-add-task is-inline", type: "button" });
			setIcon(b.createSpan({ cls: "tdt-add-ico" }), "plus");
			b.createSpan({ text: t("addTask") });
			this.registerDomEvent(b, "click", () => this.plugin.openQuickAdd(this.contextPrefill()));
			if (nav.type === "goal") {
				const goal = this.plugin.index.goalByName(nav.name);
				if (goal) linkExistingButton(actions, this, this.plugin, goal, "tdt-empty-link");
			}
		}
	}

	/** What to do now and the figures over the index. */
	private renderDashboard(el: HTMLElement): void {
		const s = this.plugin.settings;
		const idx = this.plugin.index;
		const tasks = idx.activeTasks;
		const now = today();
		renderDashboard(
			el,
			{
				tasks,
				today: now,
				weekStart: s.weekStart,
				me: s.me,
				members: idx.members,
				projects: idx.projectNames(),
				isInbox: (x) => !x.project,
				goals: idx.goals,
				parentOf: idx.parentOf,
				events: this.plugin.ics.eventsBetween(now, addDays(now, 6)),
				capacity: s.dayHours * 60,
			},
			this.makeCtx({ ...DEFAULT_VIEW }, new Set(tasks)),
			{ go: (nav) => this.go(nav), hidden: s.dashHidden, state: this.memory.dash },
		);
		// drawn with the calendars as last downloaded, then once more if a download brought something new
		const drawn = el.firstElementChild;
		void this.plugin.ics.refresh().then((changed) => {
			if (changed && drawn?.isConnected) this.renderContent();
		});
	}

	private renderHabits(el: HTMLElement): void {
		const idx = this.plugin.index;
		const ed = this.plugin.editor;
		const tasks = this.habitTasks();
		renderHabits(el, {
			logs: [...idx.habits.values()],
			today: today(),
			weekStart: this.plugin.settings.weekStart,
			open: this.nav.type === "habit" ? this.nav.id : null,
			// the detail is a page of its own, so the back and forward arrows move between it and the list
			setOpen: (id) => this.go(id ? { type: "habit", id } : { type: "habits" }),
			setDay: (id, date, state) => void this.setHabitDay(id, date, state),
			goalOf: (log) => this.goalNameOf(tasks.get(log.id), log.goal),
			openProject: (name) => this.go({ type: "project", name }),
			openGoal: (name) => this.go({ type: "goal", name }),
			taskOf: (id) => this.habitTaskLink(tasks.get(id)),
			deleteHabit: (id) => {
				if (!window.confirm(t("habit.orphan.confirm"))) return;
				void ed.run(() => ed.deleteHabit(id)).then(() => this.go({ type: "habits" }));
			},
			layout: this.habitsLayout(),
			query: this.nav.type === "habits" ? this.viewQuery().trim() : "",
		});
	}

	/** The task that writes each habit log: the open occurrence, or the one finished last. */
	private habitTasks(): Map<string, Task> {
		const out = new Map<string, Task>();
		const open = (x: Task) => !x.done && !x.cancelled;
		for (const task of this.plugin.index.all) {
			if (!task.habitId) continue;
			const cur = out.get(task.habitId);
			if (!cur || (open(task) && !open(cur)) || (!open(cur) && !open(task) && (task.doneDate ?? "") > (cur.doneDate ?? ""))) out.set(task.habitId, task);
		}
		return out;
	}

	/** Mark a day of a habit. Today goes through its task when that is due, so the task and the log agree. */
	private async setHabitDay(id: string, date: string, state: HabitState | null): Promise<void> {
		const ed = this.plugin.editor;
		const now = today();
		const task = this.habitTasks().get(id);
		if (date === now && task && isLiveHabit(task)) {
			const planned = taskDate(task);
			const entry = this.plugin.index.habits.get(id)?.entries.get(now);
			if (state === "done" && (!planned || planned <= now)) return toggleTask(this.makeCtx({ ...DEFAULT_VIEW }, new Set([task])), task);
			if (state === "skip" && planned === now && entry !== "done" && !effectiveTarget(task.recurrence, task.target)) {
				await ed.run(() => ed.skipHabit(task));
				return;
			}
			if (state === null && entry === "done") {
				const whole = await ed.run(() => ed.clearHabitToday(id));
				if (whole === false) new Notice(t("habits.logOnly"));
				return;
			}
		}
		await ed.run(() => ed.setHabitDay(id, date, state));
	}

	private habitTaskLink(task: Task | undefined): HabitTaskLink | undefined {
		if (!task) return;
		return {
			title: plainTitle(task.title) || task.title || t("habits.openTask"),
			recurrence: task.recurrence,
			target: task.target,
			live: isLiveHabit(task),
			date: taskDate(task),
			blockedBy: task.isBlocked ? blockerNames(task) : undefined,
			open: () => new TaskDetailModal(this.app, this.plugin, task).open(),
		};
	}

	/** The note name of the goal a habit is aligned to. The task wins; the log is the fallback. */
	private goalNameOf(task: Task | undefined, logged?: string): string | undefined {
		const raw = task?.goal ?? logged;
		if (!raw) return undefined;
		return this.plugin.index.goalByName(raw)?.note ?? raw;
	}

	/** Names and avatars of the members goals are assigned to. */
	private readonly goalPeople: GoalPeople = {
		nameOf: (assignee) => this.plugin.index.memberByName(assignee)?.name ?? assignee,
		avatar: (parent, assignee) => renderAvatar(parent, { plugin: this.plugin, owner: this, app: this.app }, assignee, { small: true }),
	};

	private renderGoalsPage(el: HTMLElement): void {
		const ed = this.plugin.editor;
		const layout = this.goalsLayout();
		const q = this.viewQuery().trim();
		const goals = q ? this.plugin.index.goals.filter((g) => matchesSearch([g.note, g.area, g.why, g.assignee ? this.goalPeople.nameOf(g.assignee) : "", ...(g.keyResults ?? []).map((k) => k.text)], q)) : this.plugin.index.goals;
		if (q && !goals.length && this.plugin.index.goals.length) {
			el.createDiv({ cls: "tdt-dash-note", text: t("search.nothing") });
			return;
		}
		// a search looks at the paused and closed goals too
		const shown = q ? { ...layout, showPaused: true, showCompleted: true, showAbandoned: true } : layout;
		if (layout.mode === "gantt" && this.plugin.settings.goalsFolder && goals.length) {
			renderGoalsGantt(el, {
				people: this.goalPeople,
				me: this.plugin.settings.me,
				goals,
				layout: shown,
				query: q,
				todayS: today(),
				weekStart: this.plugin.settings.weekStart,
				owner: this,
				open: (goal) => this.go({ type: "goal", name: goal.note }),
				setDates: (goal, patch) => void ed.run(() => ed.setGoalDates(goal, patch)),
				setZoom: (zoom) => this.setGoalsLayout({ ...layout, zoom }),
				setLayout: (next) => this.setGoalsLayout(next),
				order: this.plugin.settings.goalOrder,
			});
			return;
		}
		renderGoals(el, {
			people: this.goalPeople,
			me: this.plugin.settings.me,
			goals,
			areas: this.plugin.index.areas,
			layout: shown,
			query: q,
			tasks: this.plugin.index.activeTasks,
			todayS: today(),
			folder: this.plugin.settings.goalsFolder,
			open: (goal) => this.go({ type: "goal", name: goal.note }),
			setStatus: (goal, status) => void ed.run(() => ed.setGoalStatus(goal.path, status)),
			rhythm: (goal) => this.goalRhythm(goal),
			setLayout: (next) => this.setGoalsLayout(next),
			order: this.plugin.settings.goalOrder,
			setOrder: (next) => {
				this.plugin.settings.goalOrder = next;
				window.clearTimeout(this.saveTimer);
				this.saveTimer = window.setTimeout(() => void this.plugin.saveSettings(), 400);
				this.render();
			},
			edit: (goal) => this.openGoalDialog(goal),
			create: () => this.openGoalDialog(),
			coverSrc: (goal) => goalCoverSrc(this.app, goal.path, goal.cover),
		});
	}

	private renderGoal(el: HTMLElement): void {
		if (this.nav.type !== "goal") return;
		const goal = this.plugin.index.goalByName(this.nav.name);
		if (!goal) {
			renderGoalMissing(el, () => this.go({ type: "goals" }));
			return;
		}
		const ed = this.plugin.editor;
		renderGoalBanner(el, {
			people: this.goalPeople,
			goal,
			tasks: this.plugin.index.activeTasks,
			todayS: today(),
			rhythm: this.goalRhythm(goal),
			setStatus: (status) => void ed.run(() => ed.setGoalStatus(goal.path, status)),
			toggleKeyResult: (kr) => void ed.run(() => ed.toggleKeyResult(goal, kr)),
			addKeyResult: (text) => void ed.run(() => ed.addKeyResult(goal, text)),
			editKeyResult: (kr, text) => void ed.run(() => ed.editKeyResult(goal, kr, text)),
			removeKeyResult: (kr) => void ed.run(() => ed.removeKeyResult(goal, kr)),
			moveKeyResult: (kr, to) => void ed.run(() => ed.moveKeyResult(goal, kr, to)),
			coverSrc: goalCoverSrc(this.app, goal.path, goal.cover),
		});
		this.renderTasks(el, this.nav);
		renderGoalHabits(el, { habits: this.habitsOf(goal), openHabit: (id) => this.go({ type: "habit", id }) });
	}

	/** Create a goal, or edit one. A rename follows the open goal; deleting it returns to the list. */
	private openGoalDialog(goal?: Goal): void {
		const opened = goal?.note;
		new GoalDialog(this.plugin, goal, (name, deleted) => {
			if (deleted) {
				if (this.nav.type === "goal" && this.nav.name === opened) this.go({ type: "goals" });
				return;
			}
			// its own layout, its place in the manual order and the last open view follow a rename
			if (opened && name !== opened && followGoalRename(this.plugin.settings, opened, name)) void this.plugin.saveSettings();
			if (!goal) this.go({ type: "goal", name });
			else if (this.nav.type === "goal" && this.nav.name === opened && name !== opened) this.go({ type: "goal", name });
		}).open();
	}

	/** Average 30-day completion of the goal's habits (0–1), or null when none has a log yet. */
	private goalRhythm(goal: Goal): number | null {
		const rates = this.habitsOf(goal).map((h) => h.rate30).filter((r): r is number => r !== null);
		return rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
	}

	/** Open recurring tasks aligned to the goal, one row per habit. */
	private habitsOf(goal: Goal): LinkedHabit[] {
		const todayS = today();
		const weekStart = this.plugin.settings.weekStart;
		const seen = new Set<string>();
		const out: LinkedHabit[] = [];
		for (const task of this.plugin.index.activeTasks) {
			if (task.done || task.cancelled || !task.recurrence || !task.goal || goalKey(task.goal) !== goal.key) continue;
			const key = task.habitId ?? task.key;
			if (seen.has(key)) continue;
			seen.add(key);
			const log = task.habitId ? this.plugin.index.habits.get(task.habitId) : undefined;
			const stats = log ? habitStats(log, todayS, weekStart) : undefined;
			out.push({
				id: task.habitId ?? "",
				title: plainTitle(task.title) || task.title,
				streak: stats?.current ?? 0,
				unit: stats?.unit ?? "day",
				rate30: stats?.rate30 ?? null,
			});
		}
		out.sort((a, b) => compareTitles(a.title, b.title));
		return out;
	}

	private renderFilters(el: HTMLElement): void {
		const idx = this.plugin.index;
		const wrap = el.createDiv({ cls: "tdt-filters" });
		const q = this.viewQuery().trim();
		const section = (title: string) => {
			wrap.createDiv({ cls: "tdt-filters-title", text: title });
			return wrap.createDiv({ cls: "tdt-filters-list" });
		};
		const row = (parent: HTMLElement, icon: string, label: string, count: number, nav: NavTarget, cls = "", pin?: { on: boolean; toggle: () => void }, onMenu?: (e: MouseEvent) => void, tint?: string) => {
			const r = parent.createDiv({ cls: "tdt-filters-row", attr: { role: "button", tabindex: "0" } });
			const ico = r.createSpan({ cls: `tdt-ico${cls ? ` ${cls}` : ""}` });
			if (tint) applyColor(ico, tint);
			setIcon(ico, icon);
			appendHighlighted(r.createSpan({ cls: "tdt-filters-label" }), label, q);
			r.createSpan({ cls: "tdt-nav-count", text: String(count) });
			if (pin) this.pinButton(r, pin.on, pin.toggle);
			if (onMenu) {
				const more = r.createEl("button", { cls: "clickable-icon tdt-filter-more", attr: { "aria-label": t("label.menu"), type: "button" } });
				setIcon(more, "more-horizontal");
				this.registerDomEvent(more, "click", (e) => {
					e.stopPropagation();
					onMenu(e);
				});
				this.registerDomEvent(more, "keydown", (e) => e.stopPropagation());
			}
			this.registerDomEvent(r, "click", () => this.go(nav));
			this.registerDomEvent(r, "keydown", (e) => {
				if (e.key === "Enter") this.go(nav);
			});
		};
		// --- my filters ---------------------------------------------------
		const all = this.sortedFilters();
		const custom = all.filter((cf) => matchesSearch([cf.name, cf.query], q));
		const builtin = BUILTIN_FILTER_IDS.filter((id) => (id !== "mine" || !!this.plugin.settings.me) && matchesSearch([this.titleFor({ type: "filter", id })], q));
		const counts = idx.labelCounts();
		const names = new Set<string>([...counts.keys(), ...this.plugin.settings.pinnedLabels, ...Object.keys(this.plugin.settings.labelColors)]);
		const labels = [...names].filter((name) => matchesSearch([name], q)).sort((a, b) => a.localeCompare(b));
		if (q && !custom.length && !builtin.length && !labels.length) {
			wrap.createDiv({ cls: "tdt-muted", text: t("search.nothing") });
			return;
		}
		const mine = wrap.createDiv({ cls: "tdt-filters-titlerow" });
		mine.createSpan({ cls: "tdt-filters-title", text: t("filter.my") });
		const addBtn = mine.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("filter.add"), type: "button" } });
		setIcon(addBtn, "plus");
		this.registerDomEvent(addBtn, "click", () => new FilterDialog(this.plugin).open());
		const mylist = wrap.createDiv({ cls: "tdt-filters-list" });
		// while searching, a section with nothing found steps aside
		if (q && !custom.length) {
			mine.remove();
			mylist.remove();
		} else if (!custom.length) mylist.createDiv({ cls: "tdt-muted", text: t("filter.empty") });
		for (const cf of custom) {
			const nav: NavTarget = { type: "custom", id: cf.id };
			const r = mylist.createDiv({ cls: "tdt-filters-row", attr: { role: "button", tabindex: "0" } });
			const ico = r.createSpan({ cls: "tdt-ico" });
			applyColor(ico, normalizeColor(cf.color) ?? "accent");
			setIcon(ico, "filter");
			appendHighlighted(r.createSpan({ cls: "tdt-filters-label" }), cf.name, q);
			r.createSpan({ cls: "tdt-nav-count", text: String(this.customCount(cf)) });
			this.pinButton(r, inSidebar(this.plugin.settings, cf.id), () => void this.toggleCustomSidebar(cf));
			const more = r.createEl("button", { cls: "clickable-icon tdt-filter-more", attr: { "aria-label": "More", type: "button" } });
			setIcon(more, "more-horizontal");
			this.registerDomEvent(more, "click", (e) => {
				e.stopPropagation();
				const menu = new Menu();
				menu.addItem((i) => i.setTitle(t("filter.edit")).setIcon("pencil").onClick(() => new FilterDialog(this.plugin, cf).open()));
				menu.addItem((i) =>
					i
						.setTitle(inSidebar(this.plugin.settings, cf.id) ? t("pin.remove") : t("pin.add"))
						.setIcon(inSidebar(this.plugin.settings, cf.id) ? "pin-off" : "pin")
						.onClick(() => void this.toggleCustomSidebar(cf)),
				);
				this.addMoveItems(menu, "filter", all.map((x) => x.id), cf.id);
				menu.addItem((i) =>
					i
						.setTitle(t("filter.duplicate"))
						.setIcon("copy")
						.onClick(async () => {
							const editor = this.plugin.editor;
							const copy = await editor.run(() => editor.duplicateFilter(cf, `${cf.name} ${t("filter.copy")}`));
							if (copy) await this.plugin.setFilterInSidebar(copy.id, inSidebar(this.plugin.settings, cf.id));
							this.render();
						}),
				);
				menu.addSeparator();
				menu.addItem((i) =>
					i
						.setTitle(t("filter.delete"))
						.setIcon("trash-2")
						.onClick(async () => {
							if (!window.confirm(t("filter.delete.confirm"))) return;
							await this.plugin.deleteFilter(cf);
							this.render();
						}),
				);
				menu.showAtMouseEvent(e);
			});
			this.registerDomEvent(r, "click", () => this.go(nav));
			this.registerDomEvent(r, "keydown", (e) => {
				if (e.key === "Enter") this.go(nav);
			});
		}

		const f = builtin.length ? section(t("filters.builtin")) : undefined;
		for (const id of builtin) {
			const meta = this.builtinMeta(id);
			row(f!, meta.icon, this.titleFor({ type: "filter", id }), this.builtinCount(id), { type: "filter", id }, meta.cls, {
				on: this.plugin.settings.pinnedFilters.includes(id),
				toggle: () => void this.togglePin("pinnedFilters", id),
			});
		}
		const l = q && !labels.length ? undefined : section(t("nav.labels"));
		for (const name of labels) {
			row(l!, "tag", name, counts.get(name) ?? 0, { type: "label", name }, "", {
				on: this.plugin.settings.pinnedLabels.includes(name),
				toggle: () => void this.togglePin("pinnedLabels", name),
			}, (e) => {
				const menu = new Menu();
				menu.addItem((i) => i.setTitle(t("label.rename")).setIcon("pencil").onClick(() => void this.renameLabel(name)));
				colorMenuItem(menu, t("label.color"), (x, y) => this.pickLabelColor(document.body, name, { x, y }));
				menu.showAtMouseEvent(e);
			}, labelColor(this.plugin.settings.labelColors, name));
		}
	}
}
