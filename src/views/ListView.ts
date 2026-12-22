import { Menu, setIcon } from "obsidian";
import type { SectionRef } from "../editor";
import { applyColor } from "../colors";
import { labelColor, siblingSection } from "../codec";
import { overdueTasks, type Group } from "../filters";
import { t } from "../i18n";
import { navKey } from "../model";
import { renderInline } from "../inline";
import { linkExistingButton } from "./LinkGoalTasks";
import { attachLinkSuggest } from "./LinkSuggest";
import { promptSection } from "./Prompt";
import { rescheduleButton } from "./Reschedule";
import { anchorOrder, structuralDrag } from "./dragset";
import * as row from "./TaskRow";
import { applyToDragged, droppedTasks, renderTaskTree, type UICtx } from "./TaskRow";

const collapsed = new Set<string>();

/** The section currently being dragged by its header (dataTransfer data is unreadable during dragover). */
let draggedSection: SectionRef | null = null;

const refOf = (g: Group): SectionRef | null => (g.section ? { name: g.section.name, line: g.section.line } : null);

export function renderList(parent: HTMLElement, groups: Group[], ctx: UICtx): void {
	const list = parent.createDiv({ cls: "tdt-list" });
	const inProject = ctx.nav.type === "project" && !!ctx.projectPath;
	const hasSections = inProject && (ctx.sections?.length ?? 0) > 0;
	const ed = ctx.plugin.editor;
	const goal = ctx.nav.type === "goal" ? ctx.plugin.index.goalByName(ctx.nav.name) : undefined;
	let linkedExisting = false;

	for (const g of groups) {
		const isSectionGroup = g.id.startsWith("sec:");
		const section = list.createDiv({ cls: "tdt-group" });
		if (g.overdue) section.addClass("is-overdue");
		if (g.section) section.addClass("is-section");
		const key = `${navKey(ctx.nav)}:${g.label || g.id}`;

		let editDescription: (() => void) | undefined;
		const addTask = () =>
			ctx.quickAdd({
				due: g.date ?? (ctx.nav.type === "today" && g.id !== "nodate" ? ctx.todayS : undefined),
				project: ctx.nav.type === "project" ? ctx.nav.name : undefined,
				label: ctx.nav.type === "label" ? ctx.nav.name : undefined,
				goal: ctx.view.groupBy === "goal" && g.id !== "·none" ? g.id : ctx.nav.type === "goal" ? ctx.nav.name : undefined,
				// inside a project with sections: add under this section (null = above the first one)
				section: inProject && isSectionGroup && hasSections ? refOf(g) : undefined,
			});

		// heading + section description share one block, which stays pinned while the group's tasks scroll
		const top = g.label ? section.createDiv({ cls: "tdt-group-top" }) : null;
		if (top) {
			const head = top.createDiv({ cls: "tdt-group-head" });
			const chev = head.createSpan({ cls: "tdt-chev" });
			setIcon(chev, collapsed.has(key) ? "chevron-right" : "chevron-down");
			const title = head.createSpan({ cls: "tdt-group-title", text: g.label });
			if (ctx.view.groupBy === "label") applyColor(title, labelColor(ctx.plugin.settings.labelColors, g.id));
			head.createSpan({ cls: "tdt-group-count", text: String(g.tasks.length) });
			if (g.overdue) {
				head.createSpan({ cls: "tdt-spacer" });
				rescheduleButton(head, ctx, overdueTasks(ctx.visible, ctx.todayS));
			}
			if (g.section && ctx.projectPath) {
				const path = ctx.projectPath;
				const ref = refOf(g)!;
				head.createSpan({ cls: "tdt-spacer" });
				const more = head.createEl("button", { cls: "clickable-icon tdt-section-more", attr: { "aria-label": "More", type: "button" } });
				setIcon(more, "more-horizontal");
				ctx.owner.registerDomEvent(more, "click", (e) => {
					e.stopPropagation();
					const menu = new Menu();
					menu.addItem((i) => i.setTitle(t("addTask")).setIcon("plus").onClick(addTask));
					menu.addItem((i) =>
						i
							.setTitle(g.section!.description?.length ? t("section.desc.edit") : t("section.desc.add"))
							.setIcon("align-left")
							.onClick(() => {
								if (collapsed.has(key)) head.click(); // unfold so the editor is visible
								editDescription?.();
							}),
					);
					menu.addItem((i) =>
						i
							.setTitle(t("section.rename"))
							.setIcon("pencil")
							.onClick(async () => {
								const before = (g.section!.description ?? []).join("\n");
								const r = await promptSection(ctx.app, t("section.rename"), { name: ref.name, description: before });
								if (!r) return;
								void ed.run(async () => {
									if (r.name !== ref.name) await ed.renameSection(path, ref, r.name);
									if (r.description !== before) await ed.setSectionDescription(path, { name: r.name, line: ref.line }, r.description);
								});
							}),
					);
					const prev = siblingSection(ctx.sections ?? [], g.section!, -1);
					const next = siblingSection(ctx.sections ?? [], g.section!, 1);
					if (prev || next) menu.addSeparator();
					if (prev)
						menu.addItem((i) =>
							i
								.setTitle(t("section.up"))
								.setIcon("arrow-up")
								.onClick(() => void ed.run(() => ed.moveSection(path, ref, { name: prev.name, line: prev.line }, "before"))),
						);
					if (next)
						menu.addItem((i) =>
							i
								.setTitle(t("section.down"))
								.setIcon("arrow-down")
								.onClick(() => void ed.run(() => ed.moveSection(path, ref, { name: next.name, line: next.line }, "after"))),
						);
					menu.addSeparator();
					menu.addItem((i) =>
						i
							.setTitle(t("section.delete"))
							.setIcon("trash-2")
							.onClick(() => {
								if (window.confirm(t("section.delete.confirm"))) void ed.run(() => ed.deleteSection(path, ref));
							}),
					);
					menu.showAtMouseEvent(e);
				});
			}
			if (g.section && ctx.projectPath && hasSections) {
				// mouse: drag the header to reorder sections (touch uses the menu's Move up/down)
				const ref = refOf(g)!;
				head.draggable = true;
				ctx.owner.registerDomEvent(head, "dragstart", (e) => {
					draggedSection = ref;
					e.dataTransfer?.setData("text/tdt-section", ref.name);
					if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
					section.addClass("is-dragging");
				});
				ctx.owner.registerDomEvent(head, "dragend", () => {
					draggedSection = null;
					section.removeClass("is-dragging");
					list.querySelectorAll(".is-drop-before, .is-drop-after").forEach((el) => el.removeClasses(["is-drop-before", "is-drop-after"]));
				});
			}
			ctx.owner.registerDomEvent(head, "click", () => {
				if (collapsed.has(key)) collapsed.delete(key);
				else collapsed.add(key);
				body.toggleClass("is-collapsed", collapsed.has(key));
				section.toggleClass("is-collapsed", collapsed.has(key));
				setIcon(chev, collapsed.has(key) ? "chevron-right" : "chevron-down");
			});
		}
		const body = section.createDiv({ cls: "tdt-group-body" });
		body.toggleClass("is-collapsed", !!g.label && collapsed.has(key));
		section.toggleClass("is-collapsed", !!g.label && collapsed.has(key));

		// section description (plain paragraph under the heading); click to edit
		if (g.section && ctx.projectPath) {
			const path = ctx.projectPath;
			const ref = refOf(g)!;
			const descEl = (top ?? body).createDiv({ cls: "tdt-section-desc" });
			const show = () => {
				descEl.empty();
				descEl.removeClass("is-editing");
				const lines = g.section!.description;
				descEl.toggleClass("is-empty", !lines?.length);
				if (lines?.length) renderInline(descEl, lines.join(" "), ctx.app, path, ctx.owner);
			};
			editDescription = () => {
				descEl.empty();
				descEl.addClass("is-editing");
				descEl.removeClass("is-empty");
				const ta = descEl.createEl("textarea", { cls: "tdt-detail-desc", attr: { rows: "2", placeholder: t("task.desc.ph") } });
				ta.value = (g.section!.description ?? []).join("\n");
				attachLinkSuggest(ctx.app, ta, path);
				ta.focus();
				let cancelled = false;
				const save = () => {
					if (cancelled) return;
					const v = ta.value.trim();
					if (v === (g.section!.description ?? []).join("\n")) return show();
					void ed.run(() => ed.setSectionDescription(path, ref, v));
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
			ctx.owner.registerDomEvent(descEl, "click", () => {
				if (!descEl.hasClass("is-editing")) editDescription?.();
			});
		}
		for (const task of g.tasks) renderTaskTree(body, task, ctx, 0, { draggable: ctx.nav.type !== "completed" });

		if (g.id !== "done" && g.id !== "cancelled" && g.id !== "overdue" && ctx.nav.type !== "completed") {
			const pair = !!goal && !linkedExisting;
			const host = pair ? body.createDiv({ cls: "tdt-add-pair" }) : body;
			const add = host.createEl("button", { cls: "tdt-add-inline", type: "button" });
			setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
			add.createSpan({ text: t("addTask") });
			ctx.owner.registerDomEvent(add, "click", addTask);
			if (pair && goal) {
				linkedExisting = true;
				linkExistingButton(host, ctx.owner, ctx.plugin, goal);
			}
		}

		// drag a sub-task onto empty space to promote it to a top-level task
		if (!(hasSections && isSectionGroup) && ctx.nav.type !== "completed") {
			ctx.owner.registerDomEvent(section, "dragover", (e) => {
				if (!row.currentDrag?.tasks.some((t) => t.parent)) return;
				e.preventDefault();
				section.addClass("is-drop");
			});
			ctx.owner.registerDomEvent(section, "dragleave", (e) => {
				if (!section.contains(e.relatedTarget as Node)) section.removeClass("is-drop");
			});
			ctx.owner.registerDomEvent(section, "drop", (e) => {
				section.removeClass("is-drop");
				const tasks = anchorOrder(structuralDrag(row.currentDrag?.tasks ?? []).filter((t) => t.parent), "after");
				if (!tasks.length) return;
				e.preventDefault();
				void applyToDragged(ed, tasks, (t) => ed.unnestTask(t));
			});
		}

		// drop a dragged section header: above this section (upper half of its header) or below it
		if (hasSections && isSectionGroup && g.section && ctx.projectPath) {
			const path = ctx.projectPath;
			const placement = (e: DragEvent): "before" | "after" => {
				const head = section.querySelector<HTMLElement>(":scope > .tdt-group-top > .tdt-group-head");
				if (!head || !head.contains(e.target as Node)) return "after";
				const r = head.getBoundingClientRect();
				return e.clientY < r.top + r.height / 2 ? "before" : "after";
			};
			const clear = () => section.removeClasses(["is-drop-before", "is-drop-after"]);
			ctx.owner.registerDomEvent(section, "dragover", (e) => {
				if (!draggedSection || draggedSection.line === g.section!.line) return;
				e.preventDefault();
				const w = placement(e);
				section.toggleClass("is-drop-before", w === "before");
				section.toggleClass("is-drop-after", w === "after");
			});
			ctx.owner.registerDomEvent(section, "dragleave", (e) => {
				if (!section.contains(e.relatedTarget as Node)) clear();
			});
			ctx.owner.registerDomEvent(section, "drop", (e) => {
				const from = draggedSection;
				clear();
				if (!from || from.line === g.section!.line) return;
				e.preventDefault();
				void ed.run(() => ed.moveSection(path, from, refOf(g)!, placement(e)));
			});
		}

		// drag a task onto a section to move it there
		if (hasSections && isSectionGroup) {
			ctx.owner.registerDomEvent(section, "dragover", (e) => {
				if (!e.dataTransfer?.types.includes("text/tdt-task")) return;
				e.preventDefault();
				section.addClass("is-drop");
			});
			ctx.owner.registerDomEvent(section, "dragleave", (e) => {
				if (!section.contains(e.relatedTarget as Node)) section.removeClass("is-drop");
			});
			ctx.owner.registerDomEvent(section, "drop", (e) => {
				section.removeClass("is-drop");
				const tasks = structuralDrag(droppedTasks(ctx, e.dataTransfer?.getData("text/tdt-task"))).filter(
					(t) => !ctx.projectPath || t.path === ctx.projectPath,
				);
				if (!tasks.length) return;
				e.preventDefault();
				void applyToDragged(ed, tasks, (t) => ed.moveToSection(t, refOf(g)));
			});
		}
	}

	if (goal && !linkedExisting) linkExistingButton(list, ctx.owner, ctx.plugin, goal);

	if (inProject && ctx.nav.type === "project") {
		const project = ctx.nav.name;
		const btn = list.createEl("button", { cls: "tdt-link-btn tdt-add-section", type: "button" });
		setIcon(btn.createSpan({ cls: "tdt-ico" }), "plus");
		btn.createSpan({ text: t("section.add") });
		ctx.owner.registerDomEvent(btn, "click", async () => {
			const r = await promptSection(ctx.app, t("section.add"));
			if (r) void ed.run(() => ed.addSection(project, r.name, r.description));
		});
	}
}
