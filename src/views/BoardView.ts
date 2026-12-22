import { Menu, setIcon } from "obsidian";
import { applyColor } from "../colors";
import { labelColor, siblingSection } from "../codec";
import type { SectionRef } from "../editor";
import { overdueTasks, type Group } from "../filters";
import { rescheduleButton } from "./Reschedule";
import { t } from "../i18n";
import type { Priority, Task } from "../model";
import { datePatch } from "../taskdates";
import { structuralDrag } from "./dragset";
import { armPlaceLink, clearPlaceLink } from "./relocate";
import { applyToDragged, droppedTasks, renderRow, type UICtx } from "./TaskRow";

/** The section column being dragged by its header (dataTransfer data is unreadable during dragover). */
let draggedSection: SectionRef | null = null;

/** Kanban-style columns; cards can be dragged between columns (mouse only). */
export function renderBoard(
	parent: HTMLElement,
	groups: Group[],
	ctx: UICtx,
	groupBy: "date" | "project" | "priority" | "label" | "section" | "assignee" | "goal" | "none",
): void {
	const board = parent.createDiv({ cls: "tdt-board" });

	for (const g of groups) {
		const col = board.createDiv({ cls: "tdt-col" });
		if (g.overdue) col.addClass("is-overdue");
		// header + description live in one block so both stay pinned while the cards scroll
		const top = col.createDiv({ cls: "tdt-col-top" });
		const head = top.createDiv({ cls: "tdt-col-head" });
		const title = head.createSpan({ cls: "tdt-group-title", text: g.label || (groupBy === "section" ? t("section.none") : t("board.noGroup")) });
		if (groupBy === "label") applyColor(title, labelColor(ctx.plugin.settings.labelColors, g.id));
		head.createSpan({ cls: "tdt-group-count", text: String(g.tasks.length) });
		if (g.overdue) {
			head.createSpan({ cls: "tdt-spacer" });
			rescheduleButton(head, ctx, overdueTasks(ctx.visible, ctx.todayS));
		}
		const sec = groupBy === "section" && g.section && ctx.projectPath ? { path: ctx.projectPath, section: g.section } : null;
		if (sec) {
			const ed = ctx.plugin.editor;
			const ref: SectionRef = { name: sec.section.name, line: sec.section.line };
			const refOf = (x: { name: string; line: number }): SectionRef => ({ name: x.name, line: x.line });
			head.createSpan({ cls: "tdt-spacer" });
			const more = head.createEl("button", { cls: "clickable-icon tdt-section-more", attr: { "aria-label": "More", type: "button" } });
			setIcon(more, "more-horizontal");
			ctx.owner.registerDomEvent(more, "click", (e) => {
				const prev = siblingSection(ctx.sections ?? [], sec.section, -1);
				const next = siblingSection(ctx.sections ?? [], sec.section, 1);
				if (!prev && !next) return;
				const menu = new Menu();
				if (prev)
					menu.addItem((i) =>
						i
							.setTitle(t("section.left"))
							.setIcon("arrow-left")
							.onClick(() => void ed.run(() => ed.moveSection(sec.path, ref, refOf(prev), "before"))),
					);
				if (next)
					menu.addItem((i) =>
						i
							.setTitle(t("section.right"))
							.setIcon("arrow-right")
							.onClick(() => void ed.run(() => ed.moveSection(sec.path, ref, refOf(next), "after"))),
					);
				menu.showAtMouseEvent(e);
			});
			// mouse: drag the column header to reorder sections (touch uses the menu)
			head.draggable = true;
			ctx.owner.registerDomEvent(head, "dragstart", (e) => {
				draggedSection = ref;
				e.dataTransfer?.setData("text/tdt-section", ref.name);
				if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
				col.addClass("is-dragging");
			});
			ctx.owner.registerDomEvent(head, "dragend", () => {
				draggedSection = null;
				col.removeClass("is-dragging");
				board.querySelectorAll(".is-drop-before, .is-drop-after").forEach((el) => el.removeClasses(["is-drop-before", "is-drop-after"]));
			});
			// drop a dragged column: left half puts it before this one, right half after
			const placement = (e: DragEvent): "before" | "after" => {
				const r = col.getBoundingClientRect();
				return e.clientX < r.left + r.width / 2 ? "before" : "after";
			};
			const clear = () => col.removeClasses(["is-drop-before", "is-drop-after"]);
			ctx.owner.registerDomEvent(col, "dragover", (e) => {
				if (!draggedSection || draggedSection.line === ref.line) return;
				e.preventDefault();
				const w = placement(e);
				col.toggleClass("is-drop-before", w === "before");
				col.toggleClass("is-drop-after", w === "after");
			});
			ctx.owner.registerDomEvent(col, "dragleave", (e) => {
				if (!col.contains(e.relatedTarget as Node)) clear();
			});
			ctx.owner.registerDomEvent(col, "drop", (e) => {
				const from = draggedSection;
				clear();
				if (!from || from.line === ref.line) return;
				e.preventDefault();
				void ed.run(() => ed.moveSection(sec.path, from, ref, placement(e)));
			});
		}
		if (g.section?.description?.length) top.createDiv({ cls: "tdt-section-desc is-readonly", text: g.section.description.join(" ") });
		const body = col.createDiv({ cls: "tdt-col-body" });
		for (const task of g.tasks) renderRow(body, task, ctx, { card: true, draggable: true, showProject: groupBy !== "project" });

		const add = body.createEl("button", { cls: "tdt-add-inline", type: "button" });
		setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
		add.createSpan({ text: t("addTask") });
		ctx.owner.registerDomEvent(add, "click", () =>
			ctx.quickAdd({
				due: g.date,
				project: groupBy === "project" && g.id !== "·inbox" ? g.id : ctx.nav.type === "project" ? ctx.nav.name : undefined,
				goal: groupBy === "goal" && g.id !== "·none" ? g.id : ctx.nav.type === "goal" ? ctx.nav.name : undefined,
				section: groupBy === "section" ? (g.section ? { name: g.section.name, line: g.section.line } : null) : undefined,
			}),
		);

		if (g.id === "done" || g.id === "cancelled") continue;
		ctx.owner.registerDomEvent(col, "dragover", (e) => {
			if (!e.dataTransfer?.types.includes("text/tdt-task")) return;
			e.preventDefault();
			col.addClass("is-drop");
		});
		ctx.owner.registerDomEvent(col, "dragleave", (e) => {
			if (!col.contains(e.relatedTarget as Node)) col.removeClass("is-drop");
		});
		ctx.owner.registerDomEvent(col, "drop", (e) => {
			col.removeClass("is-drop");
			const tasks = droppedTasks(ctx, e.dataTransfer?.getData("text/tdt-task"));
			if (!tasks.length) return;
			e.preventDefault();
			const ed = ctx.plugin.editor;
			const run = (list: Task[], op: (t: Task) => Promise<void>) => void applyToDragged(ed, list, op);
			switch (groupBy) {
				case "date":
					if (g.overdue) return;
					run(tasks, (t) => ed.update(t, datePatch(t, g.date ?? null)));
					break;
				case "priority":
					run(tasks, (t) => ed.update(t, { priority: Number(g.id.slice(1)) as Priority }));
					break;
				case "project": {
					const project = g.id === "·inbox" ? undefined : g.id;
					const list = structuralDrag(tasks);
					armPlaceLink(ctx.plugin, ctx.nav, project);
					void (async () => {
						try {
							await applyToDragged(ed, list, (t) => ed.moveTask(t, project));
						} finally {
							clearPlaceLink();
						}
					})();
					break;
				}
				case "goal":
					run(tasks, (t) => ed.update(t, { goal: g.id === "·none" ? null : g.id }));
					break;
				case "assignee": {
					// the column id is the member key; the member's note name is what gets written
					const note = ctx.plugin.index.members.find((m) => m.key === g.id)?.note ?? g.label;
					run(tasks, (t) => ed.update(t, { assignee: g.id === "·none" ? null : note }));
					break;
				}
				case "section":
					run(
						structuralDrag(tasks).filter((t) => !ctx.projectPath || t.path === ctx.projectPath),
						(t) => ed.moveToSection(t, g.section ? { name: g.section.name, line: g.section.line } : null),
					);
					break;
				case "label": {
					if (g.id === "·none") break;
					run(tasks, (t) => ed.setLabels(t, [...new Set([...t.labels, g.id])]));
					break;
				}
			}
		});
	}
}
