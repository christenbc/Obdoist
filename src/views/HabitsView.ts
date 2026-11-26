import { setIcon } from "obsidian";
import { addDays, formatDateLabel, startOfWeek } from "../dates";
import { habitDays, habitStats, summarize, weeklyRates, type DayState, type HabitDay, type HabitStats } from "../habits";
import type { HabitLog, HabitState } from "../habitlog";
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
}

const percent = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);

/** Horizontal scroll of the open heatmap, kept across redraws of that same habit. */
let heatScroll: { id: string; x: number } | undefined;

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
	const rows = summarize(input.logs, input.today, input.weekStart);
	const list = root.createDiv({ cls: "tdt-habit-list" });
	for (const row of rows) {
		const log = input.logs.find((l) => l.id === row.id)!;
		const item = list.createEl("button", { cls: "tdt-habit-row", type: "button" });
		const top = item.createDiv({ cls: "tdt-habit-top" });
		const name = top.createDiv({ cls: "tdt-habit-name" });
		name.createSpan({ cls: "tdt-habit-title", text: plainTitle(row.title) });
		if (row.project) name.createSpan({ cls: "tdt-habit-project", text: row.project });
		const goal = input.goalOf?.(log);
		if (goal) name.createSpan({ cls: "tdt-habit-project", text: goal });
		const s = row.stats;
		const streak = top.createSpan({ cls: `tdt-habit-streak${s.current ? "" : " is-zero"}` });
		setIcon(streak.createSpan({ cls: "tdt-ico" }), "flame");
		streak.createSpan({ text: span(s.current, s.unit) });
		streak.setAttr("title", `${t("habits.streak")} · ${t("habits.best")}: ${span(s.best, s.unit)}`);
		top.createSpan({ cls: "tdt-habit-rate", text: percent(s.rate30), attr: { title: t("habits.rate30") } });

		const first = addDays(startOfWeek(input.today, input.weekStart), -7 * (MINI_WEEKS - 1));
		const grid = item.createDiv({ cls: "tdt-heat-grid tdt-heat-mini", attr: { role: "img", "aria-label": t("habits.heatmap") } });
		for (const day of habitDays(log, first, addDays(first, MINI_WEEKS * 7 - 1), input.today)) {
			cell(grid, day, input.today, formatDateLabel(day.date, input.today, labels, locale()));
		}
		item.addEventListener("click", () => input.setOpen(row.id));
	}
}

// -------------------------------------------------------------------- detail

function renderDetail(root: HTMLElement, log: HabitLog, input: HabitsInput): void {
	// the page title (in the header) is the habit's name; the project and goal go under it
	const goal = input.goalOf?.(log);
	const where = [log.project, goal].filter(Boolean).join(" · ");
	if (where) root.createDiv({ cls: "tdt-habit-project", text: where });

	const stats = habitStats(log, input.today, input.weekStart);
	renderFigures(root, stats);
	renderHeatmap(root, log, input);
	renderWeekdays(root, stats);
	renderTrend(root, log, input);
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
	setIcon(h.createSpan({ cls: "tdt-ico" }), "grid-3x3");
	h.createSpan({ text: t("habits.heatmap") });

	const weeks = 53;
	const first = addDays(startOfWeek(input.today, input.weekStart), -7 * (weeks - 1));
	const last = addDays(first, weeks * 7 - 1);
	const days = habitDays(log, first, last, input.today);
	const fmt = new Intl.DateTimeFormat(locale(), { month: "short" });
	const dayFmt = new Intl.DateTimeFormat(locale(), { weekday: "short" });
	const labels = { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") };

	const wrap = block.createDiv({ cls: "tdt-heat" });
	const side = wrap.createDiv({ cls: "tdt-heat-days" });
	for (let r = 0; r < 7; r++) {
		const date = addDays(first, r);
		side.createSpan({ text: r % 2 === 1 ? dayFmt.format(new Date(`${date}T12:00:00`)) : "" });
	}
	const scroller = wrap.createDiv({ cls: "tdt-heat-scroll" });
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
	for (const day of days) {
		const c = cell(grid, day, input.today, formatDateLabel(day.date, input.today, labels, locale()));
		if (day.date > input.today) continue;
		c.addClass("is-clickable");
		c.addEventListener("click", () => {
			// none → done → skipped → none
			const cur = log.entries.get(day.date);
			input.setDay(log.id, day.date, cur === undefined ? "done" : cur === "done" ? "skip" : null);
		});
	}

	// the year starts on the left; open on the latest weeks, and keep a manual scroll across redraws
	const savedX = heatScroll?.id === log.id ? heatScroll.x : undefined;
	const place = () => {
		scroller.scrollLeft = savedX ?? scroller.scrollWidth;
	};
	place();
	scroller.addEventListener("scroll", () => {
		if (scroller.clientWidth > 0) heatScroll = { id: log.id, x: scroller.scrollLeft };
	});
	if (scroller.clientWidth > 0) heatScroll = { id: log.id, x: scroller.scrollLeft };
	else requestAnimationFrame(() => scroller.isConnected && place());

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
