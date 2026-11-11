import { setIcon } from "obsidian";
import { addDays, addMonths, diffDays, parseYmd, startOfWeek } from "../dates";
import { taskDate } from "../filters";
import { locale, t } from "../i18n";
import type { Task } from "../model";
import { renderRow, type UICtx } from "./TaskRow";

let cursor: string | undefined; // first day of the visible month
let selected: string | undefined;

/** Month calendar with a day agenda below (the agenda is the mobile experience). */
export function renderCalendar(parent: HTMLElement, tasks: Task[], ctx: UICtx, rerender: () => void): void {
	const weekStart = ctx.plugin.settings.weekStart;
	cursor ??= ctx.todayS.slice(0, 8) + "01";
	selected ??= ctx.todayS;

	const byDate = new Map<string, Task[]>();
	for (const task of tasks) {
		const d = taskDate(task);
		if (!d) continue;
		let l = byDate.get(d);
		if (!l) byDate.set(d, (l = []));
		l.push(task);
	}
	const find = (key: string) => ctx.plugin.index.all.find((x) => x.key === key);

	const wrap = parent.createDiv({ cls: "tdt-cal" });
	const head = wrap.createDiv({ cls: "tdt-cal-head" });
	const title = new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric" }).format(parseYmd(cursor));
	head.createDiv({ cls: "tdt-cal-title", text: title });
	const nav = head.createDiv({ cls: "tdt-cal-nav" });
	const mk = (icon: string, label: string, fn: () => void, text?: string) => {
		const b = nav.createEl("button", { cls: text ? "tdt-btn" : "clickable-icon", attr: { "aria-label": label, type: "button" } });
		if (text) b.setText(text);
		else setIcon(b, icon);
		ctx.owner.registerDomEvent(b, "click", fn);
	};
	mk("chevron-left", t("cal.prev"), () => {
		cursor = addMonths(cursor!, -1);
		rerender();
	});
	mk("", t("cal.today"), () => {
		cursor = ctx.todayS.slice(0, 8) + "01";
		selected = ctx.todayS;
		rerender();
	}, t("cal.today"));
	mk("chevron-right", t("cal.next"), () => {
		cursor = addMonths(cursor!, 1);
		rerender();
	});

	const grid = wrap.createDiv({ cls: "tdt-cal-grid" });
	const fmt = new Intl.DateTimeFormat(locale(), { weekday: "short" });
	const first = startOfWeek(cursor, weekStart);
	for (let i = 0; i < 7; i++) grid.createDiv({ cls: "tdt-cal-dow", text: fmt.format(parseYmd(addDays(first, i))) });

	const month = cursor.slice(0, 7);
	const nextMonthFirst = addMonths(cursor, 1);
	const offset = (parseYmd(cursor).getDay() - weekStart + 7) % 7;
	const weeks = Math.ceil((offset + diffDays(nextMonthFirst, cursor)) / 7);
	const total = weeks * 7;
	for (let i = 0; i < total; i++) {
		const date = addDays(first, i);
		const cell = grid.createDiv({ cls: "tdt-cal-cell" });
		if (!date.startsWith(month)) cell.addClass("is-other");
		if (date === ctx.todayS) cell.addClass("is-today");
		if (date === selected) cell.addClass("is-selected");
		const num = cell.createDiv({ cls: "tdt-cal-num", text: String(parseYmd(date).getDate()) });
		num.setAttr("aria-hidden", "true");
		const list = byDate.get(date) ?? [];
		const chips = cell.createDiv({ cls: "tdt-cal-chips" });
		list.slice(0, 3).forEach((task) => {
			const c = chips.createDiv({ cls: `tdt-cal-chip p${task.priority}${task.done ? " is-done" : ""}`, text: task.title });
			c.draggable = true;
			ctx.owner.registerDomEvent(c, "click", (e) => {
				e.stopPropagation();
				ctx.openDetail(task);
			});
			ctx.owner.registerDomEvent(c, "dragstart", (e) => e.dataTransfer?.setData("text/tdt-task", task.key));
		});
		if (list.length > 3) chips.createDiv({ cls: "tdt-cal-more", text: `+${list.length - 3}` });
		const dots = cell.createDiv({ cls: "tdt-cal-dots" });
		list.slice(0, 4).forEach((task) => dots.createSpan({ cls: `tdt-dot p${task.priority}` }));

		ctx.owner.registerDomEvent(cell, "click", () => {
			selected = date;
			if (!date.startsWith(month)) cursor = date.slice(0, 8) + "01";
			rerender();
		});
		ctx.owner.registerDomEvent(cell, "dblclick", () => ctx.quickAdd({ due: date }));
		ctx.owner.registerDomEvent(cell, "dragover", (e) => {
			if (!e.dataTransfer?.types.includes("text/tdt-task")) return;
			e.preventDefault();
			cell.addClass("is-drop");
		});
		ctx.owner.registerDomEvent(cell, "dragleave", () => cell.removeClass("is-drop"));
		ctx.owner.registerDomEvent(cell, "drop", (e) => {
			cell.removeClass("is-drop");
			const key = e.dataTransfer?.getData("text/tdt-task");
			const task = key ? find(key) : undefined;
			if (!task) return;
			e.preventDefault();
			void ctx.plugin.editor.run(() => ctx.plugin.editor.update(task, { due: date }));
		});
	}

	// agenda for the selected day
	const agenda = wrap.createDiv({ cls: "tdt-cal-agenda" });
	const day = agenda.createDiv({ cls: "tdt-group-head" });
	day.createSpan({
		cls: "tdt-group-title",
		text: new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(parseYmd(selected)),
	});
	const dayTasks = byDate.get(selected) ?? [];
	day.createSpan({ cls: "tdt-group-count", text: String(dayTasks.length) });
	if (!dayTasks.length) agenda.createDiv({ cls: "tdt-muted", text: t("cal.empty") });
	for (const task of dayTasks) renderRow(agenda, task, ctx);
	const add = agenda.createEl("button", { cls: "tdt-add-inline", type: "button" });
	setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
	add.createSpan({ text: t("addTask") });
	ctx.owner.registerDomEvent(add, "click", () => ctx.quickAdd({ due: selected }));
}
