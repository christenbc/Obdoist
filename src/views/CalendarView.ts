import { setIcon } from "obsidian";
import { addDays, addMonths, diffDays, parseYmd, restBands, startOfWeek } from "../dates";
import { overdueTasks, sortTasks, taskDate } from "../filters";
import { datePatch, taskDeadline } from "../taskdates";
import { locale, t } from "../i18n";
import { renderInline } from "../inline";
import { plainTitle } from "../parentmatch";
import { navKey, showsAsInProgress, type CalRange, type Task } from "../model";
import type { CalendarFeed, ExtEvent } from "../ics";
import { packLanes } from "../extlayout";
import { ExtEventModal } from "./ExtEventModal";
import { createDaySwipe } from "./dayswipe";
import { renderOverdueTray } from "./OverdueTray";
import { applyToDragged, beginTaskDrag, droppedTasks, endTaskDrag, renderRow, toggleTask, type UICtx } from "./TaskRow";
import { targetElement } from "../dom";

const HOUR_PX = 48;
const SNAP_MIN = 15;
const DEFAULT_DURATION = 30;

let focus: string | undefined; // anchor date: month = its month, week/3days/day = visible range
let selected: string | undefined; // selected day (month agenda)
const tgScroll = new Map<string, { x: number; y: number }>(); // time-grid scroll of each screen
let nowTimer: number | undefined;
let weekFree = false; // a horizontal swipe moved the week by single days: it starts on the anchor day instead of the week start

/** One drawn day of the time grid: its header, all-day cell and hour column. */
interface DayCols {
	date: string;
	els: HTMLElement[];
}

/** The time grid on screen: what the horizontal swipe moves. Set on every draw. */
interface LiveGrid {
	wrap: HTMLElement;
	clip: HTMLElement; // the visible part of a row, to measure a day by
	scroll: HTMLElement;
	tracks: HTMLElement[]; // the rows' strips of days, which slide
	n: number; // days in view
	range: CalRange;
	anchor: string; // the first day in view when the swipe is at rest (offset 0)
	firstDay: () => string; // the first day drawn
	total: () => number; // days drawn
	fit: (anchor: string, offset: number) => void; // draws the days an offset needs, drops the ones far away
}
let live: LiveGrid | undefined;
let titleAt: ((first: string) => void) | undefined; // paints the header title for a grid whose first day in view is this one
let snapFrame: number | undefined;

/** Extra days drawn on each side of the time grid, so a swipe has something to reveal. */
const bufferFor = (n: number) => Math.max(3, n);

/** Slides the strips to `days` (fractions included) from the anchor day. */
function paintOffset(days: number): void {
	const g = live;
	if (!g) return;
	g.fit(g.anchor, days);
	const x = (-(diffDays(g.anchor, g.firstDay()) + days) / g.total()) * 100;
	for (const tr of g.tracks) tr.style.transform = `translateX(${x}%)`;
	titleAt?.(addDays(g.anchor, Math.round(days)));
}

/** The swipe is over: the days landed on a whole day, which becomes the new rest position. No redraw. */
function commitSwipe(days: number): void {
	swipe.reset();
	const g = live;
	if (!g || !g.wrap.isConnected) return;
	if (days !== 0) {
		g.anchor = addDays(g.anchor, days);
		focus = g.anchor;
		if (g.range === "week") weekFree = true;
	}
	paintOffset(0);
}

const swipe = createDaySwipe({
	width: () => (live ? live.clip.clientWidth / live.n : 0),
	move: paintOffset,
	settle: (from, to) => {
		const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
		if (to === from || reduce) return commitSwipe(to);
		const t0 = performance.now();
		const ms = 140;
		const step = (now: number) => {
			const p = Math.min(1, (now - t0) / ms);
			swipe.offset = from + (to - from) * (1 - (1 - p) ** 3);
			paintOffset(swipe.offset);
			if (p < 1) snapFrame = window.requestAnimationFrame(step);
			else {
				snapFrame = undefined;
				commitSwipe(to);
			}
		};
		snapFrame = window.requestAnimationFrame(step);
	},
	interrupt: () => {
		if (snapFrame !== undefined) window.cancelAnimationFrame(snapFrame);
		snapFrame = undefined;
	},
});
const allDayOpenOverride = new Map<string, boolean>(); // per-day choice for this session
let allDayOpenSetting: boolean | undefined;
let adOutside: ((e: MouseEvent) => void) | undefined; // closes a floating all-day list on an outside click

/**
 * Minute at which the grid opens: where the rest hours that start the day end. The rest hours stay
 * in the grid, just above it (scroll up to see them). 0 when there is no rest at the start of the day.
 */
function dayStartMinute(s: { shadeRest: boolean; restStart: number; restEnd: number }): number {
	if (!s.shadeRest) return 0;
	return restBands(s.restStart, s.restEnd).find((b) => b.start === 0)?.end ?? 0;
}

/** Drop per-day choices when the default itself changes, so the setting applies to every day. */
function syncAllDayDefault(open: boolean): void {
	if (allDayOpenSetting === open) return;
	allDayOpenSetting = open;
	allDayOpenOverride.clear();
}

const RANGES: CalRange[] = ["year", "month", "week", "3days", "day"];

function stepFor(range: CalRange): number {
	return range === "week" ? 7 : range === "3days" ? 3 : 1;
}

/** Moves the anchor one page: a year, a month, a week, 3 days or a day. */
function stepFocus(range: CalRange, dir: 1 | -1, days = stepFor(range)): void {
	focus = range === "year" ? addMonths(focus!, dir * 12) : range === "month" ? addMonths(focus!, dir) : addDays(focus!, dir * days);
	if (range === "month" || range === "year") selected = focus;
}

function visibleDays(range: CalRange, f: string, weekStart: number): string[] {
	if (range === "week") {
		const s = weekFree ? f : startOfWeek(f, weekStart);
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

function paintTitle(el: HTMLElement, task: Task, ctx: UICtx): void {
	renderInline(el, task.title || task.titleRaw || "—", ctx.app, task.path, ctx.owner, ctx.query);
}

/** Calendar with month grid and week / 3-day / day time grids. */
export function renderCalendar(parent: HTMLElement, tasks: Task[], ctx: UICtx, rerender: () => void): void {
	const weekStart = ctx.plugin.settings.weekStart;
	focus ??= ctx.todayS;
	selected ??= ctx.todayS;
	const range: CalRange = RANGES.includes(ctx.view.calRange) ? ctx.view.calRange : "month";

	// same order as the list: priority, date, name or manual, then the creation date breaks a tie
	const ordered = sortTasks(tasks, ctx.view);
	const byDate = new Map<string, Task[]>();
	for (const task of ordered) {
		const d = taskDate(task);
		if (!d) continue;
		let l = byDate.get(d);
		if (!l) byDate.set(d, (l = []));
		l.push(task);
	}
	// deadlines (📅 next to a ⏳ date) also show on their own day, as dashed markers
	const deadlines = new Map<string, Task[]>();
	for (const task of ordered) {
		const d = taskDeadline(task);
		if (!d || task.done || d === taskDate(task)) continue;
		let l = deadlines.get(d);
		if (!l) deadlines.set(d, (l = []));
		l.push(task);
	}
	parent.toggleClass("is-fill", range !== "month" && range !== "year"); // the time grid takes the pane's height, so it is the only scroll
	const wrap = parent.createDiv({ cls: `tdt-cal tdt-cal-${range}` });
	renderHeader(wrap, ctx, range, weekStart, rerender);
	if (range !== "year") renderOverdueTray(wrap, overdueTasks(tasks, ctx.todayS), ctx);
	const shown =
		range === "year"
			? [`${focus.slice(0, 4)}-01-01`, `${focus.slice(0, 4)}-12-31`]
			: range === "month"
				? monthGridDays(focus, weekStart)
				: visibleDays(range, focus, weekStart);
	const pad = range === "year" || range === "month" ? 0 : bufferFor(shown.length); // a time grid also draws days beyond the edges
	const ext = externalByDate(ctx, addDays(shown[0], -pad), addDays(shown[shown.length - 1], pad));
	// subscribed calendars: draw what is cached now, then once more if a download brought something new
	void ctx.plugin.ics.refresh().then((changed) => {
		if (changed && wrap.isConnected) rerender();
	});
	if (range === "year") renderYear(wrap, byDate, deadlines, ext, ctx, weekStart);
	else if (range === "month") renderMonth(wrap, byDate, deadlines, ext, ctx, weekStart, rerender);
	else renderTimeGrid(wrap, byDate, deadlines, ext, ctx, shown, range, rerender);
}

/** The days the month grid draws, other months' edge days included. */
function monthGridDays(f: string, weekStart: number): string[] {
	const monthFirst = f.slice(0, 8) + "01";
	const first = startOfWeek(monthFirst, weekStart);
	const offset = (parseYmd(monthFirst).getDay() - weekStart + 7) % 7;
	const weeks = Math.ceil((offset + diffDays(addMonths(monthFirst, 1), monthFirst)) / 7);
	return Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));
}

function externalByDate(ctx: UICtx, from: string, to: string): Map<string, ExtEvent[]> {
	const out = new Map<string, ExtEvent[]>();
	for (const ev of ctx.plugin.ics.eventsBetween(from, to)) {
		let l = out.get(ev.date);
		if (!l) out.set(ev.date, (l = []));
		l.push(ev);
	}
	return out;
}

const feedOf = (ctx: UICtx, id: string): CalendarFeed | undefined => ctx.plugin.settings.calendarFeeds.find((f) => f.id === id);

const extTime = (ev: ExtEvent) => (ev.allDay ? "" : fmtMin(ev.start));

function openExt(ctx: UICtx, ev: ExtEvent): void {
	new ExtEventModal(ctx.app, ev, feedOf(ctx, ev.feedId)).open();
}

/** A calendar-coloured marker. The colour comes from the feed, so the CSS only reads `--tdt-ext`. */
function tint(el: HTMLElement, ctx: UICtx, ev: ExtEvent): void {
	el.style.setProperty("--tdt-ext", feedOf(ctx, ev.feedId)?.color ?? "var(--text-muted)");
}

function renderHeader(wrap: HTMLElement, ctx: UICtx, range: CalRange, weekStart: number, rerender: () => void): void {
	const head = wrap.createDiv({ cls: "tdt-cal-head" });
	const loc = locale();
	let title: string;
	titleAt = undefined;
	if (range === "year") {
		title = String(parseYmd(focus!).getFullYear());
	} else if (range === "month") {
		title = new Intl.DateTimeFormat(loc, { month: "long", year: "numeric" }).format(parseYmd(focus!));
	} else {
		const n = visibleDays(range, focus!, weekStart).length;
		const paint = (first: string) => {
			const a = parseYmd(first);
			const b = parseYmd(addDays(first, n - 1));
			return n === 1
				? new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(a)
				: new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", year: "numeric" }).formatRange(a, b);
		};
		title = paint(visibleDays(range, focus!, weekStart)[0]);
		titleAt = (first) => titleEl.setText(paint(first));
	}
	const titleEl = head.createDiv({ cls: "tdt-cal-title", text: title });

	// range switcher: always visible (a native <select> got squeezed out on phones)
	const seg = head.createDiv({ cls: "tdt-cal-seg", attr: { role: "tablist", "aria-label": t("cal.range") } });
	for (const r of RANGES) {
		const b = seg.createEl("button", { cls: `tdt-cal-seg-btn${r === range ? " is-active" : ""}`, text: t(`cal.${r}`), type: "button", attr: { role: "tab", "aria-selected": String(r === range) } });
		ctx.owner.registerDomEvent(b, "click", () => {
			if (r === range) return;
			tgScroll.delete(navKey(ctx.nav));
			weekFree = false;
			ctx.setView({ calRange: r });
		});
	}

	const right = head.createDiv({ cls: "tdt-cal-nav" });

	const move = (dir: 1 | -1) => {
		stepFocus(range, dir);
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
			tgScroll.delete(navKey(ctx.nav));
			weekFree = false;
			rerender();
		},
		t("cal.today"),
	);
	mk("chevron-right", t("cal.next"), () => move(1));
}

// ------------------------------------------------------------------- year

/** Twelve small months. A day is shaded by how much is on it; a click opens it in the month view. */
function renderYear(
	wrap: HTMLElement,
	byDate: Map<string, Task[]>,
	deadlines: Map<string, Task[]>,
	ext: Map<string, ExtEvent[]>,
	ctx: UICtx,
	weekStart: number,
): void {
	const year = focus!.slice(0, 4);
	const loc = locale();
	const monthFmt = new Intl.DateTimeFormat(loc, { month: "long" });
	const dowFmt = new Intl.DateTimeFormat(loc, { weekday: "narrow" });
	const longFmt = new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
	const open = (date: string) => {
		focus = date;
		selected = date;
		ctx.setView({ calRange: "month" });
	};

	const grid = wrap.createDiv({ cls: "tdt-yr" });
	for (let m = 1; m <= 12; m++) {
		const monthFirst = `${year}-${String(m).padStart(2, "0")}-01`;
		const box = grid.createDiv({ cls: `tdt-yr-month${monthFirst.slice(0, 7) === ctx.todayS.slice(0, 7) ? " is-current" : ""}` });
		const title = box.createEl("button", { cls: "tdt-yr-title", text: monthFmt.format(parseYmd(monthFirst)), type: "button" });
		ctx.owner.registerDomEvent(title, "click", () => open(monthFirst));

		const days = box.createDiv({ cls: "tdt-yr-days" });
		const start = startOfWeek(monthFirst, weekStart);
		for (let i = 0; i < 7; i++) days.createDiv({ cls: "tdt-yr-dow", text: dowFmt.format(parseYmd(addDays(start, i))), attr: { "aria-hidden": "true" } });
		const offset = (parseYmd(monthFirst).getDay() - weekStart + 7) % 7;
		const length = diffDays(addMonths(monthFirst, 1), monthFirst);
		for (let i = 0; i < offset; i++) days.createDiv({ cls: "tdt-yr-day is-blank" });
		for (let d = 1; d <= length; d++) {
			const date = `${monthFirst.slice(0, 8)}${String(d).padStart(2, "0")}`;
			const tasks = (byDate.get(date) ?? []).filter((x) => !x.done && !x.cancelled).length;
			const count = tasks + (deadlines.get(date)?.length ?? 0) + (ext.get(date)?.length ?? 0);
			const level = count === 0 ? 0 : count <= 1 ? 1 : count <= 3 ? 2 : count <= 5 ? 3 : 4;
			const cell = days.createEl("button", {
				cls: `tdt-yr-day l${level}${date === ctx.todayS ? " is-today" : ""}`,
				text: String(d),
				type: "button",
				attr: { "aria-label": count ? `${longFmt.format(parseYmd(date))}: ${count}` : longFmt.format(parseYmd(date)) },
			});
			ctx.owner.registerDomEvent(cell, "click", () => open(date));
		}
	}
}

// ------------------------------------------------------------------ month

function renderMonth(
	wrap: HTMLElement,
	byDate: Map<string, Task[]>,
	deadlines: Map<string, Task[]>,
	ext: Map<string, ExtEvent[]>,
	ctx: UICtx,
	weekStart: number,
	rerender: () => void,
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
					attr: { "aria-label": `${t("task.deadline")}: ${plainTitle(task.title)}` },
				});
				setIcon(c.createSpan({ cls: "tdt-ico" }), "target");
				const label = c.createSpan({ cls: "tdt-cal-chip-text" });
				paintTitle(label, task, ctx);
				ctx.owner.registerDomEvent(c, "click", (e) => {
					e.stopPropagation();
					ctx.openDetail(task);
				});
				return;
			}
			const c = chips.createDiv({ cls: `tdt-cal-chip p${task.priority}${task.done ? " is-done" : ""}${task.cancelled ? " is-cancelled" : ""}` });
			paintTitle(c, task, ctx);
			c.draggable = true;
			ctx.owner.registerDomEvent(c, "click", (e) => {
				e.stopPropagation();
				ctx.openDetail(task);
			});
			ctx.owner.registerDomEvent(c, "dragstart", (e) => beginTaskDrag(ctx, task, c, e));
			ctx.owner.registerDomEvent(c, "dragend", () => endTaskDrag());
		});
		const extList = ext.get(date) ?? [];
		extList.slice(0, Math.max(0, 3 - entries.length)).forEach((ev) => {
			const c = chips.createDiv({ cls: "tdt-cal-chip tdt-cal-ext", attr: { "aria-label": ev.title } });
			tint(c, ctx, ev);
			c.createSpan({ cls: "tdt-cal-chip-text", text: ev.allDay ? ev.title : `${extTime(ev)} ${ev.title}` });
			ctx.owner.registerDomEvent(c, "click", (e) => {
				e.stopPropagation();
				openExt(ctx, ev);
			});
		});
		if (entries.length + extList.length > 3) chips.createDiv({ cls: "tdt-cal-more", text: `+${entries.length + extList.length - 3}` });
		const dots = cell.createDiv({ cls: "tdt-cal-dots" });
		entries.slice(0, 4).forEach(({ task, deadline }) => dots.createSpan({ cls: `tdt-dot p${task.priority}${deadline ? " is-deadline" : ""}` }));
		extList.slice(0, Math.max(0, 4 - entries.length)).forEach((ev) => {
			const dot = dots.createSpan({ cls: "tdt-dot tdt-dot-ext" });
			tint(dot, ctx, ev);
		});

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
			const tasks = droppedTasks(ctx, e.dataTransfer?.getData("text/tdt-task"));
			if (!tasks.length) return;
			e.preventDefault();
			const ed = ctx.plugin.editor;
			void applyToDragged(ed, tasks, (t) => ed.update(t, datePatch(t, date)));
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
	const dayExt = ext.get(selected!) ?? [];
	day.createSpan({ cls: "tdt-group-count", text: String(dayTasks.length + dayDeadlines.length + dayExt.length) });
	if (!dayTasks.length && !dayDeadlines.length && !dayExt.length) agenda.createDiv({ cls: "tdt-muted", text: t("cal.empty") });
	for (const task of dayTasks) renderRow(agenda, task, ctx);
	if (dayDeadlines.length) {
		const sub = agenda.createDiv({ cls: "tdt-agenda-sub" });
		setIcon(sub.createSpan({ cls: "tdt-ico" }), "target");
		sub.createSpan({ text: t("task.deadline") });
		for (const task of dayDeadlines) renderRow(agenda, task, ctx);
	}
	if (dayExt.length) {
		const sub = agenda.createDiv({ cls: "tdt-agenda-sub" });
		setIcon(sub.createSpan({ cls: "tdt-ico" }), "calendar-days");
		sub.createSpan({ text: t("cal.ext.title") });
		for (const ev of dayExt) {
			const row = agenda.createDiv({ cls: "tdt-ext-row", attr: { role: "button", tabindex: "0" } });
			tint(row, ctx, ev);
			row.createSpan({ cls: "tdt-ext-dot" });
			row.createSpan({ cls: "tdt-ext-time", text: ev.allDay ? t("cal.allday") : `${fmtMin(ev.start)}–${fmtMin(ev.end >= 1440 ? 1440 : ev.end)}` });
			row.createSpan({ cls: "tdt-ext-title", text: ev.title });
			ctx.owner.registerDomEvent(row, "click", () => openExt(ctx, ev));
			ctx.owner.registerDomEvent(row, "keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					openExt(ctx, ev);
				}
			});
		}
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
			return { task, start, end: Math.min(1440, start + dur), lane: 0, lanes: 1 };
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
	ext: Map<string, ExtEvent[]>,
	ctx: UICtx,
	days: string[],
	range: CalRange,
	rerender: () => void,
): void {
	const ed = ctx.plugin.editor;
	syncAllDayDefault(ctx.plugin.settings.allDayOpen);
	const n = days.length;
	const scroller = wrap.createDiv({ cls: "tdt-tg-x" });
	const tg = scroller.createDiv({ cls: "tdt-tg" });
	const buffer = bufferFor(n);
	const strip = (row: HTMLElement) => row.createDiv({ cls: "tdt-tg-clip" }).createDiv({ cls: "tdt-tg-track" });
	tg.style.setProperty("--tdt-cols", String(n));
	tg.style.setProperty("--tdt-hour", `${HOUR_PX}px`);

	// day headers
	const head = tg.createDiv({ cls: "tdt-tg-row tdt-tg-head" });
	head.createDiv({ cls: "tdt-tg-gutter" });
	const headTrack = strip(head);
	const dow = new Intl.DateTimeFormat(locale(), { weekday: "short" });

	// all-day row (tasks with a date but no time)
	const allday = tg.createDiv({ cls: "tdt-tg-row tdt-tg-allday" });
	allday.createDiv({ cls: "tdt-tg-gutter", text: t("cal.allday") });
	const adTrack = strip(allday);
	const dropOnDay = (cell: HTMLElement, date: string, withTime: (e: DragEvent) => string | null) => {
		ctx.owner.registerDomEvent(cell, "dragover", (e) => {
			if (!e.dataTransfer?.types.includes("text/tdt-task")) return;
			e.preventDefault();
			cell.addClass("is-drop");
		});
		ctx.owner.registerDomEvent(cell, "dragleave", () => cell.removeClass("is-drop"));
		ctx.owner.registerDomEvent(cell, "drop", (e) => {
			cell.removeClass("is-drop");
			const tasks = droppedTasks(ctx, e.dataTransfer?.getData("text/tdt-task"));
			if (!tasks.length) return;
			e.preventDefault();
			const time = withTime(e);
			void applyToDragged(ed, tasks, (t) => ed.update(t, { ...datePatch(t, date), time }));
		});
	};
	const renderAllDayEntry = (parent: HTMLElement, task: Task, date: string, deadline: boolean): HTMLElement => {
		if (deadline) {
			const late = date < ctx.todayS;
			const chip = parent.createDiv({
				cls: `tdt-tg-adchip p${task.priority} is-deadline${late ? " is-overdue" : ""}`,
				attr: { "aria-label": `${t("task.deadline")}: ${plainTitle(task.title)}` },
			});
			setIcon(chip.createSpan({ cls: "tdt-ico" }), "target");
			paintTitle(chip.createSpan({ cls: "tdt-tg-title" }), task, ctx);
			ctx.owner.registerDomEvent(chip, "click", () => ctx.openDetail(task));
			return chip;
		}
		const chip = parent.createDiv({ cls: `tdt-tg-adchip p${task.priority}${task.done ? " is-done" : ""}${task.cancelled ? " is-cancelled" : ""}` });
		chip.draggable = true;
		const c = chip.createEl("button", { cls: `tdt-tg-check p${task.priority}${task.done ? " is-done" : ""}${task.cancelled ? " is-cancelled" : ""}${task.isBlocked && !task.done ? " is-blocked" : ""}${showsAsInProgress(task) ? " is-in-progress" : ""}`, type: "button" });
		ctx.owner.registerDomEvent(c, "click", (e) => {
			e.stopPropagation();
			void toggleTask(ctx, task);
		});
		paintTitle(chip.createSpan({ cls: "tdt-tg-title" }), task, ctx);
		ctx.owner.registerDomEvent(chip, "click", () => ctx.openDetail(task));
		ctx.owner.registerDomEvent(chip, "dragstart", (e) => beginTaskDrag(ctx, task, chip, e));
		ctx.owner.registerDomEvent(chip, "dragend", () => endTaskDrag());
		return chip;
	};
	const renderAllDayExt = (parent: HTMLElement, ev: ExtEvent): HTMLElement => {
		const chip = parent.createDiv({ cls: "tdt-tg-adchip tdt-tg-adext", attr: { role: "button" } });
		tint(chip, ctx, ev);
		chip.createSpan({ cls: "tdt-ext-dot" });
		chip.createSpan({ cls: "tdt-tg-title", text: ev.title });
		ctx.owner.registerDomEvent(chip, "click", () => openExt(ctx, ev));
		return chip;
	};
	// Opening "+N" floats the full list over the grid (no extra scroll, the grid keeps its size).
	// With "expanded by default" the list grows inside the row instead, capped so the grid stays usable.
	const inlineOpen = ctx.plugin.settings.allDayOpen;
	allday.toggleClass("is-inline", inlineOpen);
	const closers: Array<() => void> = [];
	const pendingOpen: Array<() => void> = [];
	let ready = false; // the first days are in: days drawn from now on open their lists on the next frame

	// hour grid (the whole day, rest hours shaded)
	const scroll = tg.createDiv({ cls: "tdt-tg-scroll" });
	const body = scroll.createDiv({ cls: "tdt-tg-row tdt-tg-body" });
	const gutter = body.createDiv({ cls: "tdt-tg-gutter tdt-tg-hours" });
	const bodyTrack = strip(body);
	const bands = ctx.plugin.settings.shadeRest ? restBands(ctx.plugin.settings.restStart, ctx.plugin.settings.restEnd) : [];
	const paintRest = (parent: HTMLElement) => {
		for (const band of bands) {
			const shade = parent.createDiv({ cls: "tdt-tg-rest", attr: { "aria-hidden": "true" } });
			shade.style.top = `${(band.start / 60) * HOUR_PX}px`;
			shade.style.height = `${((band.end - band.start) / 60) * HOUR_PX}px`;
		}
	};
	paintRest(gutter);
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

	const nowTop = () => {
		const d = new Date();
		return `${((d.getHours() * 60 + d.getMinutes()) / 60) * HOUR_PX}px`;
	};

	let earliest = Infinity;
	let todayShown = false; // today is one of the days in view, not just one of the extra ones

	/** One day: its header, its all-day cell and its hour column. They go before or after the days drawn so far. */
	const drawDay = (d: string, before: boolean): DayCols => {
		const inView = days.includes(d);
		const h = headTrack.createDiv({ cls: `tdt-tg-dh${d === ctx.todayS ? " is-today" : ""}` });
		h.createSpan({ cls: "tdt-tg-dow", text: dow.format(parseYmd(d)) });
		h.createSpan({ cls: "tdt-tg-dnum", text: String(parseYmd(d).getDate()) });

		const entries: Array<(parent: HTMLElement) => HTMLElement> = [
			...(byDate.get(d) ?? []).filter((x) => !x.time).map((task) => (parent: HTMLElement) => renderAllDayEntry(parent, task, d, false)),
			...(deadlines.get(d) ?? []).map((task) => (parent: HTMLElement) => renderAllDayEntry(parent, task, d, true)),
			...(ext.get(d) ?? []).filter((ev) => ev.allDay).map((ev) => (parent: HTMLElement) => renderAllDayExt(parent, ev)),
		];
		const limit = ctx.plugin.settings.allDayLimit;
		const wantsOpen = entries.length > limit && (allDayOpenOverride.get(d) ?? inlineOpen);
		const cell = adTrack.createDiv({ cls: `tdt-tg-adcell${inlineOpen ? "" : " is-floating"}` });
		const box = cell.createDiv({ cls: "tdt-tg-adbox" });
		const list = box.createDiv({ cls: "tdt-tg-adlist" });
		entries.forEach((draw, i) => {
			const chip = draw(list);
			if (i >= limit) chip.addClass("is-extra");
		});
		if (entries.length > limit) {
			const extra = entries.length - limit;
			const more = box.createEl("button", {
				cls: "tdt-tg-more",
				type: "button",
				text: t("cal.more", extra),
				attr: { "aria-expanded": "false", "aria-label": t("cal.moreLabel", extra) },
			});
			const setOpen = (next: boolean) => {
				// the floating list leaves the flow: keep the cell as tall as it was closed so the row does not collapse
				if (!inlineOpen) cell.style.minHeight = next ? `${cell.offsetHeight}px` : "";
				cell.toggleClass("is-open", next);
				more.setText(next ? t("cal.less") : t("cal.more", extra));
				more.setAttr("aria-expanded", String(next));
				more.setAttr("aria-label", next ? t("cal.less") : t("cal.moreLabel", extra));
			};
			ctx.owner.registerDomEvent(more, "click", (e) => {
				e.stopPropagation();
				const next = !cell.hasClass("is-open");
				setOpen(next);
				allDayOpenOverride.set(d, next);
			});
			closers.push(() => {
				if (!cell.hasClass("is-open")) return;
				setOpen(false);
				allDayOpenOverride.set(d, false);
			});
			if (wantsOpen) {
				if (inlineOpen) setOpen(true);
				else if (ready) window.requestAnimationFrame(() => cell.isConnected && setOpen(true));
				else pendingOpen.push(() => setOpen(true)); // needs layout to measure the closed height
			}
		}
		ctx.owner.registerDomEvent(cell, "dblclick", (e) => {
			const el = e.target as HTMLElement;
			if (el === cell || el === box || el === list) ctx.quickAdd({ due: d });
		});
		dropOnDay(cell, d, () => null);

		const col = bodyTrack.createDiv({ cls: `tdt-tg-col${d === ctx.todayS ? " is-today" : ""}` });
		col.style.height = `${24 * HOUR_PX}px`;
		paintRest(col);
		// subscribed calendars sit under the tasks, translucent, read only
		const outside = (ext.get(d) ?? []).filter((ev) => !ev.allDay).map((ev) => ({ ev, start: ev.start, end: Math.max(ev.end, ev.start + SNAP_MIN) }));
		for (const p of packLanes(outside)) {
			const block = col.createDiv({ cls: "tdt-tg-ext", attr: { role: "button", "aria-label": p.ev.title } });
			tint(block, ctx, p.ev);
			block.style.top = `${(p.start / 60) * HOUR_PX}px`;
			block.style.height = `${Math.max(16, ((Math.min(1440, p.end) - p.start) / 60) * HOUR_PX - 2)}px`;
			block.style.left = `calc(${(p.lane / p.lanes) * 100}% + 1px)`;
			block.style.width = `calc(${100 / p.lanes}% - 3px)`;
			block.createDiv({ cls: "tdt-tg-ext-title", text: p.ev.title });
			if (p.end - p.start >= 45) block.createDiv({ cls: "tdt-tg-ev-time", text: `${fmtMin(p.start)}–${fmtMin(p.ev.end >= 1440 ? 1440 : p.ev.end)}` });
			ctx.owner.registerDomEvent(block, "click", () => openExt(ctx, p.ev));
			ctx.owner.registerDomEvent(block, "dblclick", (e) => {
				e.stopPropagation();
				ctx.quickAdd({ due: d, time: fmtMin(minutesAt(col, e.clientY)) });
			});
		}
		const timed = (byDate.get(d) ?? []).filter((x) => !!x.time);
		for (const p of layout(timed)) {
			if (inView) earliest = Math.min(earliest, p.start);
			const task = p.task;
			const ev = col.createDiv({ cls: `tdt-tg-ev p${task.priority}${task.done ? " is-done" : ""}${task.cancelled ? " is-cancelled" : ""}${task.isBlocked && !task.done ? " is-blocked" : ""}` });
			ev.style.top = `${(p.start / 60) * HOUR_PX}px`;
			ev.style.height = `${Math.max(18, ((p.end - p.start) / 60) * HOUR_PX - 2)}px`;
			ev.style.left = `calc(${(p.lane / p.lanes) * 100}% + 1px)`;
			ev.style.width = `calc(${100 / p.lanes}% - 3px)`;
			ev.draggable = true;
			const top = ev.createDiv({ cls: "tdt-tg-ev-top" });
			const c = top.createEl("button", { cls: `tdt-tg-check p${task.priority}${task.done ? " is-done" : ""}${task.cancelled ? " is-cancelled" : ""}${showsAsInProgress(task) ? " is-in-progress" : ""}`, type: "button" });
			ctx.owner.registerDomEvent(c, "click", (e) => {
				e.stopPropagation();
				void toggleTask(ctx, task);
			});
			paintTitle(top.createSpan({ cls: "tdt-tg-title" }), task, ctx);
			if (p.end - p.start >= 45) ev.createDiv({ cls: "tdt-tg-ev-time", text: `${fmtMin(p.start)}–${fmtMin(p.end % 1440 === 0 ? 1440 : p.end)}` });

			ctx.owner.registerDomEvent(ev, "click", () => ctx.openDetail(task));
			ctx.owner.registerDomEvent(ev, "dragstart", (e) => {
				beginTaskDrag(ctx, task, ev, e);
				e.dataTransfer?.setData("text/tdt-grab", String(e.offsetY));
			});
			ctx.owner.registerDomEvent(ev, "dragend", () => endTaskDrag());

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
			col.createDiv({ cls: "tdt-tg-now" }).style.top = nowTop();
			if (inView) todayShown = true;
		}
		if (before) {
			headTrack.prepend(h);
			adTrack.prepend(cell);
			bodyTrack.prepend(col);
		}
		return { date: d, els: [h, cell, col] };
	};

	// The days drawn: the ones in view and a few more on each side. A swipe slides the strips over them, and
	// draws / drops days at the ends as it goes, so the grid never has to be redrawn (nothing under the cursor is replaced).
	const cols: DayCols[] = [];
	for (let i = -buffer; i < n + buffer; i++) cols.push(drawDay(addDays(days[0], i), false));
	ready = true;
	const fit = (anchor: string, pos: number) => {
		const lo = addDays(anchor, Math.floor(pos) - buffer);
		const hi = addDays(anchor, Math.ceil(pos) + n - 1 + buffer);
		const firstDay = cols[0].date;
		const lastDay = cols[cols.length - 1].date;
		const fill = (from: string, to: string) => {
			for (const [date, list] of externalByDate(ctx, from, to)) ext.set(date, list);
		};
		if (lo < firstDay) {
			fill(lo, addDays(firstDay, -1));
			while (cols[0].date > lo) cols.unshift(drawDay(addDays(cols[0].date, -1), true));
		}
		if (hi > lastDay) {
			fill(addDays(lastDay, 1), hi);
			while (cols[cols.length - 1].date < hi) cols.push(drawDay(addDays(cols[cols.length - 1].date, 1), false));
		}
		const keepLo = addDays(lo, -buffer);
		const keepHi = addDays(hi, buffer);
		while (cols[0].date < keepLo) for (const el of cols.shift()!.els) el.remove();
		while (cols[cols.length - 1].date > keepHi) for (const el of cols.pop()!.els) el.remove();
		tg.style.setProperty("--tdt-total", String(cols.length));
	};
	tg.style.setProperty("--tdt-total", String(cols.length));
	if (pendingOpen.length) {
		window.requestAnimationFrame(() => {
			if (wrap.isConnected) for (const open of pendingOpen) open();
		});
	}
	if (adOutside) document.removeEventListener("click", adOutside);
	adOutside = undefined;
	if (!inlineOpen) {
		const onOutside = (e: MouseEvent) => {
			if (!wrap.isConnected) {
				document.removeEventListener("click", onOutside);
				if (adOutside === onOutside) adOutside = undefined;
				return;
			}
			if ((e.target as HTMLElement | null)?.closest(".tdt-tg-adcell.is-open")) return;
			for (const close of closers) close();
		};
		adOutside = onOutside;
		document.addEventListener("click", onOutside);
	}

	// "now" line, kept fresh without re-rendering
	window.clearInterval(nowTimer);
	nowTimer = window.setInterval(() => {
		if (!tg.isConnected) {
			window.clearInterval(nowTimer);
			return;
		}
		const top = nowTop();
		tg.querySelectorAll<HTMLElement>(".tdt-tg-now").forEach((el) => (el.style.top = top));
	}, 60_000);

	// Initial / remembered scroll position (per screen, so back/forward keeps the hour you left).
	// New screens open where the rest hours end (or at the first task if it is earlier); the rest hours
	// stay above, one scroll up. Today scrolls down only if "now" would be off screen.
	const dayStart = dayStartMinute(ctx.plugin.settings);
	const key = navKey(ctx.nav);
	const remembered = tgScroll.get(key);
	const remember = () => tgScroll.set(key, { x: scroller.scrollLeft, y: scroll.scrollTop });
	const applyScroll = () => {
		if (remembered) {
			scroll.scrollTop = remembered.y;
			scroller.scrollLeft = remembered.x;
		} else {
			const d = new Date();
			const nowMin = d.getHours() * 60 + d.getMinutes();
			const visibleMin = (scroll.clientHeight / HOUR_PX) * 60;
			const top = Math.max(0, Math.min(dayStart, earliest - 30));
			const anchor = todayShown && nowMin > top + visibleMin - 60 ? nowMin - 60 : top;
			scroll.scrollTop = Math.max(0, (anchor / 60) * HOUR_PX);
		}
		remember();
	};
	if (scroll.clientHeight > 0) applyScroll();
	else {
		// not laid out yet (hidden tab): scrolling now would do nothing and remember a wrong 0
		const ro = new ResizeObserver(() => {
			if (!scroll.isConnected) return ro.disconnect();
			if (scroll.clientHeight === 0) return;
			ro.disconnect();
			applyScroll();
		});
		ro.observe(scroll);
	}
	ctx.owner.registerDomEvent(scroll, "scroll", remember);
	ctx.owner.registerDomEvent(scroller, "scroll", remember);

	// Horizontal scroll (trackpad swipe) drags through the days as it happens, and lands on a whole day when it ends.
	live = {
		wrap,
		clip: headTrack.parentElement!,
		scroll,
		tracks: [headTrack, adTrack, bodyTrack],
		n,
		range,
		anchor: days[0],
		firstDay: () => cols[0].date,
		total: () => cols.length,
		fit,
	};
	paintOffset(swipe.offset);

	// A finger on a touch screen drags the same way. A grid wider than the pane (a week on a phone) first scrolls
	// sideways under the finger; once that reaches its edge, the rest of the drag pages through the days.
	let touch: { x: number; y: number; lastX: number; lastT: number; v: number; claimed: boolean } | undefined;
	ctx.owner.registerDomEvent(
		scroller,
		"touchstart",
		(e: TouchEvent) => {
			touch = undefined;
			if (e.touches.length !== 1) return;
			const target = targetElement(e.target);
			if (!target || target.closest(".tdt-tg-resize, input, textarea, select, [contenteditable='true']")) return;
			const f = e.touches[0];
			touch = { x: f.clientX, y: f.clientY, lastX: f.clientX, lastT: e.timeStamp, v: 0, claimed: false };
		},
		{ passive: true },
	);
	ctx.owner.registerDomEvent(
		scroller,
		"touchmove",
		(e: TouchEvent) => {
			if (!touch) return;
			if (e.touches.length !== 1 || (!touch.claimed && e.defaultPrevented)) {
				if (touch.claimed) swipe.release(0);
				touch = undefined; // a second finger, or a long-press drag took over
				return;
			}
			const f = e.touches[0];
			if (!touch.claimed) {
				const dx = f.clientX - touch.x;
				const dy = f.clientY - touch.y;
				if (Math.hypot(dx, dy) < 6) return;
				if (Math.abs(dx) < Math.abs(dy) * 1.2) {
					touch = undefined; // vertical: the hour grid scrolls
					return;
				}
				touch.claimed = true;
				swipe.begin();
				touch.lastX = touch.x; // the first few px count too
			}
			e.preventDefault();
			e.stopPropagation(); // Obsidian's own sideways swipe (the sidebars) and the drawer must not see it
			const step = touch.lastX - f.clientX; // the finger going left moves the grid towards the future
			const dt = Math.max(1, e.timeStamp - touch.lastT);
			touch.v = 0.7 * touch.v + 0.3 * ((step / dt) * 1000);
			dragGrid(step);
			touch.lastX = f.clientX;
			touch.lastT = e.timeStamp;
		},
		{ passive: false },
	);
	const lift = (e: TouchEvent) => {
		const t = touch;
		touch = undefined;
		if (!t?.claimed) return;
		const v = e.timeStamp - t.lastT > 80 ? 0 : t.v; // paused before lifting: no flick
		if (swipe.offset !== 0) return swipe.release(v);
		swipe.release(0); // not paged: it was only scrolling sideways, which glides on a little
		const max = scroller.scrollWidth - scroller.clientWidth;
		if (max > 1 && Math.abs(v) > 100) scroller.scrollTo({ left: Math.max(0, Math.min(max, scroller.scrollLeft + v * 0.18)), behavior: "smooth" });
	};
	/** A finger moved `px` towards the future (positive) or the past: the wider-than-pane grid scrolls first, the days page after. */
	const dragGrid = (px: number) => {
		let rest = px;
		const w = swipe.width();
		if (swipe.offset !== 0 && w > 0) {
			// already paged: carry on, or undo it, before the grid scrolls again
			const use = swipe.offset * rest < 0 ? Math.sign(rest) * Math.min(Math.abs(rest), Math.abs(swipe.offset) * w) : rest;
			swipe.dragBy(use);
			rest -= use;
		}
		if (rest === 0) return;
		const max = scroller.scrollWidth - scroller.clientWidth;
		const next = Math.max(0, Math.min(Math.max(0, max), scroller.scrollLeft + rest));
		rest -= next - scroller.scrollLeft;
		scroller.scrollLeft = next;
		if (Math.abs(rest) > 0.01) swipe.dragBy(rest);
	};
	ctx.owner.registerDomEvent(scroller, "touchend", lift, { passive: true });
	ctx.owner.registerDomEvent(scroller, "touchcancel", lift, { passive: true });

	ctx.owner.registerDomEvent(
		scroller,
		"wheel",
		(e: WheelEvent) => {
			if (e.ctrlKey || e.metaKey) return; // pinch-zoom and shortcuts are not ours
			if (swipe.handle(e.deltaX, e.deltaY, e.timeStamp)) e.preventDefault();
		},
		{ passive: false },
	);
}
