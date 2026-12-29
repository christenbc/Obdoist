import { matchesSearch } from "../query";
import { appendHighlighted } from "../inline";
import { setIcon } from "obsidian";
import { addDays, startOfWeek } from "../dates";
import { filterHabits, flexProgress, groupHabits, habitDays, habitSection, habitStats, rateSeries, sortHabits, summarize, type DayState, type HabitDay, type HabitListRow, type HabitSection, type HabitStats, type HabitsLayout } from "../habits";
import { scheduleAt, scheduleText, type HabitLog, type HabitState } from "../habitlog";
import { locale, t } from "../i18n";
import { plainTitle } from "../parentmatch";
import { openHabitDayMenu } from "./HabitDayMenu";
import { dayLabel, percent, streakText } from "./habitText";

export interface HabitsInput {
	logs: HabitLog[];
	today: string;
	weekStart: number;
	/** the habit shown in detail, or null for the overview */
	open: string | null;
	/** what the header's search field says: narrows the overview */
	query?: string;
	setOpen(id: string | null): void;
	/** mark a day of a habit: done, skipped, or cleared. Today goes through the task when it is due. */
	setDay(id: string, date: string, state: HabitState | null): void;
	/** the goal the habit is aligned to, when it has one */
	goalOf?(log: HabitLog): string | undefined;
	/** open the project or goal named under the habit */
	openProject?: (name: string) => void;
	openGoal?: (name: string) => void;
	/** the recurring task that writes a log, when one still exists */
	taskOf(id: string): HabitTaskLink | undefined;
	/** delete the log of a habit whose recurring task is gone */
	deleteHabit?(id: string): void;
	/** week columns, or one horizontal line of day cells */
	layout: HabitsLayout;
}

/** The task a habit log belongs to. Opening it shows that task. */
export interface HabitTaskLink {
	title: string;
	/** rule text after 🔁 */
	recurrence?: string;
	/** 🎯 count for a flexible habit */
	target?: number;
	/** it is open and still repeats */
	live: boolean;
	/** the day it is planned for */
	date?: string;
	/** names of the unfinished tasks it waits for */
	blockedBy?: string;
	open(): void;
}

/** Horizontal scroll of the open heatmap, kept across redraws of that same habit and layout. */
let heatScroll: { id: string; mode: HabitsLayout["mode"]; x: number } | undefined;
/** Day whose menu was just used: the redraw that follows gives it the focus back. */
let lastDay: { id: string; date: string } | undefined;

function cell(parent: HTMLElement, day: HabitDay, todayS: string): HTMLElement {
	const future = day.date > todayS;
	const blank = future || day.state === "before";
	const c = parent.createSpan({ cls: `tdt-heat-cell ${future ? "is-future" : `is-${day.state}`}${day.date === todayS ? " is-today" : ""}` });
	const label = dayLabel(day.date, todayS);
	c.setAttr("title", blank ? label : `${label} · ${t(`habits.state.${day.state}`)}`);
	return c;
}

/** The colours that appear in what was drawn, in words. */
function legend(parent: HTMLElement, drawn: Iterable<HabitDay>, todayS: string): void {
	const seen = new Set<DayState>();
	for (const day of drawn) if (day.date <= todayS) seen.add(day.state);
	const el = parent.createDiv({ cls: "tdt-heat-legend" });
	for (const s of ["done", "moved", "extra", "skip", "missed", "scheduled", "off"] as DayState[]) {
		if (!seen.has(s)) continue;
		const i = el.createSpan({ cls: "tdt-heat-key" });
		i.createSpan({ cls: `tdt-heat-cell is-${s}` });
		i.createSpan({ text: t(`habits.state.${s}`) });
	}
}

/** The circle that marks today, the same as the one of the task. */
function checkToday(parent: HTMLElement, log: HabitLog, input: HabitsInput): HTMLElement {
	const done = log.entries.get(input.today) === "done";
	const blocked = done ? undefined : input.taskOf(log.id)?.blockedBy;
	const name = plainTitle(log.title) || log.id;
	const check = parent.createEl("button", {
		cls: `tdt-check${done ? " is-done" : ""}${blocked ? " is-blocked" : ""}`,
		type: "button",
		attr: { "aria-label": blocked ? `${t("task.blocked")}: ${blocked}` : t(done ? "habits.uncheck" : "habits.check", name), "aria-pressed": String(done) },
	});
	setIcon(check.createSpan({ cls: "tdt-check-mark" }), "check");
	check.addEventListener("click", (e) => {
		e.stopPropagation();
		input.setDay(log.id, input.today, done ? null : "done");
	});
	return check;
}

function progressText(log: HabitLog, input: HabitsInput): string {
	const p = flexProgress(log, input.today, input.weekStart);
	return p ? `${p.done}/${p.target} ${t(`habit.period.${p.unit}`)}` : "";
}

/** The year starts on the left. Open on the latest days, and keep a manual scroll across redraws of the same layout. */
function pinHeatScroll(scroller: HTMLElement, id: string, mode: HabitsLayout["mode"]): void {
	const savedX = heatScroll?.id === id && heatScroll.mode === mode ? heatScroll.x : undefined;
	// ignore the scroll event fired by placing, until the row has its real width
	let arm = false;
	const place = () => {
		if (!scroller.isConnected || scroller.clientWidth === 0) return false;
		const max = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
		// a line of cells is often still as wide as the pane until layout settles
		if (savedX === undefined && max === 0) return false;
		scroller.scrollLeft = savedX === undefined ? max : Math.min(savedX, max);
		return true;
	};
	scroller.addEventListener("scroll", () => {
		if (!arm || scroller.clientWidth <= 0) return;
		heatScroll = { id, mode, x: scroller.scrollLeft };
	});
	const finish = (tries: number) => {
		if (!scroller.isConnected) return;
		if (!place() && tries > 0) {
			window.requestAnimationFrame(() => finish(tries - 1));
			return;
		}
		arm = true;
		if (scroller.clientWidth > 0) heatScroll = { id, mode, x: scroller.scrollLeft };
	};
	place();
	// the line's width is the sum of its cells, which lands a frame after the first measure
	window.requestAnimationFrame(() => window.requestAnimationFrame(() => finish(2)));
}

export function renderHabits(el: HTMLElement, input: HabitsInput): void {
	const root = el.createDiv({ cls: "tdt-habits" });
	if (!input.open) {
		heatScroll = undefined;
		return renderOverview(root, input);
	}
	const open = input.logs.find((l) => l.id === input.open);
	if (open) return renderDetail(root, open, input);
	// the habit's log was deleted or renamed: point back to the list
	root.createDiv({ cls: "tdt-dash-note", text: t("habits.notfound") });
	const back = root.createEl("button", { cls: "tdt-link-btn", type: "button" });
	setIcon(back.createSpan({ cls: "tdt-ico" }), "repeat");
	back.createSpan({ text: t("nav.habits") });
	back.addEventListener("click", () => input.setOpen(null));
}

// ------------------------------------------------------------------ overview

/** Weeks drawn in the overview: columns are weeks, rows the days of the week. Narrow panes keep the last `MINI_WEEKS_NARROW` (see styles.css). */
const MINI_WEEKS = 26;
const MINI_WEEKS_NARROW = 14;

function renderOverview(root: HTMLElement, input: HabitsInput): void {
	// the page title is already in the header: no second heading here
	if (!input.logs.length) {
		root.createDiv({ cls: "tdt-dash-note", text: t("habits.empty") });
		return;
	}
	const layout = input.layout;
	const byId = new Map(input.logs.map((l) => [l.id, l]));
	const rows: HabitListRow[] = summarize(input.logs, input.today, input.weekStart).map((row) => ({ ...row, goal: input.goalOf?.(byId.get(row.id)!) }));
	const q = input.query ?? "";
	const visible = sortHabits(filterHabits(rows, layout), layout).filter((r) => matchesSearch([plainTitle(r.title), r.project, r.goal], q));
	if (!visible.length) {
		root.createDiv({ cls: "tdt-dash-note", text: t(q ? "search.nothing" : "habits.noMatch") });
		return;
	}
	const parts: Record<HabitSection, HabitListRow[]> = { today: [], rest: [], ended: [] };
	for (const row of visible) parts[habitSection(byId.get(row.id)!, input.taskOf(row.id), input.today)].push(row);

	const drawn: HabitDay[] = [];
	for (const part of ["today", "rest", "ended"] as const) {
		const list = parts[part];
		// "nothing due today" would be wrong about a search that found none of today's
		if (!list.length && (part !== "today" || q)) continue;
		const sec = root.createEl("section", { cls: `tdt-habit-part is-${part}` });
		const h = sec.createEl("h2", { cls: "tdt-dash-h" });
		h.createSpan({ text: t(`habits.part.${part}`) });
		if (part === "today" && list.length) {
			const done = list.filter((r) => byId.get(r.id)!.entries.get(input.today) === "done").length;
			h.createSpan({ cls: "tdt-habit-part-n", text: t("habits.part.done", done, list.length) });
		}
		if (!list.length) {
			sec.createDiv({ cls: "tdt-dash-note", text: t("habits.part.none") });
			continue;
		}
		for (const group of groupHabits(list, layout)) {
			const box = sec.createDiv({ cls: "tdt-habit-group" });
			if (layout.groupBy !== "none") {
				const empty = layout.groupBy === "project" ? t("habits.noProject") : t("habits.noGoal");
				box.createDiv({ cls: "tdt-habit-group-name", text: group.key || empty });
			}
			const rowsEl = box.createDiv({ cls: "tdt-habit-list" });
			for (const row of group.rows) drawn.push(...renderHabitRow(rowsEl, row, byId.get(row.id)!, part, input));
		}
	}
	legend(root, drawn, input.today);
	if (layout.mode === "line") root.createDiv({ cls: "tdt-dash-note", text: t("habits.overview.line") });
	else {
		root.createDiv({ cls: "tdt-dash-note tdt-habit-hint-wide", text: t("habits.overview.hint", MINI_WEEKS) });
		root.createDiv({ cls: "tdt-dash-note tdt-habit-hint-narrow", text: t("habits.overview.hint", MINI_WEEKS_NARROW) });
	}
}

function renderHabitRow(list: HTMLElement, row: HabitListRow, log: HabitLog, part: HabitSection, input: HabitsInput): HabitDay[] {
	const item = list.createDiv({ cls: "tdt-habit-row" });
	const top = item.createDiv({ cls: "tdt-habit-top" });
	if (part === "today") checkToday(top, log, input);
	// the whole row opens the habit; the name is the part the keyboard reaches
	const name = top.createEl("button", { cls: "tdt-habit-name", type: "button" });
	appendHighlighted(name.createSpan({ cls: "tdt-habit-title" }), plainTitle(row.title), input.query ?? "");
	const under = [
		part === "ended" ? "" : progressText(log, input),
		definedRule(log, input),
		input.layout.groupBy !== "project" ? row.project : "",
		input.layout.groupBy !== "goal" ? row.goal : "",
	].filter(Boolean);
	if (under.length) appendHighlighted(name.createSpan({ cls: "tdt-habit-project" }), under.join(" · "), input.query ?? "");
	const s = row.stats;
	const streak = top.createSpan({ cls: `tdt-habit-streak${s.current ? "" : " is-zero"}` });
	setIcon(streak.createSpan({ cls: "tdt-ico" }), "flame");
	streak.createSpan({ text: streakText(s.current, s.unit) });
	streak.setAttr("title", `${t("habits.streak")} · ${t("habits.best")}: ${streakText(s.best, s.unit)}`);
	top.createSpan({ cls: "tdt-habit-rate", text: percent(s.rate30), attr: { title: t("habits.rate30") } });

	const first = addDays(startOfWeek(input.today, input.weekStart), -7 * (MINI_WEEKS - 1));
	const days = habitDays(log, first, addDays(first, MINI_WEEKS * 7 - 1), input.today);
	const line = input.layout.mode === "line";
	const grid = item.createDiv({
		cls: line ? "tdt-heat-line tdt-heat-mini" : "tdt-heat-grid tdt-heat-mini",
		attr: { role: "img", "aria-label": t("habits.heatmap.recent") },
	});
	days.forEach((day, i) => {
		const c = cell(grid, day, input.today);
		if (line && i > 0 && i % 7 === 0) c.addClass("is-week");
	});
	item.addEventListener("click", () => input.setOpen(row.id));
	return days;
}

// -------------------------------------------------------------------- detail

function renderDetail(root: HTMLElement, log: HabitLog, input: HabitsInput): void {
	// the page title (in the header) is the habit's name
	const task = input.taskOf(log.id);
	renderHead(root, log, input, task);
	// no task at all, or its recurrence was removed: nothing writes this log any more
	if (!task?.recurrence?.trim()) renderOrphan(root, () => input.deleteHabit?.(log.id));

	const stats = habitStats(log, input.today, input.weekStart);
	renderFigures(root, stats);
	renderHeatmap(root, log, input);
	renderWeekdays(root, stats, input.weekStart);
	renderTrend(root, log, input);
}

/** Today's circle and what is next, then the rule, the project, the goal and the task on one line. */
function renderHead(root: HTMLElement, log: HabitLog, input: HabitsInput, task: HabitTaskLink | undefined): void {
	const head = root.createDiv({ cls: "tdt-habit-head" });
	if (task?.live) {
		const now = head.createDiv({ cls: "tdt-habit-now" });
		const part = habitSection(log, task, input.today);
		if (part === "today") checkToday(now, log, input);
		const done = log.entries.get(input.today) === "done";
		const date = task.date ? dayLabel(task.date, input.today) : "";
		const later = !!task.date && task.date > input.today;
		const words = [done ? t("habits.now.done") : later ? "" : task.date && task.date < input.today ? t("habits.now.late", date) : t("habits.now.due"), later ? t("habits.now.next", date) : "", progressText(log, input)];
		now.createSpan({ text: words.filter(Boolean).join(" · ") });
	}
	const line = head.createDiv({ cls: "tdt-habit-where" });
	const part = (icon: string, text: string, go?: () => void, label?: string) => {
		const el = go ? line.createEl("button", { cls: "tdt-habit-where-i is-link", type: "button" }) : line.createSpan({ cls: "tdt-habit-where-i" });
		setIcon(el.createSpan({ cls: "tdt-ico" }), icon);
		el.createSpan({ cls: "tdt-habit-where-t", text });
		if (label) el.setAttr("aria-label", label);
		if (go) el.addEventListener("click", go);
	};
	const rule = definedRule(log, input);
	if (rule) part("repeat", rule);
	const { openProject, openGoal } = input;
	const project = log.project;
	const goal = input.goalOf?.(log);
	if (project) part("hash", project, openProject && (() => openProject(project)));
	if (goal) part("compass", goal, openGoal && (() => openGoal(goal)));
	if (task) part("check-square", t("habits.openTask"), () => task.open(), `${t("habits.openTask")}: ${task.title}`);
	if (!line.childElementCount) line.remove();
}

/** The schedule in force: the open task wins, because its rule can change before the log does. */
function definedRule(log: HabitLog, input: HabitsInput): string {
	const task = input.taskOf(log.id);
	if (task?.recurrence?.trim()) return scheduleText(task.recurrence, task.target);
	const seg = scheduleAt(log, input.today);
	return seg ? scheduleText(seg.rule, seg.target) : "";
}

/** Notice on a habit that no recurring task writes to: the user may have deleted the task by hand. */
function renderOrphan(root: HTMLElement, onDelete: () => void): void {
	const box = root.createDiv({ cls: "tdt-habit-orphan" });
	setIcon(box.createSpan({ cls: "tdt-ico" }), "info");
	box.createSpan({ cls: "tdt-habit-orphan-text", text: t("habit.orphan") });
	const btn = box.createEl("button", { cls: "mod-warning", text: t("habit.orphan.delete"), type: "button" });
	btn.addEventListener("click", onDelete);
}

/** The streak and the last 30 days first; the longer view beside them, smaller. */
function renderFigures(root: HTMLElement, s: HabitStats): void {
	const grid = root.createDiv({ cls: "tdt-habit-figures" });
	const fig = (value: string, label: string, note = "", at = grid) => {
		const f = at.createDiv({ cls: `tdt-habit-fig${at === grid ? " is-big" : ""}` });
		f.createDiv({ cls: "tdt-habit-fig-v", text: value });
		f.createDiv({ cls: "tdt-habit-fig-l", text: label });
		if (note) f.createDiv({ cls: "tdt-habit-fig-n", text: note });
	};
	let trend = "";
	if (s.rate30 !== null && s.rate30Before !== null) {
		const by = Math.round(s.rate30 * 100) - Math.round(s.rate30Before * 100);
		trend = by === 0 ? t("habits.delta.same") : t(by > 0 ? "habits.delta.up" : "habits.delta.down", Math.abs(by));
	}
	fig(streakText(s.current, s.unit), t("habits.streak"), `${t("habits.best")}: ${streakText(s.best, s.unit)}`);
	fig(percent(s.rate30), t("habits.rate30"), trend);
	const more = grid.createDiv({ cls: "tdt-habit-figures-more" });
	fig(percent(s.rate90), t("habits.rate90"), "", more);
	fig(percent(s.rateYear), t("habits.rateYear"), "", more);
	fig(String(s.totalDone), t("habits.total"), "", more);
}

function renderHeatmap(root: HTMLElement, log: HabitLog, input: HabitsInput): void {
	const block = root.createEl("section", { cls: "tdt-dash-block" });
	const h = block.createEl("h2", { cls: "tdt-dash-h" });
	setIcon(h.createSpan({ cls: "tdt-ico" }), input.layout.mode === "line" ? "minus" : "grid-3x3");
	h.createSpan({ text: t("habits.heatmap") });

	const weeks = 53;
	const first = addDays(startOfWeek(input.today, input.weekStart), -7 * (weeks - 1));
	const last = addDays(first, weeks * 7 - 1);
	const days = habitDays(log, first, last, input.today);
	const fmt = new Intl.DateTimeFormat(locale(), { month: "short" });
	const dayFmt = new Intl.DateTimeFormat(locale(), { weekday: "short" });
	const line = input.layout.mode === "line";
	const place = (parent: HTMLElement, day: HabitDay) => {
		const c = cell(parent, day, input.today);
		if (day.date > input.today) return;
		c.addClass("is-clickable");
		c.dataset.date = day.date;
		// Obsidian shows the label as its own tooltip
		const label = c.title;
		c.removeAttribute("title");
		c.setAttrs({ role: "button", tabindex: "-1", "aria-label": label });
	};
	const wrap = block.createDiv({ cls: line ? "tdt-heat is-line" : "tdt-heat" });
	if (!line) {
		const side = wrap.createDiv({ cls: "tdt-heat-days" });
		for (let r = 0; r < 7; r++) {
			const date = addDays(first, r);
			side.createSpan({ text: r % 2 === 1 ? dayFmt.format(new Date(`${date}T12:00:00`)) : "" });
		}
	}
	const scroller = wrap.createDiv({ cls: "tdt-heat-scroll" });
	if (line) {
		const track = scroller.createDiv({ cls: "tdt-heat-line", attr: { role: "group", "aria-label": t("habits.heatmap") } });
		let prevMonth = "";
		days.forEach((day, i) => {
			const col = track.createDiv({ cls: "tdt-heat-line-day" });
			if (i > 0 && i % 7 === 0) col.addClass("is-week");
			const month = day.date.slice(0, 7);
			col.createSpan({ cls: "tdt-heat-line-month", text: month !== prevMonth ? fmt.format(new Date(`${day.date}T12:00:00`)) : "" });
			prevMonth = month;
			place(col, day);
		});
	} else {
		const months = scroller.createDiv({ cls: "tdt-heat-months" });
		const grid = scroller.createDiv({ cls: "tdt-heat-grid", attr: { role: "group", "aria-label": t("habits.heatmap") } });
		let prevMonth = -1;
		for (let w = 0; w < weeks; w++) {
			const weekFirst = addDays(first, w * 7);
			const month = Number(weekFirst.slice(5, 7));
			const m = months.createSpan({ text: "" });
			if (month !== prevMonth && Number(weekFirst.slice(8, 10)) <= 7) {
				m.setText(fmt.format(new Date(`${weekFirst}T12:00:00`)));
				prevMonth = month;
			}
		}
		for (const day of days) place(grid, day);
	}

	pinHeatScroll(scroller, log.id, input.layout.mode);
	wireDays(scroller, days, log, input);

	legend(block, days, input.today);
	block.createDiv({ cls: "tdt-dash-note", text: t("habits.click") });
}

/** A click, Enter or Space opens the menu of a day. One day is in the tab order, and the arrows move from it. */
function wireDays(scroller: HTMLElement, days: HabitDay[], log: HabitLog, input: HabitsInput): void {
	const at = (date: string) => scroller.querySelector<HTMLElement>(`[data-date="${date}"]`);
	const stateOf = new Map(days.map((d) => [d.date, d.state]));
	const first = days[0].date;
	let current = input.today;
	const select = (date: string) => {
		at(current)?.setAttr("tabindex", "-1");
		current = date;
		at(date)?.setAttr("tabindex", "0");
	};
	const back = lastDay?.id === log.id ? lastDay.date : undefined;
	lastDay = undefined;
	select(back && at(back) ? back : input.today);
	if (back) window.requestAnimationFrame(() => at(back)?.focus({ preventScroll: true }));

	const open = (date: string) => {
		select(date);
		const mark = (on: boolean) => at(current)?.toggleClass("is-picked", on);
		mark(true);
		openHabitDayMenu(at(date)!, {
			date,
			today: input.today,
			first,
			entry: (d) => log.entries.get(d),
			state: (d) => stateOf.get(d) ?? "off",
			onDay: (d) => {
				mark(false);
				select(d);
				mark(true);
			},
			set: (d, state) => {
				lastDay = { id: log.id, date: d };
				input.setDay(log.id, d, state);
			},
			onClose: () => {
				mark(false);
				at(current)?.focus({ preventScroll: true });
			},
		});
	};
	const dateOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>("[data-date]")?.dataset.date;
	scroller.addEventListener("click", (e) => {
		const date = dateOf(e);
		if (date) open(date);
	});
	const line = input.layout.mode === "line";
	const moves: Record<string, number> = { ArrowLeft: line ? -1 : -7, ArrowRight: line ? 1 : 7, ArrowUp: -1, ArrowDown: 1 };
	scroller.addEventListener("keydown", (e) => {
		const date = dateOf(e);
		if (!date) return;
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			open(date);
			return;
		}
		const by = moves[e.key];
		if (!by) return;
		e.preventDefault();
		const to = addDays(date, by);
		if (!at(to)) return;
		select(to);
		at(to)!.focus();
	});
}

/** How often each day of the week is kept. Nothing to compare when only one is asked for. */
function renderWeekdays(root: HTMLElement, s: HabitStats, weekStart: number): void {
	const asked = s.weekdays.filter((d) => d.expected > 0).length;
	if (asked === 1 || (!asked && !s.weekdays.some((d) => d.done))) return;
	const block = root.createEl("section", { cls: "tdt-dash-block" });
	const h = block.createEl("h2", { cls: "tdt-dash-h" });
	setIcon(h.createSpan({ cls: "tdt-ico" }), "calendar-range");
	h.createSpan({ text: t(asked ? "habits.weekdays" : "habits.weekdays.count") });
	const fmt = new Intl.DateTimeFormat(locale(), { weekday: "short" });
	const most = Math.max(1, ...s.weekdays.map((d) => d.done));
	const bars = block.createDiv({ cls: "tdt-heat-wd" });
	for (let i = 0; i < 7; i++) {
		const d = s.weekdays[(weekStart + i) % 7];
		const rate = asked ? (d.expected ? d.done / d.expected : null) : d.done / most;
		const col = bars.createDiv({ cls: "tdt-heat-wd-col" });
		if (asked && d.expected) col.setAttr("title", `${d.done}/${d.expected}`);
		col.createSpan({ cls: "tdt-heat-wd-n", text: asked ? percent(rate) : String(d.done) });
		const bar = col.createDiv({ cls: `tdt-heat-wd-bar${rate ? "" : " is-none"}` });
		bar.style.setProperty("--h", `${rate ? Math.max(4, Math.round(rate * 72)) : 2}px`);
		col.createSpan({ text: fmt.format(new Date(2026, 0, 4 + d.weekday)) }); // 4 Jan 2026 is a Sunday
	}
}

function renderTrend(root: HTMLElement, log: HabitLog, input: HabitsInput): void {
	const { by, points } = rateSeries(log, input.today, input.weekStart);
	if (!points.some((p) => p.rate !== null)) return;
	const title = t(by === "month" ? "habits.trendMonth" : "habits.trend");
	const block = root.createEl("section", { cls: "tdt-dash-block" });
	const h = block.createEl("h2", { cls: "tdt-dash-h" });
	setIcon(h.createSpan({ cls: "tdt-ico" }), "trending-up");
	h.createSpan({ text: title });
	const fmt = new Intl.DateTimeFormat(locale(), by === "month" ? { month: "short", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" });
	const name = (start: string) => fmt.format(new Date(`${start}T12:00:00`));
	const spark = block.createDiv({ cls: "tdt-spark tdt-habit-trend", attr: { role: "img", "aria-label": title } });
	points.forEach((p, i) => {
		// nothing asked for leaves a gap; asked for and never done is a short red bar
		const cls = [p.rate === null ? "is-none" : p.rate === 0 ? "is-zero" : "", i === points.length - 1 ? "is-today" : ""].filter(Boolean).join(" ");
		const bar = spark.createSpan({ cls, attr: { title: p.rate === null ? `${name(p.start)} · ${t("habits.state.off")}` : `${name(p.start)} · ${p.met}/${p.judged} · ${percent(p.rate)}` } });
		bar.style.height = `${p.rate === null ? 2 : Math.max(4, Math.round(p.rate * 72))}px`;
	});
	const axis = block.createDiv({ cls: "tdt-habit-axis" });
	for (const i of [0, Math.floor(points.length / 2), points.length - 1]) axis.createSpan({ text: name(points[i].start) });
}
