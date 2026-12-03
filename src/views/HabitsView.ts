import { setIcon } from "obsidian";
import { addDays, formatDateLabel, startOfWeek } from "../dates";
import { filterHabits, groupHabits, habitDays, habitStats, sortHabits, summarize, weeklyRates, type DayState, type HabitDay, type HabitListRow, type HabitStats, type HabitsLayout } from "../habits";
import { scheduleAt, scheduleText, type HabitLog, type HabitState } from "../habitlog";
import { locale, t } from "../i18n";
import { plainTitle } from "../parentmatch";

export interface HabitsInput {
	logs: HabitLog[];
	today: string;
	weekStart: number;
	/** the habit shown in detail, or null for the overview */
	open: string | null;
	setOpen(id: string | null): void;
	/** mark a day of a habit: done, skipped, or cleared */
	setDay(id: string, date: string, state: HabitState | null): void;
	/** the goal the habit is aligned to, when it has one */
	goalOf?(log: HabitLog): string | undefined;
	/** open the project or goal named under the habit */
	openProject?: (name: string) => void;
	openGoal?: (name: string) => void;
	/** the recurring task that writes this log, when one still exists */
	task?: HabitTaskLink;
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
	done: boolean;
	open(): void;
}

const percent = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);

/** Horizontal scroll of the open heatmap, kept across redraws of that same habit and layout. */
let heatScroll: { id: string; mode: HabitsLayout["mode"]; x: number } | undefined;

/** "5 days", "3 weeks": a streak counts days, or weeks/months for a flexible habit. */
function span(n: number, unit: "day" | "week" | "month"): string {
	if (unit === "day") return n === 1 ? t("dash.day") : t("dash.days", n);
	if (unit === "week") return n === 1 ? t("habits.week") : t("habits.weeks", n);
	return n === 1 ? t("habits.month") : t("habits.months", n);
}

function cell(parent: HTMLElement, day: HabitDay, todayS: string, label: string): HTMLElement {
	const future = day.date > todayS;
	const blank = future || day.state === "before";
	const c = parent.createSpan({ cls: `tdt-heat-cell ${future ? "is-future" : `is-${day.state}`}${day.date === todayS ? " is-today" : ""}` });
	c.setAttr("title", blank ? label : `${label} · ${t(`habits.state.${day.state}`)}`);
	return c;
}

/** Past days cycle none → done → skipped. Future days stay inert. */
function wireDay(c: HTMLElement, day: HabitDay, log: HabitLog, input: HabitsInput): void {
	if (day.date > input.today) return;
	c.addClass("is-clickable");
	c.addEventListener("click", () => {
		const cur = log.entries.get(day.date);
		input.setDay(log.id, day.date, cur === undefined ? "done" : cur === "done" ? "skip" : null);
	});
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

/** Weeks drawn in the overview: columns are weeks, rows the days of the week (older ones are hidden on narrow panes). */
const MINI_WEEKS = 26;

function renderOverview(root: HTMLElement, input: HabitsInput): void {
	// the page title is already in the header: no second heading here
	if (!input.logs.length) {
		root.createDiv({ cls: "tdt-dash-note", text: t("habits.empty") });
		return;
	}
	root.createDiv({ cls: "tdt-dash-note", text: t("habits.overview.hint") });
	const labels = { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") };
	const layout = input.layout;
	const rows: HabitListRow[] = summarize(input.logs, input.today, input.weekStart).map((row) => {
		const log = input.logs.find((l) => l.id === row.id)!;
		return { ...row, goal: input.goalOf?.(log) };
	});
	const visible = sortHabits(filterHabits(rows, layout), layout);
	if (!visible.length) {
		root.createDiv({ cls: "tdt-dash-note", text: t("habits.noMatch") });
		return;
	}
	for (const group of groupHabits(visible, layout)) {
		const sec = root.createDiv({ cls: "tdt-habit-group" });
		if (layout.groupBy !== "none") {
			const empty = layout.groupBy === "project" ? t("habits.noProject") : t("habits.noGoal");
			sec.createDiv({ cls: "tdt-habit-group-name", text: group.key || empty });
		}
		const list = sec.createDiv({ cls: "tdt-habit-list" });
		for (const row of group.rows) renderHabitRow(list, row, input, labels);
	}
}

function renderHabitRow(list: HTMLElement, row: HabitListRow, input: HabitsInput, labels: { today: string; tomorrow: string; yesterday: string }): void {
	const log = input.logs.find((l) => l.id === row.id)!;
	const item = list.createEl("button", { cls: "tdt-habit-row", type: "button" });
	const top = item.createDiv({ cls: "tdt-habit-top" });
	const name = top.createDiv({ cls: "tdt-habit-name" });
	name.createSpan({ cls: "tdt-habit-title", text: plainTitle(row.title) });
	if (row.project && input.layout.groupBy !== "project") name.createSpan({ cls: "tdt-habit-project", text: row.project });
	if (row.goal && input.layout.groupBy !== "goal") name.createSpan({ cls: "tdt-habit-project", text: row.goal });
	const s = row.stats;
	const streak = top.createSpan({ cls: `tdt-habit-streak${s.current ? "" : " is-zero"}` });
	setIcon(streak.createSpan({ cls: "tdt-ico" }), "flame");
	streak.createSpan({ text: span(s.current, s.unit) });
	streak.setAttr("title", `${t("habits.streak")} · ${t("habits.best")}: ${span(s.best, s.unit)}`);
	top.createSpan({ cls: "tdt-habit-rate", text: percent(s.rate30), attr: { title: t("habits.rate30") } });

	const first = addDays(startOfWeek(input.today, input.weekStart), -7 * (MINI_WEEKS - 1));
	const days = habitDays(log, first, addDays(first, MINI_WEEKS * 7 - 1), input.today);
	const line = input.layout.mode === "line";
	const grid = item.createDiv({
		cls: line ? "tdt-heat-line tdt-heat-mini" : "tdt-heat-grid tdt-heat-mini",
		attr: { role: "img", "aria-label": t("habits.heatmap") },
	});
	days.forEach((day, i) => {
		const c = cell(grid, day, input.today, formatDateLabel(day.date, input.today, labels, locale()));
		if (line && i > 0 && i % 7 === 0) c.addClass("is-week");
	});
	item.addEventListener("click", () => input.setOpen(row.id));
}

// -------------------------------------------------------------------- detail

function renderDetail(root: HTMLElement, log: HabitLog, input: HabitsInput): void {
	// the page title (in the header) is the habit's name; the rule, task, project and goal sit under it
	renderWhere(root, log, input);
	const rule = definedRule(log, input);
	if (rule) renderRule(root, rule);
	if (input.task) renderTask(root, input.task);
	// no task at all, or its recurrence was removed: nothing writes this log any more
	if (!input.task?.recurrence?.trim()) renderOrphan(root, input.open ? () => input.deleteHabit?.(input.open!) : undefined);

	const stats = habitStats(log, input.today, input.weekStart);
	renderFigures(root, stats);
	renderHeatmap(root, log, input);
	renderWeekdays(root, stats);
	renderTrend(root, log, input);
}

/** Project and goal as links, so the habit is not a dead end. */
function renderWhere(root: HTMLElement, log: HabitLog, input: HabitsInput): void {
	const goal = input.goalOf?.(log);
	const openProject = input.openProject;
	const openGoal = input.openGoal;
	const parts: { text: string; go?: () => void }[] = [];
	if (log.project) {
		const name = log.project;
		parts.push({ text: name, go: openProject ? () => openProject(name) : undefined });
	}
	if (goal) parts.push({ text: goal, go: openGoal ? () => openGoal(goal) : undefined });
	if (!parts.length) return;
	const line = root.createDiv({ cls: "tdt-habit-where" });
	parts.forEach((part, i) => {
		if (i) line.createSpan({ cls: "tdt-habit-where-sep", text: "·" });
		if (!part.go) {
			line.createSpan({ text: part.text });
			return;
		}
		const b = line.createEl("button", { cls: "tdt-habit-where-link", type: "button", text: part.text });
		b.addEventListener("click", part.go);
	});
}

/** The schedule in force: the open task wins, because its rule can change before the log does. */
function definedRule(log: HabitLog, input: HabitsInput): string {
	const task = input.task;
	if (task?.recurrence?.trim()) return scheduleText(task.recurrence, task.target);
	const seg = scheduleAt(log, input.today);
	return seg ? scheduleText(seg.rule, seg.target) : "";
}

function renderRule(root: HTMLElement, rule: string): void {
	const line = root.createDiv({ cls: "tdt-habit-rule" });
	setIcon(line.createSpan({ cls: "tdt-ico" }), "repeat");
	line.createSpan({ text: rule });
}

/** The recurring task this log belongs to. */
function renderTask(root: HTMLElement, task: HabitTaskLink): void {
	const block = root.createDiv({ cls: "tdt-habit-task-block" });
	block.createDiv({ cls: "tdt-subtitle", text: t("habits.task") });
	const btn = block.createEl("button", {
		cls: `tdt-habit-task${task.done ? " is-done" : ""}`,
		type: "button",
		attr: { "aria-label": t("habits.openTask") },
	});
	setIcon(btn.createSpan({ cls: "tdt-ico" }), "check-square");
	btn.createSpan({ cls: "tdt-habit-task-title", text: task.title });
	btn.addEventListener("click", () => task.open());
}

/** Notice on a habit that no recurring task writes to: the user may have deleted the task by hand. */
function renderOrphan(root: HTMLElement, onDelete?: () => void): void {
	const box = root.createDiv({ cls: "tdt-habit-orphan" });
	setIcon(box.createSpan({ cls: "tdt-ico" }), "info");
	box.createSpan({ cls: "tdt-habit-orphan-text", text: t("habit.orphan") });
	if (!onDelete) return;
	const btn = box.createEl("button", { cls: "mod-warning", text: t("habit.orphan.delete"), type: "button" });
	btn.addEventListener("click", onDelete);
}

function renderFigures(root: HTMLElement, s: HabitStats): void {
	const grid = root.createDiv({ cls: "tdt-habit-figures" });
	const fig = (value: string, label: string) => {
		const f = grid.createDiv({ cls: "tdt-habit-fig" });
		f.createDiv({ cls: "tdt-habit-fig-v", text: value });
		f.createDiv({ cls: "tdt-habit-fig-l", text: label });
	};
	fig(span(s.current, s.unit), t("habits.streak"));
	fig(span(s.best, s.unit), t("habits.best"));
	fig(percent(s.rate30), t("habits.rate30"));
	fig(percent(s.rate90), t("habits.rate90"));
	fig(percent(s.rateYear), t("habits.rateYear"));
	fig(String(s.totalDone), t("habits.total"));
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
	const labels = { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") };

	const line = input.layout.mode === "line";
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
		const track = scroller.createDiv({ cls: "tdt-heat-line", attr: { role: "grid", "aria-label": t("habits.heatmap") } });
		let prevMonth = "";
		days.forEach((day, i) => {
			const col = track.createDiv({ cls: "tdt-heat-line-day" });
			if (i > 0 && i % 7 === 0) col.addClass("is-week");
			const month = day.date.slice(0, 7);
			col.createSpan({ cls: "tdt-heat-line-month", text: month !== prevMonth ? fmt.format(new Date(`${day.date}T12:00:00`)) : "" });
			prevMonth = month;
			wireDay(cell(col, day, input.today, formatDateLabel(day.date, input.today, labels, locale())), day, log, input);
		});
	} else {
		const months = scroller.createDiv({ cls: "tdt-heat-months" });
		const grid = scroller.createDiv({ cls: "tdt-heat-grid", attr: { role: "grid", "aria-label": t("habits.heatmap") } });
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
		for (const day of days) wireDay(cell(grid, day, input.today, formatDateLabel(day.date, input.today, labels, locale())), day, log, input);
	}

	pinHeatScroll(scroller, log.id, input.layout.mode);

	const legend = block.createDiv({ cls: "tdt-heat-legend" });
	for (const s of ["done", "skip", "missed", "off"] as DayState[]) {
		const i = legend.createSpan({ cls: "tdt-legend-i" });
		i.createSpan({ cls: `tdt-heat-cell is-${s}` });
		i.createSpan({ text: t(`habits.state.${s}`) });
	}
	block.createDiv({ cls: "tdt-dash-note", text: t("habits.click") });
}

function renderWeekdays(root: HTMLElement, s: HabitStats): void {
	const block = root.createEl("section", { cls: "tdt-dash-block" });
	const h = block.createEl("h2", { cls: "tdt-dash-h" });
	setIcon(h.createSpan({ cls: "tdt-ico" }), "calendar-range");
	h.createSpan({ text: t("habits.weekdays") });
	const fmt = new Intl.DateTimeFormat(locale(), { weekday: "short" });
	const maxDone = Math.max(1, ...s.weekdays.map((d) => d.done));
	const bars = block.createDiv({ cls: "tdt-heat-wd" });
	// Monday first: 1..6, then Sunday
	for (const wd of [1, 2, 3, 4, 5, 6, 0]) {
		const d = s.weekdays.find((x) => x.weekday === wd)!;
		const col = bars.createDiv({ cls: "tdt-heat-wd-col" });
		const rate = d.expected ? Math.min(1, d.done / d.expected) : d.done / maxDone;
		const bar = col.createDiv({ cls: "tdt-heat-wd-bar" });
		bar.style.setProperty("--h", `${Math.max(rate ? 4 : 2, Math.round(rate * 72))}px`);
		bar.setAttr("title", d.expected ? `${d.done}/${d.expected} · ${percent(d.done / d.expected)}` : String(d.done));
		col.createSpan({ text: fmt.format(new Date(2026, 0, 4 + wd)) }); // 4 Jan 2026 is a Sunday
	}
}

function renderTrend(root: HTMLElement, log: HabitLog, input: HabitsInput): void {
	const series = weeklyRates(log, input.today, input.weekStart, 52);
	if (!series.some((w) => w.rate !== null)) return;
	const block = root.createEl("section", { cls: "tdt-dash-block" });
	const h = block.createEl("h2", { cls: "tdt-dash-h" });
	setIcon(h.createSpan({ cls: "tdt-ico" }), "trending-up");
	h.createSpan({ text: t("habits.trend") });
	const labels = { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") };
	const spark = block.createDiv({ cls: "tdt-spark tdt-habit-trend", attr: { role: "img", "aria-label": t("habits.trend") } });
	series.forEach((w, i) => {
		const height = w.rate === null ? 2 : Math.max(4, Math.round(w.rate * 72));
		spark.createSpan({
			cls: i === series.length - 1 ? "is-today" : "",
			attr: { style: `height: ${height}px`, title: `${formatDateLabel(w.start, input.today, labels, locale())} · ${percent(w.rate)}` },
		});
	});
}
