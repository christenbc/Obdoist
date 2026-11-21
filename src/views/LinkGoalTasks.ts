import { Component, setIcon } from "obsidian";
import { alignsTo, type Goal } from "../goals";
import { t } from "../i18n";
import { linkCandidates, taskLinkTitle } from "../linkgoal";
import type ObdoistPlugin from "../main";
import type { Task } from "../model";
import { openPopover, popItem } from "./Popover";

/** "Link existing" — opens a search of tasks that are not already on this goal. */
export function linkExistingButton(parent: HTMLElement, owner: Component, plugin: ObdoistPlugin, goal: Goal, cls = "tdt-add-inline"): HTMLButtonElement {
	const b = parent.createEl("button", { cls, type: "button" });
	setIcon(b.createSpan({ cls: "tdt-ico" }), "link");
	b.createSpan({ text: t("goals.link") });
	owner.registerDomEvent(b, "click", () => openLinkGoalTasks(b, plugin, goal));
	return b;
}

/** Pick existing tasks and write this goal on them. Stays open so several can be linked. */
export function openLinkGoalTasks(anchor: HTMLElement, plugin: ObdoistPlugin, goal: Goal): void {
	const linked = new Set<string>();
	openPopover(
		anchor,
		(ctx) => {
			ctx.pop.addClass("tdt-link-pop");
			ctx.pop.createDiv({ cls: "tdt-pop-title", text: t("goals.link.title") });
			const field = ctx.pop.createDiv({ cls: "tdt-pop-field" });
			setIcon(field.createSpan({ cls: "tdt-ico" }), "search");
			const input = field.createEl("input", {
				type: "search",
				attr: { placeholder: t("goals.link.ph"), "aria-label": t("goals.link.ph"), spellcheck: "false", autocomplete: "off" },
			});
			ctx.pop.createDiv({ cls: "tdt-pop-hint", text: t("goals.link.hint") });
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list tdt-link-list" });
			let cursor = 0;
			let busy = false;

			const paint = () => {
				list.empty();
				const tasks = plugin.index.activeTasks.filter((task) => !linked.has(task.key));
				const any = tasks.some((task) => !task.cancelled && !alignsTo(task, goal));
				const { shown, total } = linkCandidates(tasks, goal, input.value);
				if (!shown.length) {
					list.createDiv({ cls: "tdt-pop-hint", text: any ? t("goals.link.none") : t("goals.link.empty") });
				}
				shown.forEach((task, i) => {
					const b = popItem(list, {
						icon: task.done ? "check" : task.recurrence ? "repeat" : "circle",
						label: taskLinkTitle(task),
						detail: linkDetail(plugin, task),
						onClick: () => {
							if (busy || linked.has(task.key)) return;
							busy = true;
							void plugin.editor.run(async () => {
								await plugin.editor.update(task, { goal: goal.note });
								linked.add(task.key);
								cursor = 0;
								paint();
								ctx.place();
								input.focus();
							}).finally(() => {
								busy = false;
							});
						},
					});
					if (i === cursor) b.addClass("is-active");
				});
				if (total > shown.length) list.createDiv({ cls: "tdt-pop-hint", text: t("goals.link.more", total - shown.length) });
				const active = list.querySelector<HTMLElement>("button.tdt-pop-item.is-active");
				if (active) revealIn(list, active);
			};

			input.addEventListener("input", () => {
				cursor = 0;
				paint();
				ctx.place();
			});
			input.addEventListener("keydown", (e) => {
				if (e.isComposing) return;
				const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>("button.tdt-pop-item"));
				if (e.key === "ArrowDown" || e.key === "ArrowUp") {
					if (!buttons.length) return;
					e.preventDefault();
					const step = e.key === "ArrowDown" ? 1 : -1;
					cursor = (cursor + step + buttons.length) % buttons.length;
					paint();
				} else if (e.key === "Enter") {
					e.preventDefault();
					buttons[Math.min(cursor, buttons.length - 1)]?.click();
				}
			});

			paint();
			window.setTimeout(() => input.focus(), 0);
		},
		{ width: 360 },
	);
}

/** Scroll only the result list, so the page underneath stays put. */
function revealIn(scroller: HTMLElement, el: HTMLElement): void {
	const er = el.getBoundingClientRect();
	const sr = scroller.getBoundingClientRect();
	if (er.top < sr.top) scroller.scrollTop -= sr.top - er.top;
	else if (er.bottom > sr.bottom) scroller.scrollTop += er.bottom - sr.bottom;
}

function linkDetail(plugin: ObdoistPlugin, task: Task): string | undefined {
	const parts: string[] = [];
	if (task.project) parts.push(task.project);
	if (task.goal) parts.push(plugin.index.goalByName(task.goal)?.note ?? task.goal);
	if (task.done) parts.push(t("goals.link.done"));
	return parts.length ? parts.join(" · ") : undefined;
}
