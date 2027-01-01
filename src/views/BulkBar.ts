import { Component, Menu, Notice, setIcon } from "obsidian";
import { addDays, nextWeekday, today } from "../dates";
import { cancelTargets, completionPlan, labelState, labelsAfter, progressTargets, toggleTargets, withoutDescendants } from "../bulk";
import { markCompletedWithAncestors, markRecentlyDone, unmarkRecentlyDone } from "../filters";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import type { NavTarget, Priority, Task } from "../model";
import type { SectionRef } from "../editor";
import { datePatch } from "../taskdates";
import { avatarCircle } from "./Avatar";
import { openPopover } from "./Popover";
import type { Selection } from "./selection";
import { parseLabels } from "./TaskProps";
import { armPlaceLink, clearPlaceLink } from "./relocate";
import { fillProjectMenu, submenu } from "./TaskRow";
import { confirmTaskDelete } from "./DeleteTask";

export interface BulkHost {
	plugin: ObdoistPlugin;
	owner: Component;
	/** the screen the selection is on, so a move can offer to open the destination */
	nav: NavTarget;
	selection: Selection;
	/** ids of the rows on screen, top to bottom */
	visibleIds(): string[];
	/** the selection changed: repaint the boxes and the bar */
	changed(): void;
}

const selected = (h: BulkHost): Task[] => h.selection.resolve(h.plugin.index.all);

/** One summary notice for the whole batch instead of one per task. */
function report(res: { ok: number; failed: number; blocked: number }, extraBlocked = 0): void {
	const blocked = res.blocked + extraBlocked;
	if (!blocked && !res.failed) return; // the undo toast already says what was done
	const parts = [t("bulk.done", res.ok)];
	if (blocked) parts.push(t("bulk.skippedBlocked", blocked));
	if (res.failed) parts.push(t("bulk.failed", res.failed));
	new Notice(parts.join(" · "));
}

/** Run `op` on every task of the selection, then report. */
async function apply(h: BulkHost, op: (task: Task) => Promise<void>, tasks = selected(h)): Promise<void> {
	if (!tasks.length) return;
	report(await h.plugin.editor.bulk(tasks, op));
}

async function toggleDone(h: BulkHost): Promise<void> {
	const { mode, run, blocked } = completionPlan(selected(h));
	const ed = h.plugin.editor;
	// keep completed tasks visible (struck through) until the user navigates away, like a single check
	if (mode === "reopen") for (const x of run) unmarkRecentlyDone(x);
	else markCompletedWithAncestors(run);
	report(await ed.bulk(run, (x) => ed.toggle(x)), blocked.length);
}

async function toggleProgress(h: BulkHost): Promise<void> {
	const { mode, run } = progressTargets(selected(h));
	const ed = h.plugin.editor;
	report(await ed.bulk(run, (x) => ed.setInProgress(x, mode === "start")));
}

async function toggleCancelled(h: BulkHost): Promise<void> {
	const { mode, run } = cancelTargets(selected(h));
	const ed = h.plugin.editor;
	// keep a just-cancelled task visible (struck through) until the user navigates away
	for (const x of run) (mode === "restore" ? unmarkRecentlyDone : markRecentlyDone)(x);
	report(await ed.bulk(run, (x) => ed.setCancelled(x, mode === "cancel")));
}

async function remove(h: BulkHost): Promise<void> {
	const tasks = withoutDescendants(selected(h));
	if (!tasks.length) return;
	const ed = h.plugin.editor;
	const plan = ed.deletionNotes(tasks);
	const choice = await confirmTaskDelete(h.plugin.app, { count: tasks.length, notes: plan.notes, shared: plan.shared, habits: ed.deletionHabits(tasks) });
	if (!choice) return;
	report(await ed.deleteMany(tasks, choice.notes, choice.habits));
}

// -------------------------------------------------------------------- pickers

type Fill = (menu: Menu) => void;

function dateItems(h: BulkHost): Fill {
	return (m) => {
		const todayS = today();
		const set = (date: string | null) => void apply(h, (x) => h.plugin.editor.update(x, datePatch(x, date)));
		const tomorrow = addDays(todayS, 1);
		const weekend = nextWeekday(todayS, 6);
		const nextWeek = nextWeekday(todayS, h.plugin.settings.weekStart);
		m.addItem((i) => i.setTitle(t("today")).setIcon("calendar").onClick(() => set(todayS)));
		m.addItem((i) => i.setTitle(t("tomorrow")).setIcon("sunrise").onClick(() => set(tomorrow)));
		m.addItem((i) => i.setTitle(t("thisWeekend")).setIcon("sofa").onClick(() => set(weekend)));
		m.addItem((i) => i.setTitle(t("nextWeek")).setIcon("calendar-plus").onClick(() => set(nextWeek)));
		m.addItem((i) => i.setTitle(t("noDate")).setIcon("calendar-x").onClick(() => set(null)));
	};
}

function priorityItems(h: BulkHost): Fill {
	return (m) => {
		for (const p of [1, 2, 3, 4] as Priority[]) {
			m.addItem((i) => {
				i.setTitle(t(`p${p}`))
					.setIcon("flag")
					.onClick(() => void apply(h, (x) => h.plugin.editor.update(x, { priority: p })));
				(i as unknown as { dom?: HTMLElement }).dom?.addClass(`tdt-menu-p${p}`);
			});
		}
	};
}

function assigneeItems(h: BulkHost): Fill {
	return (m) => {
		for (const mem of h.plugin.index.members) {
			m.addItem((i) => {
				const frag = createFragment();
				const wrap = frag.createSpan({ cls: "tdt-menu-person" });
				avatarCircle(wrap, h.plugin, mem.name, { small: true });
				wrap.createSpan({ text: mem.name });
				i.setTitle(frag).onClick(() => void apply(h, (x) => h.plugin.editor.update(x, { assignee: mem.note })));
			});
		}
		m.addItem((i) => i.setTitle(t("assignee.none")).setIcon("user-x").onClick(() => void apply(h, (x) => h.plugin.editor.update(x, { assignee: null }))));
	};
}

function goalItems(h: BulkHost): Fill {
	return (m) => {
		const rank: Record<string, number> = { active: 0, paused: 1, completed: 2, abandoned: 3 };
		const goals = [...h.plugin.index.goals].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.note.localeCompare(b.note));
		for (const g of goals) {
			m.addItem((i) => i.setTitle(g.note).setIcon("compass").onClick(() => void apply(h, (x) => h.plugin.editor.update(x, { goal: g.note }))));
		}
		m.addItem((i) => i.setTitle(t("goal.none")).setIcon("x").onClick(() => void apply(h, (x) => h.plugin.editor.update(x, { goal: null }))));
	};
}

function projectItems(h: BulkHost, close: () => void): Fill {
	return (m) => {
		const ed = h.plugin.editor;
		// a sub-task travels with its parent: only move the outermost selected tasks
		const move = (project?: string, section?: SectionRef | null) => {
			close();
			armPlaceLink(h.plugin, h.nav, project);
			void (async () => {
				try {
					await apply(h, (x) => ed.moveTask(x, project, section), withoutDescendants(selected(h)));
				} finally {
					clearPlaceLink();
				}
			})();
		};
		fillProjectMenu(m, h.plugin, null, move);
	};
}

/** Labels: a box per label that is on all (checked), some (dash) or none of the tasks. */
function openLabelsPopover(h: BulkHost, anchor: HTMLElement): void {
	const tasks = selected(h);
	if (!tasks.length) return;
	const st = labelState(tasks);
	type State = "all" | "some" | "none";
	const initial = new Map<string, State>();
	const names = new Set<string>([...h.plugin.index.labelCounts().keys(), ...st.all, ...st.some]);
	for (const l of names) initial.set(l, st.all.includes(l) ? "all" : st.some.includes(l) ? "some" : "none");
	const now = new Map(initial);

	openPopover(
		anchor,
		(ctx) => {
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list tdt-bulk-labels-list" });
			const draw = () => {
				list.empty();
				for (const l of [...now.keys()].sort((a, b) => a.localeCompare(b))) {
					const s = now.get(l)!;
					const b = list.createEl("button", { cls: "tdt-pop-item", type: "button" });
					setIcon(b.createSpan({ cls: "tdt-pop-item-ico" }), s === "all" ? "check-square" : s === "some" ? "minus-square" : "square");
					b.createSpan({ cls: "tdt-pop-item-label", text: l });
					b.addEventListener("click", () => {
						now.set(l, s === "all" ? "none" : "all"); // a mixed label first goes to "all"
						draw();
						ctx.place();
					});
				}
			};
			draw();
			const field = ctx.pop.createDiv({ cls: "tdt-pop-field" });
			const input = field.createEl("input", { type: "text", attr: { placeholder: t("bulk.labels.new"), spellcheck: "false", autocomplete: "off" } });
			const addNew = () => {
				for (const l of parseLabels(input.value)) now.set(l, "all");
				input.value = "";
				draw();
				ctx.place();
			};
			input.addEventListener("keydown", (e) => {
				if (e.key === "Enter") {
					e.preventDefault();
					addNew();
				}
			});
			const ok = field.createEl("button", { cls: "mod-cta tdt-bulk-apply", text: t("bulk.apply"), attr: { type: "button" } });
			ok.addEventListener("click", () => {
				addNew();
				const add: string[] = [];
				const remove: string[] = [];
				for (const [l, s] of now) {
					if (s === initial.get(l)) continue;
					if (s === "all") add.push(l);
					else if (s === "none") remove.push(l);
				}
				ctx.close();
				if (!add.length && !remove.length) return;
				const ed = h.plugin.editor;
				void apply(h, (x) => ed.setLabels(x, labelsAfter(x.labels, add, remove)), tasks);
			});
		},
		{ width: 260 },
	);
}

// ----------------------------------------------------------------------- menu

/** The bulk actions as a context menu (right click on a selected task). */
export function openBulkMenu(h: BulkHost, at: MouseEvent | { x: number; y: number }): void {
	const n = h.selection.size;
	const menu = new Menu().setUseNativeMenu(false);
	menu.addItem((i) => i.setTitle(t("bulk.selected", n)).setIcon("check-square").setDisabled(true));
	menu.addSeparator();
	const tasks = selected(h);
	const mode = toggleTargets(tasks).mode;
	menu.addItem((i) => i.setTitle(mode === "reopen" ? t("bulk.reopen") : t("bulk.complete")).setIcon(mode === "reopen" ? "circle" : "check-circle-2").onClick(() => void toggleDone(h)));
	const progress = progressTargets(tasks).mode;
	menu.addItem((i) => i.setTitle(progress === "stop" ? t("bulk.stop") : t("bulk.start")).setIcon(progress === "stop" ? "square" : "play").onClick(() => void toggleProgress(h)));
	const cancel = cancelTargets(tasks).mode;
	menu.addItem((i) => i.setTitle(cancel === "restore" ? t("task.restore") : t("task.cancelTask")).setIcon(cancel === "restore" ? "rotate-ccw" : "ban").onClick(() => void toggleCancelled(h)));
	submenu(menu, t("task.date"), "calendar", dateItems(h));
	submenu(menu, t("task.priority"), "flag", priorityItems(h));
	if (h.plugin.index.members.length || tasks.some((x) => x.assignee)) submenu(menu, t("layout.assignee"), "user", assigneeItems(h));
	submenu(menu, t("task.project"), "folder", projectItems(h, () => menu.hide()));
	if (h.plugin.index.goals.length || tasks.some((x) => x.goal)) submenu(menu, t("task.goal"), "compass", goalItems(h));
	menu.addItem((i) =>
		i
			.setTitle(t("task.labels"))
			.setIcon("tag")
			.onClick(() => {
				const anchor = document.querySelector<HTMLElement>(".tdt-bulk-labels") ?? document.body;
				openLabelsPopover(h, anchor);
			}),
	);
	menu.addSeparator();
	menu.addItem((i) => i.setTitle(t("bulk.delete")).setIcon("trash-2").onClick(() => void remove(h)));
	menu.addItem((i) => i.setTitle(t("bulk.clear")).setIcon("x").onClick(() => endSelection(h)));
	if (at instanceof MouseEvent) menu.showAtMouseEvent(at);
	else menu.showAtPosition(at);
}

export function endSelection(h: BulkHost): void {
	h.selection.clear();
	h.changed();
}

// ------------------------------------------------------------------------ bar

/** Fill the action bar under the task list; empty (hidden) when nothing is being selected. */
export function renderBulkBar(host: HTMLElement, h: BulkHost): void {
	host.empty();
	const sel = h.selection;
	host.toggleClass("is-visible", sel.selecting);
	if (!sel.selecting) return;

	const n = sel.size;
	const tasks = selected(h);
	const on = (el: HTMLElement, fn: (e: MouseEvent) => void) => h.owner.registerDomEvent(el, "click", fn);
	const btn = (icon: string, label: string, cls = "") => {
		const b = host.createEl("button", { cls: `tdt-bulk-btn ${cls}`.trim(), attr: { type: "button", "aria-label": label, title: label } });
		setIcon(b.createSpan({ cls: "tdt-ico" }), icon);
		b.createSpan({ cls: "tdt-bulk-label", text: label });
		return b;
	};
	const dropdown = (icon: string, label: string, fill: Fill, cls = "") => {
		const b = btn(icon, label, cls);
		on(b, () => {
			const menu = new Menu().setUseNativeMenu(false);
			fill(menu);
			const r = b.getBoundingClientRect();
			menu.showAtPosition({ x: r.left, y: r.top });
		});
		return b;
	};

	const close = host.createEl("button", { cls: "clickable-icon tdt-bulk-close", attr: { type: "button", "aria-label": t("bulk.clear") } });
	setIcon(close, "x");
	on(close, () => endSelection(h));
	host.createSpan({ cls: "tdt-bulk-count", text: t("bulk.selected", n) });

	const all = btn("list-checks", t("bulk.selectAll"));
	on(all, () => {
		sel.addIds(h.visibleIds());
		h.changed();
	});

	host.createDiv({ cls: "tdt-bulk-sep" });
	if (!n) {
		host.createSpan({ cls: "tdt-bulk-hint", text: t("bulk.hint") });
		return;
	}
	const mode = toggleTargets(tasks).mode;
	on(btn(mode === "reopen" ? "circle" : "check-circle-2", mode === "reopen" ? t("bulk.reopen") : t("bulk.complete")), () => void toggleDone(h));
	const progress = progressTargets(tasks).mode;
	on(btn(progress === "stop" ? "square" : "play", progress === "stop" ? t("bulk.stop") : t("bulk.start")), () => void toggleProgress(h));
	const cancel = cancelTargets(tasks).mode;
	on(btn(cancel === "restore" ? "rotate-ccw" : "ban", cancel === "restore" ? t("task.restore") : t("task.cancelTask")), () => void toggleCancelled(h));
	dropdown("calendar", t("task.date"), dateItems(h));
	dropdown("flag", t("task.priority"), priorityItems(h));
	const labels = btn("tag", t("task.labels"), "tdt-bulk-labels");
	on(labels, () => openLabelsPopover(h, labels));
	if (h.plugin.index.members.length) dropdown("user", t("layout.assignee"), assigneeItems(h));
	dropdown("folder", t("task.project"), (menu) => projectItems(h, () => menu.hide())(menu));
	if (h.plugin.index.goals.length || tasks.some((x) => x.goal)) dropdown("compass", t("task.goal"), goalItems(h));
	on(btn("trash-2", t("bulk.delete"), "is-danger"), () => void remove(h));
}
