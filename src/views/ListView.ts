import { setIcon } from "obsidian";
import type { Group } from "../filters";
import { t } from "../i18n";
import { renderTaskTree, type UICtx } from "./TaskRow";

const collapsed = new Set<string>();

export function renderList(parent: HTMLElement, groups: Group[], ctx: UICtx): void {
	const list = parent.createDiv({ cls: "tdt-list" });
	for (const g of groups) {
		const section = list.createDiv({ cls: "tdt-group" });
		if (g.overdue) section.addClass("is-overdue");
		const key = `${ctx.nav.type}:${g.id}`;
		if (g.label) {
			const head = section.createDiv({ cls: "tdt-group-head" });
			const chev = head.createSpan({ cls: "tdt-chev" });
			setIcon(chev, collapsed.has(key) ? "chevron-right" : "chevron-down");
			head.createSpan({ cls: "tdt-group-title", text: g.label });
			head.createSpan({ cls: "tdt-group-count", text: String(g.tasks.length) });
			ctx.owner.registerDomEvent(head, "click", () => {
				if (collapsed.has(key)) collapsed.delete(key);
				else collapsed.add(key);
				body.toggleClass("is-collapsed", collapsed.has(key));
				setIcon(chev, collapsed.has(key) ? "chevron-right" : "chevron-down");
			});
		}
		const body = section.createDiv({ cls: "tdt-group-body" });
		body.toggleClass("is-collapsed", !!g.label && collapsed.has(key));
		for (const task of g.tasks) renderTaskTree(body, task, ctx);

		if (g.id !== "done" && g.id !== "overdue" && ctx.nav.type !== "completed") {
			const add = body.createEl("button", { cls: "tdt-add-inline", type: "button" });
			setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
			add.createSpan({ text: t("addTask") });
			ctx.owner.registerDomEvent(add, "click", () => {
				ctx.quickAdd({
					due: g.date ?? (ctx.nav.type === "today" && g.id !== "nodate" ? ctx.todayS : undefined),
					project: ctx.nav.type === "project" ? ctx.nav.name : undefined,
					label: ctx.nav.type === "label" ? ctx.nav.name : undefined,
				});
			});
		}
	}
}
