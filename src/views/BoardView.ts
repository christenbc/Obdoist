import { setIcon } from "obsidian";
import type { Group } from "../filters";
import { t } from "../i18n";
import type { Priority, Task } from "../model";
import { datePatch } from "../taskdates";
import { renderRow, type UICtx } from "./TaskRow";

/** Kanban-style columns; cards can be dragged between columns (mouse only). */
export function renderBoard(
	parent: HTMLElement,
	groups: Group[],
	ctx: UICtx,
	groupBy: "date" | "project" | "priority" | "label" | "section" | "assignee" | "none",
): void {
	const board = parent.createDiv({ cls: "tdt-board" });
	const find = (key: string): Task | undefined => ctx.plugin.index.all.find((x) => x.key === key);

	for (const g of groups) {
		const col = board.createDiv({ cls: "tdt-col" });
		if (g.overdue) col.addClass("is-overdue");
		const head = col.createDiv({ cls: "tdt-col-head" });
		head.createSpan({ cls: "tdt-group-title", text: g.label || (groupBy === "section" ? t("section.none") : t("board.noGroup")) });
		head.createSpan({ cls: "tdt-group-count", text: String(g.tasks.length) });
		if (g.section?.description?.length) col.createDiv({ cls: "tdt-section-desc is-readonly", text: g.section.description.join(" ") });
		const body = col.createDiv({ cls: "tdt-col-body" });
		for (const task of g.tasks) renderRow(body, task, ctx, { card: true, draggable: true, showProject: groupBy !== "project" });

		const add = body.createEl("button", { cls: "tdt-add-inline", type: "button" });
		setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
		add.createSpan({ text: t("addTask") });
		ctx.owner.registerDomEvent(add, "click", () =>
			ctx.quickAdd({
				due: g.date,
				project: groupBy === "project" && g.id !== "·inbox" ? g.id : ctx.nav.type === "project" ? ctx.nav.name : undefined,
				section: groupBy === "section" ? (g.section ? { name: g.section.name, line: g.section.line } : null) : undefined,
			}),
		);

		if (g.id === "done") continue;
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
			const key = e.dataTransfer?.getData("text/tdt-task");
			const task = key ? find(key) : undefined;
			if (!task) return;
			e.preventDefault();
			const ed = ctx.plugin.editor;
			switch (groupBy) {
				case "date":
					if (g.overdue) return;
					void ed.run(() => ed.update(task, datePatch(task, g.date ?? null)));
					break;
				case "priority":
					void ed.run(() => ed.update(task, { priority: Number(g.id.slice(1)) as Priority }));
					break;
				case "project":
					void ed.run(() => ed.moveTask(task, g.id === "·inbox" ? undefined : g.id));
					break;
				case "assignee": {
					// the column id is the member key; the member's note name is what gets written
					const note = ctx.plugin.index.members.find((m) => m.key === g.id)?.note ?? g.label;
					void ed.run(() => ed.update(task, { assignee: g.id === "·none" ? null : note }));
					break;
				}
				case "section":
					void ed.run(() => ed.moveToSection(task, g.section ? { name: g.section.name, line: g.section.line } : null));
					break;
				case "label": {
					if (g.id === "·none") break;
					const labels = [...new Set([...task.labels, g.id])];
					void ed.run(() => ed.setLabels(task, labels));
					break;
				}
			}
		});
	}
}
