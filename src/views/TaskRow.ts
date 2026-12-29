import { App, Component, Menu, Notice, Platform, setIcon } from "obsidian";
import { formatDateLabel, addDays, diffDays, nextWeekday } from "../dates";
import { applyColor } from "../colors";
import { labelColor } from "../codec";
import { listedSubtasks, markCompletedWithAncestors, markRecentlyDone, unmarkRecentlyDone } from "../filters";
import { locale, t } from "../i18n";
import { memberKey } from "../members";
import { appendHighlighted, renderInline } from "../inline";
import { matchRanges, matchWindow, searchWords } from "../query";
import { plainTitle } from "../parentmatch";
import { remindersText } from "../reminders";
import { datePatch, taskDate, taskDeadline } from "../taskdates";
import { avatarCircle, renderAvatar } from "./Avatar";
import { enableTouchDrag, touchDragJustEnded } from "./touchdrag";
import { showsAsInProgress, type NavTarget, type Section, type Task, type ViewState } from "../model";
import { Selection } from "./selection";
import { effectiveTarget, periodOf } from "../habitlog";
import { openHabit } from "./openHabit";
import { parseRecurrence } from "../recurrence";
import { TaskEditor, type SectionRef } from "../editor";
import { anchorOrder, structuralDrag, tasksForDrag } from "./dragset";
import { confirmTaskDelete } from "./DeleteTask";
import { openTaskSource } from "./openSource";
import { relocateTask } from "./relocate";
import type ObdoistPlugin from "../main";

/** Menu title with the member's avatar next to the name. */
function personTitle(plugin: ObdoistPlugin, name: string): DocumentFragment {
	const frag = createFragment();
	const wrap = frag.createSpan({ cls: "tdt-menu-person" });
	avatarCircle(wrap, plugin, name, { small: true });
	wrap.createSpan({ text: name });
	return frag;
}

/**
 * Category label plus the value already set on the task, dimmed at the right.
 * The space sits in the text: on a phone Obsidian copies `textContent` into the
 * submenu header, and the flex gap between the two spans does not survive that
 * ("ProjectInbox").
 */
function withCurrent(label: string, current: string): DocumentFragment {
	const frag = createFragment();
	frag.createSpan({ text: `${label} ` });
	frag.createSpan({ cls: "tdt-menu-current", text: current });
	return frag;
}

/**
 * One flyout under a menu row. `setSubmenu` exists at runtime (Obsidian 1.7+)
 * but is missing from the typings. The flyout stays a DOM menu: native menus
 * cannot draw avatars or coloured flags.
 */
export function submenu(menu: Menu, title: string | DocumentFragment, icon: string, fill: (sub: Menu) => void, checked = false): void {
	menu.addItem((item) => {
		item.setTitle(title).setIcon(icon);
		if (checked) item.setChecked(true);
		const sub = (item as unknown as { setSubmenu(): Menu }).setSubmenu();
		sub.setUseNativeMenu(false);
		fill(sub);
	});
}

/**
 * Obsidian's `openSubmenu` will not replace a flyout when this menu is itself
 * a flyout. The guard looks the hovered row up in the parent menu, where it
 * does not live, and then returns — so the previous project's sections stay
 * open. Close that flyout first; the stock method then opens the one under
 * the pointer (and a row with no sections leaves none open).
 */
function repairSiblingSubmenus(menu: Menu): void {
	const m = menu as Menu & {
		currentSubmenu?: unknown;
		openSubmenu: (item: { submenu?: unknown }) => void;
		openSubmenuSoon: ((item: { submenu?: unknown }) => void) & { cancel?: () => void };
		closeSubmenu: () => void;
	};
	if (!m.openSubmenu || !m.closeSubmenu) return;
	const origOpen = m.openSubmenu.bind(m);
	m.openSubmenu = (item) => {
		if (m.currentSubmenu && m.currentSubmenu !== item?.submenu) m.closeSubmenu();
		origOpen(item);
	};
	// Hover opens on a delay, and that timer was bound to the stock method.
	let timer = 0;
	let deadline = 0;
	let pending: { submenu?: unknown } | null = null;
	const soon = (item: { submenu?: unknown }) => {
		pending = item;
		deadline = Date.now() + 250;
		if (timer) return;
		const tick = () => {
			const left = deadline - Date.now();
			if (left > 0) {
				timer = window.setTimeout(tick, left);
				return;
			}
			timer = 0;
			const next = pending;
			pending = null;
			if (next) m.openSubmenu(next);
		};
		timer = window.setTimeout(tick, 250);
	};
	soon.cancel = () => {
		window.clearTimeout(timer);
		timer = 0;
		pending = null;
	};
	m.openSubmenuSoon = soon;
}

/** Headings of a project note, in file order. Empty when the note has none (or does not exist yet). */
function projectSections(plugin: ObdoistPlugin, name: string): Section[] {
	return plugin.index.sectionsOf(plugin.editor.targetPath(name));
}

type Place = { project?: string; section?: string; sectionLine?: number } | null;
type MoveFn = (project?: string, section?: SectionRef | null) => void;

/** Which heading of `name` the task is under, when it lives in that project. */
function sectionMark(task: Place, sections: Section[], name: string): { here: boolean; current?: Section } {
	const here = !!task && task.project === name;
	if (!here || !task) return { here: false };
	const named = task.section ? sections.filter((s) => s.name === task.section) : [];
	const current = sections.find((s) => s.line === task.sectionLine) ?? (named.length === 1 ? named[0] : undefined);
	return { here, current };
}

function menuEl(x: object): HTMLElement | undefined {
	return (x as { dom?: HTMLElement }).dom;
}

/** Chevron, same cue Obsidian draws for a row that opens another page. */
function cueSubmenu(dom: HTMLElement | undefined): void {
	if (!dom || dom.hasClass("has-submenu")) return;
	dom.addClass("has-submenu");
	setIcon(dom.createDiv({ cls: "menu-item-icon mod-submenu" }), "chevron-right");
}

/** "No section", then each heading. `depth` indents headings nested under another. */
function fillSectionItems(menu: Menu, name: string, sections: Section[], task: Place, move: MoveFn): void {
	const { here, current } = sectionMark(task, sections, name);
	menu.addItem((i) =>
		i
			.setTitle(t("section.none"))
			.setIcon("minus")
			.setChecked(here && !task?.section)
			.onClick(() => move(name, null)),
	);
	for (const s of sections) {
		menu.addItem((i) => {
			i.setTitle(s.name)
				.setIcon("heading")
				.setChecked(current?.line === s.line)
				.onClick(() => move(name, { name: s.name, line: s.line }));
			const depth = s.level - 2;
			if (depth > 0) menuEl(i)?.addClass(`tdt-menu-depth-${Math.min(depth, 4)}`);
		});
	}
}

/**
 * The project list on a phone is the inner page of the task sheet, not its own
 * sheet. A further flyout never appears (only the root sheet is on screen), so
 * the row replaces that page with the project's sections. The heading brings
 * the project list back.
 */
function showSectionsInPlace(scroll: HTMLElement, name: string, sections: Section[], task: Place, move: MoveFn): void {
	const saved: ChildNode[] = [];
	const top = scroll.scrollTop;
	while (scroll.firstChild) saved.push(scroll.removeChild(scroll.firstChild));
	const restore = () => {
		while (scroll.firstChild) scroll.removeChild(scroll.firstChild);
		for (const n of saved) scroll.appendChild(n);
		scroll.scrollTop = top;
	};
	const { here, current } = sectionMark(task, sections, name);
	const group = scroll.createDiv({ cls: "menu-group" });
	const add = (icon: string, title: string, onClick: () => void, o?: { label?: boolean; checked?: boolean; depth?: number }) => {
		const cls = ["menu-item", "tappable"];
		if (o?.label) cls.push("is-label");
		if (o?.checked) cls.push("mod-checked");
		if (o?.depth) cls.push(`tdt-menu-depth-${Math.min(o.depth, 4)}`);
		const row = group.createDiv({ cls: cls.join(" ") });
		setIcon(row.createDiv({ cls: "menu-item-icon" }), icon);
		row.createDiv({ cls: "menu-item-title", text: title });
		if (o?.checked) setIcon(row.createDiv({ cls: "menu-item-icon mod-checked" }), "check");
		row.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			onClick();
		});
	};
	add("chevron-left", name, restore, { label: true });
	add("minus", t("section.none"), () => move(name, null), { checked: here && !task?.section });
	for (const s of sections) {
		const depth = s.level - 2;
		add("heading", s.name, () => move(name, { name: s.name, line: s.line }), {
			checked: current?.line === s.line,
			depth: depth > 0 ? depth : undefined,
		});
	}
	scroll.scrollTop = 0;
}

/** Sections as their own sheet, when the project row is not inside an open one. */
function openSectionSheet(name: string, sections: Section[], task: Place, move: MoveFn): void {
	const sheet = new Menu().setUseNativeMenu(false);
	sheet.addItem((i) => i.setTitle(name).setIcon("folder").setIsLabel(true).setDisabled(true));
	fillSectionItems(sheet, name, sections, task, move);
	sheet.showAtPosition({ x: 0, y: 0 });
}

/**
 * Inbox, then each project. A project with sections opens another flyout:
 * the zone above the first heading, then each heading (nested ones indented).
 * `nested` is set when this menu is itself a submenu (the task menu's Project
 * row). On a phone that page cannot open a further flyout.
 */
export function fillProjectMenu(menu: Menu, plugin: ObdoistPlugin, task: Place, move: MoveFn, opts?: { nested?: boolean }): void {
	repairSiblingSubmenus(menu);
	menu.addItem((i) =>
		i
			.setTitle(t("nav.inbox"))
			.setIcon("inbox")
			.setChecked(!!task && !task.project)
			.onClick(() => move(undefined)),
	);
	for (const name of plugin.index.projectNames()) {
		const sections = projectSections(plugin, name);
		const { here } = sectionMark(task, sections, name);
		if (!sections.length) {
			menu.addItem((i) =>
				i
					.setTitle(name)
					.setIcon("folder")
					.setChecked(here)
					.onClick(() => move(name)),
			);
			continue;
		}
		if (Platform.isPhone && opts?.nested) {
			menu.addItem((i) => {
				i.setTitle(name)
					.setIcon("folder")
					.setChecked(here)
					.onClick((evt) => {
						evt.preventDefault();
						evt.stopPropagation();
						const row = menuEl(i);
						const scroll = row?.closest<HTMLElement>(".menu-scroll");
						// After this click Obsidian closes the row's own menu. On a phone
						// that menu is not the sheet, so wait until the click has finished
						// and then rewrite the page that is actually on screen. A fresh
						// sheet (the list was already gone) waits out the tap so it is
						// not the thing under the finger.
						window.setTimeout(() => {
							if (scroll?.isConnected) showSectionsInPlace(scroll, name, sections, task, move);
							else window.setTimeout(() => openSectionSheet(name, sections, task, move), 320);
						}, 0);
					});
				cueSubmenu(menuEl(i));
			});
			continue;
		}
		submenu(menu, name, "folder", (sub) => fillSectionItems(sub, name, sections, task, move), here);
	}
}

export interface UICtx {
	app: App;
	plugin: ObdoistPlugin;
	owner: Component;
	todayS: string;
	nav: NavTarget;
	view: ViewState;
	visible: Set<Task>;
	/** text filter of the current view; empty shows every visible subtask */
	query: string;
	/** project view only: sections of the note and its path */
	sections?: Section[];
	projectPath?: string;
	openDetail(task: Task): void;
	quickAdd(opts?: { due?: string; time?: string; project?: string; label?: string; goal?: string; section?: SectionRef | null }): void;
	setView(patch: Partial<ViewState>): void;
	/** tasks picked for a bulk edit (one per view) */
	selection: Selection;
	/** the selection changed: the view repaints the boxes and the action bar */
	onSelectionChange(): void;
	/** the bulk-actions menu, for a right click on a task that is part of the selection */
	bulkMenu(at: MouseEvent | { x: number; y: number }): void;
}

/** Ids of the rows on screen, top to bottom (Shift-click selects the range between two of them). */
function visibleIds(from: HTMLElement): string[] {
	const root = from.closest(".tdt-root") ?? from.ownerDocument.body;
	return Array.from(root.querySelectorAll<HTMLElement>(".tdt-row[data-id]")).map((r) => r.dataset.id!);
}

/** Click on a row while selecting, or with Cmd/Ctrl/Shift held: select instead of opening. Returns true if handled. */
function selectClick(ctx: UICtx, task: Task, row: HTMLElement, e: MouseEvent | KeyboardEvent): boolean {
	const sel = ctx.selection;
	if (e.shiftKey) {
		sel.range(Selection.id(task), visibleIds(row));
	} else if (sel.selecting || e.metaKey || e.ctrlKey) {
		sel.toggle(task);
	} else return false;
	ctx.onSelectionChange();
	return true;
}

export function dateClass(date: string, todayS: string): string {
	const d = diffDays(date, todayS);
	if (d < 0) return "is-overdue";
	if (d === 0) return "is-today";
	if (d === 1) return "is-tomorrow";
	if (d < 7) return "is-week";
	return "is-future";
}

export function dateLabel(date: string, todayS: string): string {
	return formatDateLabel(date, todayS, { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") }, locale());
}

export const blockerNames = (task: Task): string =>
	task.blockers
		.filter((b) => !b.done)
		.map((b) => plainTitle(b.title))
		.join(", ");

export async function toggleTask(ctx: UICtx, task: Task): Promise<void> {
	if (!task.done && task.isBlocked) {
		new Notice(`${t("task.completeBlocked")} ${blockerNames(task)}`.trim());
		return;
	}
	// keep it visible (struck through) until the user navigates away
	if (task.done) unmarkRecentlyDone(task);
	else markCompletedWithAncestors(task);
	await ctx.plugin.editor.run(() => ctx.plugin.editor.toggle(task));
}

export function taskMenu(ctx: UICtx, task: Task, ev: MouseEvent | { x: number; y: number }): void {
	// a task that is part of a selection of several: the menu acts on all of them
	if (ctx.selection.size > 1 && ctx.selection.has(task)) {
		ctx.bulkMenu(ev);
		return;
	}
	const ed = ctx.plugin.editor;
	// native macOS menus can't show custom DOM (avatars, coloured flags), so use Obsidian's own
	const menu = new Menu().setUseNativeMenu(false);
	menu.addItem((i) => i.setTitle(t("task.edit")).setIcon("pencil").onClick(() => ctx.openDetail(task)));
	if (!task.done) {
		menu.addItem((i) =>
			i
				.setTitle(task.inProgress ? t("task.stop") : t("task.start"))
				.setIcon(task.inProgress ? "square" : "play")
				.onClick(() => void ed.run(() => ed.setInProgress(task, !task.inProgress))),
		);
		menu.addItem((i) =>
			i
				.setTitle(t("task.cancelTask"))
				.setIcon("ban")
				.onClick(() => {
					markRecentlyDone(task);
					void ed.run(() => ed.setCancelled(task, true));
				}),
		);
	}
	if (task.cancelled) {
		menu.addItem((i) =>
			i
				.setTitle(t("task.restore"))
				.setIcon("rotate-ccw")
				.onClick(() => {
					unmarkRecentlyDone(task);
					void ed.run(() => ed.setCancelled(task, false));
				}),
		);
	}
	if (!task.done && task.recurrence && ctx.plugin.settings.habitsFolder && parseRecurrence(task.recurrence) && !effectiveTarget(task.recurrence, task.target)) {
		menu.addItem((i) => i.setTitle(t("task.skip")).setIcon("skip-forward").onClick(() => void ed.run(() => ed.skipHabit(task))));
	}
	if (task.recurrence && ctx.plugin.settings.habitsFolder && parseRecurrence(task.recurrence)) {
		menu.addItem((i) => i.setTitle(t("task.openHabit")).setIcon("repeat").onClick(() => void openHabit(ctx.plugin, task)));
	}
	menu.addItem((i) =>
		i
			.setTitle(t("task.select"))
			.setIcon("check-square")
			.onClick(() => {
				ctx.selection.active = true;
				if (!ctx.selection.has(task)) ctx.selection.toggle(task);
				ctx.onSelectionChange();
			}),
	);
	menu.addSeparator();
	const setDue = (date: string | null) => void ed.run(() => ed.update(task, datePatch(task, date)));
	const due = taskDate(task);
	const tomorrow = addDays(ctx.todayS, 1);
	const weekend = nextWeekday(ctx.todayS, 6);
	const nextWeek = nextWeekday(ctx.todayS, ctx.plugin.settings.weekStart);
	submenu(menu, withCurrent(t("task.date"), due ? dateLabel(due, ctx.todayS) : t("noDate")), "calendar", (sub) => {
		sub.addItem((i) => i.setTitle(t("today")).setIcon("calendar").setChecked(due === ctx.todayS).onClick(() => setDue(ctx.todayS)));
		sub.addItem((i) => i.setTitle(t("tomorrow")).setIcon("sunrise").setChecked(due === tomorrow).onClick(() => setDue(tomorrow)));
		sub.addItem((i) => i.setTitle(t("thisWeekend")).setIcon("sofa").setChecked(due === weekend).onClick(() => setDue(weekend)));
		sub.addItem((i) => i.setTitle(t("nextWeek")).setIcon("calendar-plus").setChecked(due === nextWeek).onClick(() => setDue(nextWeek)));
		if (due) sub.addItem((i) => i.setTitle(t("noDate")).setIcon("calendar-x").onClick(() => setDue(null)));
	});
	submenu(menu, withCurrent(t("task.priority"), `P${task.priority}`), "flag", (sub) => {
		for (const p of [1, 2, 3, 4] as const) {
			sub.addItem((i) => {
				i.setTitle(t(`p${p}`))
					.setIcon("flag")
					.setChecked(task.priority === p)
					.onClick(() => void ed.run(() => ed.update(task, { priority: p })));
				// colour the flag like the task circles (MenuItem.dom is not in the public typings)
				(i as unknown as { dom?: HTMLElement }).dom?.addClass(`tdt-menu-p${p}`);
			});
		}
	});
	const members = ctx.plugin.index.members;
	if (members.length || task.assignee) {
		const current = task.assignee ? memberKey(task.assignee) : "";
		const who = task.assignee ? (ctx.plugin.index.memberByName(task.assignee)?.name ?? task.assignee) : t("assignee.none");
		submenu(menu, withCurrent(t("layout.assignee"), who), "user", (sub) => {
			for (const m of members) {
				sub.addItem((i) =>
					i
						.setTitle(personTitle(ctx.plugin, m.name))
						.setChecked(m.key === current)
						.onClick(() => void ed.run(() => ed.update(task, { assignee: m.note }))),
				);
			}
			if (task.assignee)
				sub.addItem((i) => i.setTitle(t("assignee.none")).setIcon("user-x").onClick(() => void ed.run(() => ed.update(task, { assignee: null }))));
		});
	}
	const goals = ctx.plugin.index.goals;
	if (goals.length || task.goal) {
		const current = task.goal ? (ctx.plugin.index.goalByName(task.goal)?.note ?? task.goal) : "";
		submenu(menu, withCurrent(t("task.goal"), current || t("goal.none")), "compass", (sub) => {
			const rank: Record<string, number> = { active: 0, paused: 1, completed: 2, abandoned: 3 };
			const list = [...goals].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.note.localeCompare(b.note));
			for (const g of list) {
				sub.addItem((i) =>
					i
						.setTitle(g.note)
						.setIcon("compass")
						.setChecked(g.note === current)
						.onClick(() => void ed.run(() => ed.update(task, { goal: g.note }))),
				);
			}
			if (task.goal && !list.some((g) => g.note === current)) {
				sub.addItem((i) => i.setTitle(current).setIcon("compass").setChecked(true).setDisabled(true));
			}
			if (task.goal) sub.addItem((i) => i.setTitle(t("goal.none")).setIcon("x").onClick(() => void ed.run(() => ed.update(task, { goal: null }))));
		});
	}
	const place = task.project ? (task.section ? `${task.project} · ${task.section}` : task.project) : t("nav.inbox");
	submenu(menu, withCurrent(t("task.project"), place), task.project ? "folder" : "inbox", (sub) => {
		fillProjectMenu(
			sub,
			ctx.plugin,
			task,
			(project, section) => {
				// the row lives in a nested menu; on a phone only the root sheet is on screen
				menu.hide();
				void relocateTask(ctx.plugin, ctx.nav, task, project, section);
			},
			{ nested: true },
		);
	});
	menu.addSeparator();
	menu.addItem((i) =>
		i
			.setTitle(t("task.openSource"))
			.setIcon("file-text")
			.onClick(() => void openTaskSource(ctx.app, task)),
	);
	menu.addItem((i) =>
		i
			.setTitle(t("task.delete"))
			.setIcon("trash-2")
			.onClick(() => {
				void (async () => {
					const plan = ed.deletionNotes([task]);
					const choice = await confirmTaskDelete(ctx.app, { count: 1, notes: plan.notes, shared: plan.shared, habits: ed.deletionHabits([task]) });
					if (choice) void ed.run(() => ed.delete(task, choice.notes, choice.habits));
				})();
			}),
	);
	if (ev instanceof MouseEvent) menu.showAtMouseEvent(ev);
	else menu.showAtPosition(ev);
}

/** Tasks currently being dragged (dataTransfer cannot be read during dragover). */
export interface TaskDrag {
	/** the row the pointer grabbed */
	primary: Task;
	/** every task the drop applies to, in on-screen order */
	tasks: Task[];
}
export let currentDrag: TaskDrag | null = null;

/** The off-screen image the browser snapshots while several tasks are dragged. */
let dragImage: HTMLElement | null = null;

function markDragging(source: HTMLElement, tasks: Task[], on: boolean): void {
	source.toggleClass("is-dragging", on);
	const ids = new Set(tasks.map((t) => Selection.id(t)));
	const root = source.closest(".tdt-root") ?? source.ownerDocument.body;
	root.querySelectorAll<HTMLElement>(".tdt-row[data-id]").forEach((r) => {
		if (ids.has(r.dataset.id!)) r.toggleClass("is-dragging", on);
	});
}

/** A count on the drag image when more than one task is coming along. */
function paintDragCount(e: DragEvent, source: HTMLElement, n: number): void {
	if (n < 2) return;
	const ghost = document.querySelector<HTMLElement>(".tdt-drag-ghost");
	const host = ghost ?? (source.cloneNode(true) as HTMLElement);
	if (!host.querySelector(".tdt-drag-count")) {
		host.createSpan({ cls: "tdt-drag-count", text: String(n) });
	}
	if (ghost || !e.dataTransfer) return;
	const rect = source.getBoundingClientRect();
	host.classList.add("tdt-drag-image");
	host.style.width = `${rect.width}px`;
	document.body.appendChild(host);
	const ox = Number.isFinite(e.offsetX) ? e.offsetX : Math.round(rect.width / 2);
	const oy = Number.isFinite(e.offsetY) ? e.offsetY : 12;
	e.dataTransfer.setDragImage(host, ox, oy);
	dragImage = host;
}

/** Start a task drag. A grabbed task that is part of a multi-selection carries all of them. */
export function beginTaskDrag(ctx: UICtx, task: Task, source: HTMLElement, e: DragEvent): void {
	const tasks = tasksForDrag(task, ctx.selection, ctx.plugin.index.all, visibleIds(source));
	currentDrag = { primary: task, tasks };
	e.dataTransfer?.setData("text/tdt-task", task.key);
	e.dataTransfer?.setData("text/plain", task.title);
	paintDragCount(e, source, tasks.length);
	markDragging(source, tasks, true);
}

export function endTaskDrag(): void {
	currentDrag = null;
	document
		.querySelectorAll(".tdt-row.is-dragging, .tdt-cal-chip.is-dragging, .tdt-tg-adchip.is-dragging, .tdt-tg-ev.is-dragging, .tdt-od-chip.is-dragging")
		.forEach((el) => el.removeClass("is-dragging"));
	dragImage?.remove();
	dragImage = null;
}

/** The tasks a drop should change: the whole drag, or the one task named by the payload. */
export function droppedTasks(ctx: UICtx, key: string | undefined): Task[] {
	if (!key) return [];
	if (currentDrag?.primary.key === key) return currentDrag.tasks;
	const task = ctx.plugin.index.all.find((x) => x.key === key);
	return task ? [task] : [];
}

/** One task keeps its own undo label; several are one bulk step. */
export async function applyToDragged(ed: TaskEditor, tasks: Task[], op: (task: Task) => Promise<void>): Promise<boolean> {
	if (!tasks.length) return false;
	if (tasks.length === 1) {
		const ok = await ed.run(async () => {
			await op(tasks[0]);
			return true;
		});
		return ok === true;
	}
	const res = await ed.bulk(tasks, op);
	if (res.failed || res.blocked) {
		const parts = [t("bulk.done", res.ok)];
		if (res.blocked) parts.push(t("bulk.skippedBlocked", res.blocked));
		if (res.failed) parts.push(t("bulk.failed", res.failed));
		new Notice(parts.join(" · "));
	}
	return res.ok > 0;
}

/** Collapsed parents (session only), keyed so it survives re-indexing. */
const collapsed = new Set<string>();
const ckey = (x: Task) => `${x.path}\u0000${x.titleRaw}`;

export interface RowOpts {
	depth?: number;
	/** the row is followed by its subtasks, so the sub-task chip can fold them */
	collapsible?: boolean;
	card?: boolean;
	showProject?: boolean;
	draggable?: boolean;
	/** the task is shown only because its parent is unfolded; it does not match the view */
	dimmed?: boolean;
	/** why the task is listed here (the Overview), before its other details */
	why?: { text: string; tone: string };
}

/** Highlight `query` in `shown`. If the hit lives only in `matchedAs`, highlight the whole label. */
function queryText(parent: HTMLElement, shown: string, query: string, matchedAs?: string): void {
	const span = parent.createSpan();
	if (query.trim() && !matchRanges(shown, query).length && matchedAs && matchRanges(matchedAs, query).length) {
		span.addClass("tdt-hit");
		span.setText(shown);
		return;
	}
	appendHighlighted(span, shown, query);
}

export function renderRow(parent: HTMLElement, task: Task, ctx: UICtx, opts: RowOpts = {}): HTMLElement {
	const row = parent.createDiv({ cls: `tdt-row p${task.priority}` });
	if (opts.card) row.addClass("is-card");
	if (task.done) row.addClass("is-done");
	if (task.cancelled) row.addClass("is-cancelled");
	if (task.isBlocked) row.addClass("is-blocked");
	if (opts.dimmed) row.addClass("is-dimmed");
	if (showsAsInProgress(task)) row.addClass("is-in-progress");
	row.dataset.key = task.key;
	row.dataset.id = Selection.id(task);
	if (ctx.selection.has(task)) row.addClass("is-selected");
	if (opts.depth) row.style.setProperty("--tdt-depth", String(opts.depth));

	const locked = task.isBlocked && !task.done;
	const check = row.createEl("button", {
		cls: "tdt-check",
		attr: {
			"aria-label": locked ? `${t("task.blocked")}: ${blockerNames(task)}` : task.cancelled ? t("task.restore") : task.done ? "Reopen" : "Complete",
			"aria-disabled": locked ? "true" : "false",
			type: "button",
		},
	});
	check.createSpan({ cls: "tdt-check-mark" });
	setIcon(check.firstElementChild as HTMLElement, task.cancelled ? "minus" : "check");
	ctx.owner.registerDomEvent(check, "click", (e) => {
		e.stopPropagation();
		// while selecting, the circle is a selection box
		if (selectClick(ctx, task, row, e)) return;
		void toggleTask(ctx, task);
	});

	const body = row.createDiv({ cls: "tdt-body" });
	const title = body.createDiv({ cls: "tdt-title" });
	const titleText = task.title || task.titleRaw || "—";
	renderInline(title, titleText, ctx.app, task.path, ctx.owner, ctx.query);
	const q = ctx.query.trim();
	if (q) {
		// words the title lacks may be why the task is here: show where the description has them
		const missing = searchWords(q).filter((w) => !matchRanges(titleText, w).length);
		const line = task.description.find((d) => missing.some((w) => matchRanges(d, w).length));
		if (line) renderInline(body.createDiv({ cls: "tdt-match-note" }), matchWindow(line, q), ctx.app, task.path, ctx.owner, q);
	}

	const meta = body.createDiv({ cls: "tdt-meta" });
	if (opts.why) meta.createSpan({ cls: `tdt-chip tdt-why is-${opts.why.tone}`, text: opts.why.text });
	// a sub-task shown on its own (search, Today, filters…) says whose it is
	if (task.parent && !opts.depth) {
		const parent = task.parent;
		const chip = meta.createEl("button", { cls: "tdt-chip tdt-parentchip", attr: { type: "button", "aria-label": `${t("task.subtaskOf")}: ${plainTitle(parent.title)}` } });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "corner-up-left");
		chip.createSpan({ cls: "tdt-parentchip-text", text: plainTitle(parent.title) });
		ctx.owner.registerDomEvent(chip, "click", (e) => {
			e.stopPropagation();
			ctx.openDetail(parent);
		});
	}
	const date = taskDate(task);
	if (date) {
		const chip = meta.createSpan({ cls: `tdt-chip tdt-date ${task.done ? "" : dateClass(date, ctx.todayS)}` });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "calendar");
		chip.createSpan({ text: dateLabel(date, ctx.todayS) + (task.time ? ` ${task.time}` : "") });
	} else if (task.time) {
		const chip = meta.createSpan({ cls: "tdt-chip" });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "clock");
		chip.createSpan({ text: task.time });
	}
	if (task.reminders?.length) {
		const text = remindersText(task.reminders);
		const chip = meta.createSpan({ cls: "tdt-chip", attr: { "aria-label": `${t("task.reminders")}: ${text}` } });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "bell");
		chip.createSpan({ text });
	}
	const deadline = taskDeadline(task);
	if (deadline) {
		const late = !task.done && deadline < ctx.todayS;
		const chip = meta.createSpan({ cls: `tdt-chip tdt-deadline${late ? " is-overdue" : ""}`, attr: { "aria-label": `${t("task.deadline")}: ${deadline}` } });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "target");
		chip.createSpan({ text: dateLabel(deadline, ctx.todayS) });
	}
	if (task.recurrence) {
		const goal = effectiveTarget(task.recurrence, task.target);
		if (goal && !task.done) {
			// flexible habit: how many times it is done in the current week or month
			const unit = parseRecurrence(task.recurrence)!.unit as "week" | "month";
			const per = periodOf(unit, ctx.todayS, ctx.plugin.settings.weekStart);
			const log = task.habitId ? ctx.plugin.index.habits.get(task.habitId) : undefined;
			let count = 0;
			for (const [d, s] of log?.entries ?? []) if (s === "done" && d >= per.start && d <= per.end) count++;
			const label = t("habit.progress", count, goal, t(`habit.period.${unit}`));
			const chip = meta.createSpan({ cls: `tdt-chip tdt-habit${count >= goal ? " is-met" : ""}`, attr: { "aria-label": label } });
			setIcon(chip.createSpan({ cls: "tdt-ico" }), "target");
			chip.createSpan({ text: `${count}/${goal}` });
		} else {
			const chip = meta.createSpan({ cls: "tdt-chip tdt-ico-only", attr: { "aria-label": task.recurrence } });
			setIcon(chip, "repeat");
		}
	}
	if (task.isBlocked) {
		const names = task.blockers.filter((b) => !b.done).map((b) => b.title).join(", ");
		const chip = meta.createSpan({ cls: "tdt-chip tdt-blocked", attr: { "aria-label": `${t("task.blocked")}: ${names}` } });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "lock");
	}
	const holding = task.done ? [] : task.blocks.filter((b) => !b.done && !b.cancelled);
	if (holding.length) {
		const chip = meta.createSpan({ cls: "tdt-chip tdt-blocking", attr: { "aria-label": `${t("task.blocks")}: ${holding.map((b) => b.title).join(", ")}` } });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "octagon-alert");
		if (holding.length > 1) chip.createSpan({ text: String(holding.length) });
	}
	if (task.description.length) {
		setIcon(meta.createSpan({ cls: "tdt-chip tdt-ico-only", attr: { "aria-label": task.description.join(" ") } }), "align-left");
	}
	if (task.subtasks.length) {
		const done = task.subtasks.filter((s) => s.done).length;
		const label = `${done}/${task.subtasks.length}`;
		if (opts.collapsible) {
			const chip = meta.createEl("button", { cls: "tdt-chip tdt-subchip", attr: { type: "button", "aria-label": t("task.subtasks"), "aria-expanded": String(!collapsed.has(ckey(task))) } });
			setIcon(chip.createSpan({ cls: "tdt-ico" }), "git-fork");
			chip.createSpan({ text: label });
			const chev = chip.createSpan({ cls: "tdt-ico tdt-subchip-chev" });
			setIcon(chev, collapsed.has(ckey(task)) ? "chevron-right" : "chevron-down");
			ctx.owner.registerDomEvent(chip, "click", (e) => {
				e.stopPropagation();
				const k = ckey(task);
				if (collapsed.has(k)) collapsed.delete(k);
				else collapsed.add(k);
				const isCollapsed = collapsed.has(k);
				chip.setAttr("aria-expanded", String(!isCollapsed));
				setIcon(chev, isCollapsed ? "chevron-right" : "chevron-down");
				const kids = row.parentElement?.querySelector<HTMLElement>(":scope > .tdt-children");
				if (!kids) return;
				kids.toggleClass("is-collapsed", isCollapsed);
				row.parentElement?.toggleClass("is-open", !isCollapsed);
			});
		} else {
			const chip = meta.createSpan({ cls: "tdt-chip" });
			setIcon(chip.createSpan({ cls: "tdt-ico" }), "git-fork");
			chip.createSpan({ text: label });
		}
	}
	if (task.comments.length) {
		const chip = meta.createSpan({ cls: "tdt-chip" });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "message-square");
		chip.createSpan({ text: String(task.comments.length) });
	}
	const showProject = opts.showProject ?? true;
	if (showProject && ctx.nav.type !== "project") {
		const chip = meta.createSpan({ cls: "tdt-chip tdt-project" });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), task.project ? "folder" : "inbox");
		appendHighlighted(chip.createSpan(), task.project ?? t("nav.inbox"), ctx.query);
	}
	if (task.goal && ctx.nav.type !== "goal" && ctx.view.groupBy !== "goal") {
		const name = ctx.plugin.index.goalByName(task.goal)?.note ?? task.goal;
		const chip = meta.createSpan({ cls: "tdt-chip tdt-goal", attr: { "aria-label": `${t("task.goal")}: ${name}` } });
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "compass");
		queryText(chip, name, ctx.query, task.goal);
	}
	for (const l of task.labels) {
		const chip = meta.createSpan({ cls: "tdt-chip tdt-label" });
		applyColor(chip, labelColor(ctx.plugin.settings.labelColors, l));
		setIcon(chip.createSpan({ cls: "tdt-ico" }), "tag");
		appendHighlighted(chip.createSpan(), l, ctx.query);
	}
	if (!meta.childElementCount) meta.remove();
	if (body.childElementCount === 1) row.addClass("is-plain"); // only a title

	if (task.assignee) renderAvatar(row, ctx, task.assignee).addClass("tdt-row-avatar");

	const more = row.createEl("button", { cls: "tdt-more clickable-icon", attr: { "aria-label": "More", type: "button" } });
	setIcon(more, "more-horizontal");
	ctx.owner.registerDomEvent(more, "click", (e) => {
		e.stopPropagation();
		taskMenu(ctx, task, e);
	});

	ctx.owner.registerDomEvent(row, "click", (e) => {
		if (touchDragJustEnded()) return; // the tap that ends a drag is not a click
		if (selectClick(ctx, task, row, e)) return;
		ctx.openDetail(task);
	});
	let touch: { lastWasTouch(): boolean } | undefined;
	ctx.owner.registerDomEvent(row, "contextmenu", (e) => {
		e.preventDefault();
		// on a draggable row a long press picks it up; the "⋯" button opens the menu
		if (opts.draggable && touch?.lastWasTouch()) return;
		taskMenu(ctx, task, e);
	});
	ctx.owner.registerDomEvent(row, "keydown", (e) => {
		if (e.target !== row) return;
		if (e.key === "Enter") {
			if (!selectClick(ctx, task, row, e)) ctx.openDetail(task);
		} else if (e.key === " ") {
			e.preventDefault();
			if (ctx.selection.selecting) selectClick(ctx, task, row, e);
			else void toggleTask(ctx, task);
		}
	});
	row.tabIndex = 0;
	// Shift-click selects a range: do not also select the text between the rows
	ctx.owner.registerDomEvent(row, "mousedown", (e) => {
		if (e.shiftKey) e.preventDefault();
	});

	if (opts.draggable) {
		row.draggable = true;
		row.addClass("is-draggable");
		touch = enableTouchDrag({ row, listen: (type, cb, options) => ctx.owner.registerDomEvent(row, type, cb, options) });
		ctx.owner.registerDomEvent(row, "dragstart", (e) => {
			e.stopPropagation();
			beginTaskDrag(ctx, task, row, e);
		});
		const clearMarks = () => {
			for (const c of ["is-nest-target", "is-drop-before", "is-drop-after"]) row.removeClass(c);
		};
		ctx.owner.registerDomEvent(row, "dragend", () => {
			endTaskDrag();
			document.querySelectorAll(".is-nest-target, .is-drop-before, .is-drop-after").forEach((el) => el.removeClasses(["is-nest-target", "is-drop-before", "is-drop-after"]));
		});

		/**
		 * Where a dragged task would land on this row: the top/bottom quarter places it
		 * before/after (same note as at least one of them), the middle nests it as a sub-task.
		 * A row that is itself being dragged is not a target.
		 */
		const dropZone = (e: DragEvent): "before" | "after" | "nest" | null => {
			const dragged = currentDrag;
			if (!dragged || !e.dataTransfer?.types.includes("text/tdt-task")) return null;
			if (dragged.tasks.some((t) => t === task)) return null;
			const canNest = dragged.tasks.some((t) => TaskEditor.canNest(t, task));
			const canReorder = !opts.card && dragged.tasks.some((t) => TaskEditor.canReorder(t, task));
			const r = row.getBoundingClientRect();
			const y = r.height ? (e.clientY - r.top) / r.height : 0.5;
			if (canReorder && y < 0.28) return "before";
			if (canReorder && y > 0.72) return "after";
			if (canNest) return "nest";
			if (canReorder) return y < 0.5 ? "before" : "after"; // e.g. its own parent: nesting makes no sense, ordering does
			return null;
		};
		let zone: "before" | "after" | "nest" | null = null;
		ctx.owner.registerDomEvent(row, "dragover", (e) => {
			if (currentDrag?.tasks.some((t) => t === task)) {
				// a list row must not fall through into its section; a card should, so the column still receives the drop
				if (!opts.card) {
					e.preventDefault();
					e.stopPropagation();
					clearMarks();
				}
				return;
			}
			zone = dropZone(e);
			if (!zone) return;
			e.preventDefault();
			e.stopPropagation();
			clearMarks();
			row.addClass(zone === "nest" ? "is-nest-target" : zone === "before" ? "is-drop-before" : "is-drop-after");
		});
		ctx.owner.registerDomEvent(row, "dragleave", (e) => {
			if (!row.contains(e.relatedTarget as Node)) clearMarks();
		});
		ctx.owner.registerDomEvent(row, "drop", (e) => {
			clearMarks();
			const dragged = currentDrag;
			if (dragged?.tasks.some((t) => t === task)) {
				if (!opts.card) {
					e.preventDefault();
					e.stopPropagation();
				}
				return;
			}
			const z = dropZone(e) ?? zone;
			if (!dragged || !z) return;
			e.preventDefault();
			e.stopPropagation();
			currentDrag = null;
			const ed = ctx.plugin.editor;
			const manual = () => {
				if (ctx.view.sortBy !== "manual") {
					ctx.setView({ sortBy: "manual" });
					new Notice(t("task.manualSort"));
				}
			};
			if (z === "nest") {
				const nestable = structuralDrag(dragged.tasks).filter((t) => TaskEditor.canNest(t, task));
				void applyToDragged(ed, nestable, (t) => ed.nestTask(t, task));
				return;
			}
			const placeable = anchorOrder(
				structuralDrag(dragged.tasks).filter((t) => TaskEditor.canPlace(t, task)),
				z,
			);
			void applyToDragged(ed, placeable, (t) => ed.placeTask(t, task, z)).then((ok) => {
				if (ok) manual();
			});
		});
	}
	return row;
}

/** Render a task followed by its subtasks, indented. Ones outside the view stay, dimmed. */
export function renderTaskTree(parent: HTMLElement, task: Task, ctx: UICtx, depth = 0, opts: RowOpts = {}): void {
	// the wrapper carries what the lines between a task and its sub-tasks are drawn from
	const wrap = parent.createDiv({ cls: depth ? "tdt-item" : "tdt-item is-root" });
	if (depth) wrap.style.setProperty("--tdt-depth", String(depth));
	const row = renderRow(wrap, task, ctx, { ...opts, depth, collapsible: true });
	if (row.hasClass("is-plain")) wrap.addClass("is-plain");
	const subs = listedSubtasks(task, ctx.visible, ctx.view, ctx.query);
	if (subs.length) {
		const kids = wrap.createDiv({ cls: "tdt-children" });
		if (collapsed.has(ckey(task))) kids.addClass("is-collapsed");
		else wrap.addClass("is-open");
		for (const s of subs) renderTaskTree(kids, s.task, ctx, depth + 1, { ...opts, dimmed: s.dimmed });
	}
}
