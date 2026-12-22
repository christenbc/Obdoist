import { setIcon } from "obsidian";
import { addDays, nextWeekday, parseYmd } from "../dates";
import { locale, t } from "../i18n";
import type { Task } from "../model";
import { datePatch } from "../taskdates";
import { openPopover, popItem } from "./Popover";
import { applyToDragged, type UICtx } from "./TaskRow";

/** Give every task the same new date (null clears it). The time of day, repeat and deadline stay. One undo step. */
function reschedule(ctx: UICtx, tasks: Task[], date: string | null): void {
	const ed = ctx.plugin.editor;
	void applyToDragged(ed, tasks, (x) => ed.update(x, datePatch(x, date)));
}

function openReschedule(ctx: UICtx, anchor: HTMLElement, tasks: Task[]): void {
	const todayS = ctx.todayS;
	const fmt = new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric", month: "short" });
	openPopover(anchor, (pop) => {
		const apply = (date: string | null) => {
			pop.close();
			reschedule(ctx, tasks, date);
		};
		pop.pop.createDiv({ cls: "tdt-pop-hint", text: t("reschedule.all", tasks.length) });
		const list = pop.pop.createDiv({ cls: "tdt-pop-list" });
		const quick = [
			{ icon: "calendar", label: t("today"), date: todayS },
			{ icon: "sunrise", label: t("tomorrow"), date: addDays(todayS, 1) },
			{ icon: "sofa", label: t("thisWeekend"), date: nextWeekday(todayS, 6) },
			{ icon: "calendar-plus", label: t("nextWeek"), date: nextWeekday(todayS, ctx.plugin.settings.weekStart) },
		];
		for (const q of quick) popItem(list, { icon: q.icon, label: q.label, detail: fmt.format(parseYmd(q.date)), onClick: () => apply(q.date) });
		popItem(list, { icon: "calendar-x", label: t("noDate"), onClick: () => apply(null) });
		// a date field reports a change for every key typed (year 0002…), so it waits for the button
		const field = pop.pop.createDiv({ cls: "tdt-pop-field" });
		const input = field.createEl("input", { type: "date", value: todayS, attr: { "aria-label": t("task.date") } });
		const ok = field.createEl("button", { cls: "mod-cta", text: t("bulk.apply"), attr: { type: "button" } });
		const submit = () => {
			if (input.value) apply(input.value);
		};
		ok.addEventListener("click", submit);
		input.addEventListener("keydown", (e) => {
			if (e.key !== "Enter") return;
			e.preventDefault();
			submit();
		});
		pop.place();
	});
}

/** "Reschedule" for a list of overdue tasks. Draws nothing when there are none. */
export function rescheduleButton(parent: HTMLElement, ctx: UICtx, tasks: Task[]): void {
	if (!tasks.length) return;
	const b = parent.createEl("button", { cls: "tdt-reschedule", type: "button", attr: { "aria-label": t("reschedule.all", tasks.length) } });
	setIcon(b.createSpan({ cls: "tdt-ico" }), "calendar-clock");
	b.createSpan({ text: t("reschedule") });
	ctx.owner.registerDomEvent(b, "click", (e) => {
		e.stopPropagation(); // the group header it sits in folds on click
		openReschedule(ctx, b, tasks);
	});
}
