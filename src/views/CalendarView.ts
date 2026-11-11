import { setIcon } from "obsidian";
import { addDays, addMonths, diffDays, parseYmd, startOfWeek } from "../dates";
import { taskDate } from "../filters";
import { datePatch, taskDeadline } from "../taskdates";
import { locale, t } from "../i18n";
import type { CalRange, Task } from "../model";
import { renderRow, toggleTask, type UICtx } from "./TaskRow";

const HOUR_PX = 48;
const SNAP_MIN = 15;
const DEFAULT_DURATION = 30;

let focus: string | undefined; // anchor date: month = its month, week/3days/day = visible range
let selected: string | undefined; // selected day (month agenda)
let tgScroll: number | undefined; // remembered vertical scroll of the time grid
let nowTimer: number | undefined;

const RANGES: CalRange[] = ["month", "week", "3days", "day"];

function stepFor(range: CalRange): number {
	return range === "week" ? 7 : range === "3days" ? 3 : 1;
}

function visibleDays(range: CalRange, f: string, weekStart: number): string[] {
	if (range === "week") {
		const s = startOfWeek(f, weekStart);
		return Array.from({ length: 7 }, (_, i) => addDays(s, i));
	}
	if (range === "3days") return Array.from({ length: 3 }, (_, i) => addDays(f, i));
	return [f];
}

const toMin = (hhmm: string) => {
	const [h, m] = hhmm.split(":").map(Number);
	return h * 60 + m;
};
const fmtMin = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Calendar with month grid and week / 3-day / day time grids. */
export function renderCalendar(parent: HTMLElement, tasks: Task[], ctx: UICtx, rerender: () => void): void {
	const weekStart = ctx.plugin.settings.weekStart;
	focus ??= ctx.todayS;
	selected ??= ctx.todayS;
	const range: CalRange = RANGES.includes(ctx.view.calRange) ? ctx.view.calRange : "month";

	const byDate = new Map<string, Task[]>();
	for (const task of tasks) {
		const d = taskDate(task);
		if (!d) continue;
		let l = byDate.get(d);
		if (!l) byDate.set(d, (l = []));
		l.push(task);
	}
	// deadlines (📅 next to a ⏳ date) also show on their own day, as dashed markers
	const deadlines = new Map<string, Task[]>();
	for (const task of tasks) {
		const d = taskDeadline(task);
		if (!d || task.done || d === taskDate(task)) continue;
		let l = deadlines.get(d);
		if (!l) deadlines.set(d, (l = []));
		l.push(task);
	}
	const find = (key: string) => ctx.plugin.index.all.find((x) => x.key === key);

	const wrap = parent.createDiv({ cls: `tdt-cal tdt-cal-${range}` });
	renderHeader(wrap, ctx, range, weekStart, rerender);
	if (range === "month") renderMonth(wrap, byDate, deadlines, ctx, weekStart, rerender, find);
	else renderTimeGrid(wrap, byDate, deadlines, ctx, visibleDays(range, focus, weekStart), find);
}

function renderHeader(wrap: HTMLElement, ctx: UICtx, range: CalRange, weekStart: number, rerender: () => void): void {
	const head = wrap.createDiv({ cls: "tdt-cal-head" });
	const loc = locale();
	let title: string;
	if (range === "month") {
		title = new Intl.DateTimeFormat(loc, { month: "long", year: "numeric" }).format(parseYmd(focus!));
	} else {
		const days = visibleDays(range, focus!, weekStart);
		const a = parseYmd(days[0]);
		const b = parseYmd(days[days.length - 1]);
		title =
			days.length === 1
				? new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(a)
				: new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", year: "numeric" }).formatRange(a, b);
	}
	head.createDiv({ cls: "tdt-cal-title", text: title });

	// range switcher: always visible (a native <select> got squeezed out on phones)
	const seg = head.createDiv({ cls: "tdt-cal-seg", attr: { role: "tablist", "aria-label": t("cal.range") } });
	for (const r of RANGES) {
		const b = seg.createEl("button", { cls: `tdt-cal-seg-btn${r === range ? " is-active" : ""}`, text: t(`cal.${r}`), type: "button", attr: { role: "tab", "aria-selected": String(r === range) } });
		ctx.owner.registerDomEvent(b, "click", () => {
			if (r === range) return;
			tgScroll = undefined;
			ctx.setView({ calRange: r });
		});
	}

	const right = head.createDiv({ cls: "tdt-cal-nav" });

	const move = (dir: 1 | -1) => {
		focus = range === "month" ? addMonths(focus!, dir) : addDays(focus!, dir * stepFor(range));
		if (range === "month") selected = focus;
		rerender();
	};
	const mk = (icon: string, label: string, fn: () => void, text?: string) => {
		const b = right.createEl("button", { cls: text ? "tdt-btn" : "clickable-icon", attr: { "aria-label": label, type: "button" } });
		if (text) b.setText(text);
		else setIcon(b, icon);
		ctx.owner.registerDomEvent(b, "click", fn);
	};
	mk("chevron-left", t("cal.prev"), () => move(-1));
	mk(
		"",
		t("cal.today"),
		() => {
			focus = ctx.todayS;
			selected = ctx.todayS;
			tgScroll = undefined;
			rerender();
		},
		t("cal.today"),
	);
	mk("chevron-right", t("cal.next"), () => move(1));
}

// ------------------------------------------------------------------ month

function renderMonth(
	wrap: HTMLElement,
	byDate: Map<string, Task[]>,
	deadlines: Map<string, Task[]>,
	ctx: UICtx,
	weekStart: number,
	rerender: () => void,
	find: (key: string) => Task | undefined,
): void {
	const monthFirst = focus!.slice(0, 8) + "01";
	const grid = wrap.createDiv({ cls: "tdt-cal-grid" });
	const fmt = new Intl.DateTimeFormat(locale(), { weekday: "short" });
	const first = startOfWeek(monthFirst, weekStart);
	for (let i = 0; i < 7; i++) grid.createDiv({ cls: "tdt-cal-dow", text: fmt.format(parseYmd(addDays(first, i))) });

	const month = monthFirst.slice(0, 7);
	const offset = (parseYmd(monthFirst).getDay() - weekStart + 7) % 7;
	const weeks = Math.ceil((offset + diffDays(addMonths(monthFirst, 1), monthFirst)) / 7);
	for (let i = 0; i < weeks * 7; i++) {
		const date = addDays(first, i);
		const cell = grid.createDiv({ cls: "tdt-cal-cell" });
		if (!date.startsWith(month)) cell.addClass("is-other");
		if (date === ctx.todayS) cell.addClass("is-today");
		if (date === selected) cell.addClass("is-selected");
		cell.createDiv({ cls: "tdt-cal-num", text: String(parseYmd(date).getDate()), attr: { "aria-hidden": "true" } });
		const list = byDate.get(date) ?? [];
		const dl = deadlines.get(date) ?? [];
		const entries = [...list.map((task) => ({ task, deadline: false })), ...dl.map((task) => ({ task, deadline: true }))];
		const chips = cell.createDiv({ cls: "tdt-cal-chips" });
		entries.slice(0, 3).forEach(({ task, deadline }) => {
			if (deadline) {
				const late = date < ctx.todayS;
				const c = chips.createDiv({
					cls: `tdt-cal-chip p${task.priority} is-deadline${late ? " is-overdue" : ""}`,
					attr: { "aria-label": `${t("task.deadline")}: ${task.title}` },
				});
				setIcon(c.createSpan({ cls: "tdt-ico" }), "target");
				c.createSpan({ cls: "tdt-cal-chip-text", text: task.title });
				ctx.owner.registerDomEvent(c, "click", (e) => {
					e.stopPropagation();
					ctx.openDetail(task);
				});
				return;
			}
			const c = chips.createDiv({ cls: `tdt-cal-chip p${task.priority}${task.done ? " is-done" : ""}`, text: task.title });
			c.draggable = true;
			ctx.owner.registerDomEvent(c, "click", (e) => {
				e.stopPropagation();
				ctx.openDetail(task);
			});
			ctx.owner.registerDomEvent(c, "dragstart", (e) => e.dataTransfer?.setData("text/tdt-task", task.key));
		});
		if (entries.length > 3) chips.createDiv({ cls: "tdt-cal-more", text: `+${entries.length - 3}` });
		const dots = cell.createDiv({ cls: "tdt-cal-dots" });
		entries.slice(0, 4).forEach(({ task, deadline }) => dots.createSpan({ cls: `tdt-dot p${task.priority}${deadline ? " is-deadline" : ""}` }));

		ctx.owner.registerDomEvent(cell, "click", () => {
			selected = date;
			if (!date.startsWith(month)) focus = date;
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
			void ctx.plugin.editor.run(() => ctx.plugin.editor.update(task, datePatch(task, date)));
		});
	}

	// agenda for the selected day (this is the mobile experience)
	const agenda = wrap.createDiv({ cls: "tdt-cal-agenda" });
	const day = agenda.createDiv({ cls: "tdt-group-head" });
	day.createSpan({
		cls: "tdt-group-title",
		text: new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(parseYmd(selected!)),
	});
	const dayTasks = byDate.get(selected!) ?? [];
	const dayDeadlines = deadlines.get(selected!) ?? [];
	day.createSpan({ cls: "tdt-group-count", text: String(dayTasks.length + dayDeadlines.length) });
	if (!dayTasks.length && !dayDeadlines.length) agenda.createDiv({ cls: "tdt-muted", text: t("cal.empty") });
	for (const task of dayTasks) renderRow(agenda, task, ctx);
	if (dayDeadlines.length) {
		const sub = agenda.createDiv({ cls: "tdt-agenda-sub" });
		setIcon(sub.createSpan({ cls: "tdt-ico" }), "target");
		sub.createSpan({ text: t("task.deadline") });
		for (const task of dayDeadlines) renderRow(agenda, task, ctx);
	}
	const add = agenda.createEl("button", { cls: "tdt-add-inline", type: "button" });
	setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
	add.createSpan({ text: t("addTask") });
	ctx.owner.registerDomEvent(add, "click", () => ctx.quickAdd({ due: selected }));
}

// -------------------------------------------------------------- time grid

interface Placed {
	task: Task;
	start: number;
	end: number;
	lane: number;
	lanes: number;
}

/** Greedy lane packing so overlapping events sit side by side. */
function layout(tasks: Task[]): Placed[] {
	const items = tasks
		.map((task) => {
			const start = toMin(task.time!);
			const dur = Math.max(SNAP_MIN, task.duration ?? DEFAULT_DURATION);
			return { task, start, end: Math.min(1440, start + dur), lane: 0, lanes: 1 } as Placed;
		})
		.sort((a, b) => a.start - b.start || b.end - a.end);

	let cluster: Placed[] = [];
	let clusterEnd = -1;
	let laneEnds: number[] = [];
	const flush = () => {
		for (const p of cluster) p.lanes = laneEnds.length || 1;
		cluster = [];
		laneEnds = [];
	};
	for (const p of items) {
		if (p.start >= clusterEnd) {
			flush();
			clusterEnd = -1;
		}
		let lane = laneEnds.findIndex((e) => e <= p.start);
		if (lane === -1) {
			lane = laneEnds.length;
			laneEnds.push(p.end);
		} else laneEnds[lane] = p.end;
		p.lane = lane;
		cluster.push(p);
		clusterEnd = Math.max(clusterEnd, p.end);
	}
	flush();
	return items;
}

function renderTimeGrid(
	wrap: HTMLElement,
	byDate: Map<string, Task[]>,
	deadlines: Map<string, Task[]>,
	ctx: UICtx,
	days: string[],
	find: (key: string) => Task | undefined,
): void {
	const ed = ctx.plugin.editor;
	const n = days.length;
	const scroller = wrap.createDiv({ cls: "tdt-tg-x" });
	const tg = scroller.createDiv({ cls: "tdt-tg" });
	tg.style.setProperty("--tdt-cols", String(n));
	tg.style.setProperty("--tdt-hour", `${HOUR_PX}px`);

	// day headers
	const head = tg.createDiv({ cls: "tdt-tg-row tdt-tg-head" });
	head.createDiv({ cls: "tdt-tg-gutter" });
	const dow = new Intl.DateTimeFormat(locale(), { weekday: "short" });
	for (const d of days) {
		const h = head.createDiv({ cls: `tdt-tg-dh${d === ctx.todayS ? " is-today" : ""}` });
		h.createSpan({ cls: "tdt-tg-dow", text: dow.format(parseYmd(d)) });
		h.createSpan({ cls: "tdt-tg-dnum", text: String(parseYmd(d).getDate()) });
	}

	// all-day row (tasks with a date but no time)
	const allday = tg.createDiv({ cls: "tdt-tg-row tdt-tg-allday" });
	allday.createDiv({ cls: "tdt-tg-gutter", text: t("cal.allday") });
	const dropOnDay = (cell: HTMLElement, date: string, withTime: (e: DragEvent) => string | null) => {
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
			const time = withTime(e);
			void ed.run(() => ed.update(task, { ...datePatch(task, date), time }));
		});
	};
	for (const d of days) {
		const cell = allday.createDiv({ cls: "tdt-tg-adcell" });
		for (const task of (byDate.get(d) ?? []).filter((x) => !x.time)) {
			const chip = cell.createDiv({ cls: `tdt-tg-adchip p${task.priority}${task.done ? " is-done" : ""}` });
			chip.draggable = true;
			const c = chip.createEl("button", { cls: `tdt-tg-check p${task.priority}${task.done ? " is-done" : ""}${task.isBlocked && !task.done ? " is-blocked" : ""}`, type: "button" });
			ctx.owner.registerDomEvent(c, "click", (e) => {
				e.stopPropagation();
				void toggleTask(ctx, task);
			});
			chip.createSpan({ cls: "tdt-tg-title", text: task.title });
			ctx.owner.registerDomEvent(chip, "click", () => ctx.openDetail(task));
			ctx.owner.registerDomEvent(chip, "dragstart", (e) => e.dataTransfer?.setData("text/tdt-task", task.key));
		}
		for (const task of deadlines.get(d) ?? []) {
			const late = d < ctx.todayS;
			const chip = cell.createDiv({
				cls: `tdt-tg-adchip p${task.priority} is-deadline${late ? " is-overdue" : ""}`,
				attr: { "aria-label": `${t("task.deadline")}: ${task.title}` },
			});
			setIcon(chip.createSpan({ cls: "tdt-ico" }), "target");
			chip.createSpan({ cls: "tdt-tg-title", text: task.title });
			ctx.owner.registerDomEvent(chip, "click", () => ctx.openDetail(task));
		}
		ctx.owner.registerDomEvent(cell, "dblclick", (e) => {
			if (e.target === cell) ctx.quickAdd({ due: d });
		});
		dropOnDay(cell, d, () => null);
	}

	// hour grid
	const scroll = tg.createDiv({ cls: "tdt-tg-scroll" });
	const body = scroll.createDiv({ cls: "tdt-tg-row tdt-tg-body" });
	const gutter = body.createDiv({ cls: "tdt-tg-gutter tdt-tg-hours" });
	const hourFmt = new Intl.DateTimeFormat(locale(), { hour: "numeric" });
	for (let h = 1; h < 24; h++) {
		const l = gutter.createDiv({ cls: "tdt-tg-hour", text: hourFmt.format(new Date(2000, 0, 1, h)) });
		l.style.top = `${h * HOUR_PX}px`;
	}

	const minutesAt = (col: HTMLElement, clientY: number, grab = 0) => {
		const y = clientY - col.getBoundingClientRect().top - grab;
		const m = Math.round(((y / HOUR_PX) * 60) / SNAP_MIN) * SNAP_MIN;
		return Math.max(0, Math.min(1440 - SNAP_MIN, m));
	};

	let nowEl: HTMLElement | undefined;
	let earliest = Infinity;
	for (const d of days) {
		const col = body.createDiv({ cls: `tdt-tg-col${d === ctx.todayS ? " is-today" : ""}` });
		col.style.height = `${24 * HOUR_PX}px`;
		const timed = (byDate.get(d) ?? []).filter((x) => !!x.time);
		for (const p of layout(timed)) {
			earliest = Math.min(earliest, p.start);
			const task = p.task;
			const ev = col.createDiv({ cls: `tdt-tg-ev p${task.priority}${task.done ? " is-done" : ""}${task.isBlocked && !task.done ? " is-blocked" : ""}` });
			ev.style.top = `${(p.start / 60) * HOUR_PX}px`;
			ev.style.height = `${Math.max(18, ((p.end - p.start) / 60) * HOUR_PX - 2)}px`;
			ev.style.left = `calc(${(p.lane / p.lanes) * 100}% + 1px)`;
			ev.style.width = `calc(${100 / p.lanes}% - 3px)`;
			ev.draggable = true;
			const top = ev.createDiv({ cls: "tdt-tg-ev-top" });
			const c = top.createEl("button", { cls: `tdt-tg-check p${task.priority}${task.done ? " is-done" : ""}`, type: "button" });
			ctx.owner.registerDomEvent(c, "click", (e) => {
				e.stopPropagation();
				void toggleTask(ctx, task);
			});
			top.createSpan({ cls: "tdt-tg-title", text: task.title });
			if (p.end - p.start >= 45) ev.createDiv({ cls: "tdt-tg-ev-time", text: `${fmtMin(p.start)}–${fmtMin(p.end % 1440 === 0 ? 1440 : p.end)}` });

			ctx.owner.registerDomEvent(ev, "click", () => ctx.openDetail(task));
			ctx.owner.registerDomEvent(ev, "dragstart", (e) => {
				e.dataTransfer?.setData("text/tdt-task", task.key);
				e.dataTransfer?.setData("text/tdt-grab", String(e.offsetY));
			});

			// resize handle (pointer events so it also works with touch)
			const handle = ev.createDiv({ cls: "tdt-tg-resize", attr: { "aria-label": "Resize" } });
			ctx.owner.registerDomEvent(handle, "pointerdown", (e) => {
				e.preventDefault();
				e.stopPropagation();
				handle.setPointerCapture(e.pointerId);
				ev.draggable = false;
				const startY = e.clientY;
				const startDur = p.end - p.start;
				let dur = startDur;
				const onMove = (m: PointerEvent) => {
					const raw = startDur + ((m.clientY - startY) / HOUR_PX) * 60;
					dur = Math.max(SNAP_MIN, Math.min(1440 - p.start, Math.round(raw / SNAP_MIN) * SNAP_MIN));
					ev.style.height = `${Math.max(18, (dur / 60) * HOUR_PX - 2)}px`;
				};
				const onUp = () => {
					handle.removeEventListener("pointermove", onMove);
					handle.removeEventListener("pointerup", onUp);
					handle.removeEventListener("pointercancel", onUp);
					ev.draggable = true;
					if (dur !== startDur) void ed.run(() => ed.update(task, { duration: dur }));
				};
				handle.addEventListener("pointermove", onMove);
				handle.addEventListener("pointerup", onUp);
				handle.addEventListener("pointercancel", onUp);
			});
			ctx.owner.registerDomEvent(handle, "click", (e) => e.stopPropagation());
		}

		ctx.owner.registerDomEvent(col, "dblclick", (e) => {
			if (e.target !== col) return;
			ctx.quickAdd({ due: d, time: fmtMin(minutesAt(col, e.clientY)) });
		});
		dropOnDay(col, d, (e) => {
			const grab = Number(e.dataTransfer?.getData("text/tdt-grab") ?? 0) || 0;
			return fmtMin(minutesAt(col, e.clientY, grab));
		});

		if (d === ctx.todayS) {
			nowEl = col.createDiv({ cls: "tdt-tg-now" });
		}
	}

	// "now" line, kept fresh without re-rendering
	window.clearInterval(nowTimer);
	nowTimer = undefined;
	if (nowEl) {
		const el = nowEl;
		const place = () => {
			if (!el.isConnected) {
				window.clearInterval(nowTimer);
				return;
			}
			const d = new Date();
			el.style.top = `${((d.getHours() * 60 + d.getMinutes()) / 60) * HOUR_PX}px`;
		};
		place();
		nowTimer = window.setInterval(place, 60_000);
	}

	// initial / remembered scroll position
	if (tgScroll !== undefined) scroll.scrollTop = tgScroll;
	else {
		const d = new Date();
		const anchor = nowEl ? d.getHours() * 60 + d.getMinutes() - 60 : Math.min(earliest === Infinity ? 8 * 60 : earliest - 30, 8 * 60);
		scroll.scrollTop = Math.max(0, (anchor / 60) * HOUR_PX);
		tgScroll = scroll.scrollTop;
	}
	ctx.owner.registerDomEvent(scroll, "scroll", () => (tgScroll = scroll.scrollTop));
}
