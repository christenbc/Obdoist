import { addDays, diffDays, parseYmd, startOfWeek, weekday } from "./dates";
import { periodOf, scheduleAt, type HabitLog, type ScheduleSeg } from "./habitlog";
import { nthWeekday, parseRecurrence, withinEnd, type Rule } from "./recurrence";

/**
 * Analysis of habit logs. Everything here is derived: nothing is stored besides the log lines.
 *
 * A habit is judged in *units*: each expected day of a fixed schedule (`every day`, `every Monday`…), and
 * each week or month of a flexible one (`🎯 3` per week). A unit is `met`, `missed`, `skipped` (excused),
 * `pending` (today, or the period still running) or `off`. Rates and streaks count units, so a streak of a
 * flexible habit is a streak of weeks, and a skipped unit neither breaks a streak nor counts toward it.
 */
export type DayState = "done" | "skip" | "missed" | "scheduled" | "off" | "extra" | "before";

export interface HabitDay {
	date: string;
	state: DayState;
}

export interface Unit {
	/** first and last day of the unit (the same day for a fixed schedule) */
	start: string;
	end: string;
	kind: "day" | "week" | "month";
	result: "met" | "missed" | "skip" | "pending";
	done: number;
	target?: number;
}

const dim = (s: string) => {
	const d = parseYmd(s);
	return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
};
const monthIndex = (s: string) => {
	const d = parseYmd(s);
	return d.getFullYear() * 12 + d.getMonth();
};

/** Is `date` one of the days the rule asks for, counting from `anchor` (its first day)? */
export function isExpected(rule: Rule, anchor: string, date: string): boolean {
	if (date < anchor || !withinEnd(date, rule.until)) return false;
	const d = parseYmd(date);
	switch (rule.unit) {
		case "day":
			return diffDays(date, anchor) % rule.interval === 0;
		case "week": {
			const days = rule.weekdays?.length ? rule.weekdays : [weekday(anchor)];
			if (!days.includes(weekday(date))) return false;
			const weeks = Math.round(diffDays(startOfWeek(date, 1), startOfWeek(anchor, 1)) / 7);
			return weeks % rule.interval === 0;
		}
		case "month": {
			const months = monthIndex(date) - monthIndex(anchor);
			if (months < 0 || months % rule.interval !== 0) return false;
			if (rule.nth) return nthWeekday(date, rule.nth.n, rule.nth.weekday) === date;
			const want = rule.monthDay ? (rule.monthDay === -1 ? dim(date) : Math.min(rule.monthDay, dim(date))) : Math.min(parseYmd(anchor).getDate(), dim(date));
			return d.getDate() === want;
		}
		case "year": {
			const a = parseYmd(anchor);
			const years = d.getFullYear() - a.getFullYear();
			return years >= 0 && years % rule.interval === 0 && d.getMonth() === a.getMonth() && d.getDate() === Math.min(a.getDate(), dim(date));
		}
	}
}

interface Plan {
	/** seg → rule, parsed once */
	rules: Map<ScheduleSeg, Rule | null>;
}

function planOf(log: HabitLog): Plan {
	const rules = new Map<ScheduleSeg, Rule | null>();
	for (const s of log.schedule) rules.set(s, parseRecurrence(s.rule));
	return { rules };
}

/** Does the schedule of that day ask for this habit to be done on exactly that day? (fixed schedules only) */
function expectedOn(log: HabitLog, plan: Plan, date: string): boolean {
	const first = log.schedule[0];
	if (!first || date < first.from) return false;
	const seg = scheduleAt(log, date);
	if (!seg || seg.target) return false;
	const rule = plan.rules.get(seg);
	if (!rule || rule.whenDone) return false;
	return isExpected(rule, seg.from, date);
}

const isFlexible = (log: HabitLog, plan: Plan, date: string): ScheduleSeg | undefined => {
	const first = log.schedule[0];
	if (!first || date < first.from) return undefined;
	const seg = scheduleAt(log, date);
	if (!seg?.target) return undefined;
	const rule = plan.rules.get(seg);
	return rule && !withinEnd(date, rule.until) ? undefined : seg;
};

/**
 * First day the heatmap should draw. The schedule starts the habit; a completion logged before that
 * pulls the line back to that day. Anything earlier stays blank.
 */
function drawnFrom(log: HabitLog): string | undefined {
	const created = log.schedule[0]?.from;
	if (!created) return undefined;
	let earliest = created;
	for (const [day, state] of log.entries) if (state === "done" && day < earliest) earliest = day;
	return earliest;
}

/** The state of every day from `from` to `to` (inclusive), for drawing a heatmap. */
export function habitDays(log: HabitLog, from: string, to: string, todayS: string): HabitDay[] {
	const plan = planOf(log);
	const drawn = drawnFrom(log);
	const out: HabitDay[] = [];
	for (let d = from; d <= to; d = addDays(d, 1)) {
		if (drawn && d < drawn) {
			out.push({ date: d, state: "before" });
			continue;
		}
		const entry = log.entries.get(d);
		const expected = expectedOn(log, plan, d);
		let state: DayState;
		if (entry === "skip") state = "skip";
		else if (entry === "done") state = expected || isFlexible(log, plan, d) ? "done" : "extra";
		else if (expected) state = d < todayS ? "missed" : "scheduled";
		else state = "off";
		out.push({ date: d, state });
	}
	return out;
}

/**
 * Every unit from the habit's first day up to today, oldest first. Fixed schedules give one unit per
 * expected day; flexible ones one per week or month.
 */
export function habitUnits(log: HabitLog, todayS: string, weekStart: number): Unit[] {
	const first = log.schedule[0]?.from;
	if (!first || first > todayS) return [];
	const plan = planOf(log);
	const units: Unit[] = [];
	for (let d = first; d <= todayS; ) {
		const flex = isFlexible(log, plan, d);
		if (flex) {
			const rule = plan.rules.get(flex);
			const unit = rule?.unit === "month" ? "month" : "week";
			const per = periodOf(unit, d, weekStart);
			let done = 0;
			let skipped = 0;
			for (const [day, s] of log.entries) if (day >= per.start && day <= per.end) (s === "done" ? done++ : skipped++);
			const ended = per.end < todayS;
			const met = done >= flex.target!;
			units.push({
				start: per.start,
				end: per.end,
				kind: unit,
				done,
				target: flex.target,
				result: met ? "met" : ended ? (skipped && !done ? "skip" : "missed") : "pending",
			});
			d = per.next;
			continue;
		}
		if (expectedOn(log, plan, d)) {
			const e = log.entries.get(d);
			units.push({ start: d, end: d, kind: "day", done: e === "done" ? 1 : 0, result: e === "done" ? "met" : e === "skip" ? "skip" : d < todayS ? "missed" : "pending" });
		}
		d = addDays(d, 1);
	}
	return units;
}

export interface HabitStats {
	/** units in a row met (skips and the unit still running do not break it) */
	current: number;
	best: number;
	/** 0..1, or null when there is nothing to judge yet */
	rate30: number | null;
	rate90: number | null;
	rateYear: number | null;
	rateAll: number | null;
	totalDone: number;
	/** what the streak counts: days, or weeks/months for a flexible habit */
	unit: "day" | "week" | "month";
	/** Sunday = 0 … Saturday = 6 */
	weekdays: { weekday: number; done: number; expected: number }[];
}

function rateOf(units: Unit[], from: string): number | null {
	let met = 0;
	let judged = 0;
	for (const u of units) {
		if (u.end < from) continue;
		if (u.result === "met") {
			met++;
			judged++;
		} else if (u.result === "missed") judged++;
	}
	return judged ? met / judged : null;
}

export function habitStats(log: HabitLog, todayS: string, weekStart: number): HabitStats {
	const units = habitUnits(log, todayS, weekStart);
	let current = 0;
	let best = 0;
	for (const u of units) {
		if (u.result === "met") {
			current++;
			best = Math.max(best, current);
		} else if (u.result === "missed") current = 0;
	}
	const last = units[units.length - 1];
	const flexUnit = last && last.kind !== "day" ? last.kind : "day";

	// by weekday: how often it was done on each, and how often it was asked for
	const days = [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, done: 0, expected: 0 }));
	for (const [d, s] of log.entries) if (s === "done") days[weekday(d)].done++;
	const plan = planOf(log);
	const firstDay = log.schedule[0]?.from;
	if (firstDay) {
		for (let d = firstDay; d <= todayS; d = addDays(d, 1)) {
			if (!expectedOn(log, plan, d) || log.entries.get(d) === "skip") continue;
			if (d === todayS && log.entries.get(d) !== "done") continue; // the day is not over
			days[weekday(d)].expected++;
		}
	}
	let totalDone = 0;
	for (const s of log.entries.values()) if (s === "done") totalDone++;
	return {
		current,
		best,
		rate30: rateOf(units, addDays(todayS, -29)),
		rate90: rateOf(units, addDays(todayS, -89)),
		rateYear: rateOf(units, addDays(todayS, -364)),
		rateAll: rateOf(units, "0000-01-01"),
		totalDone,
		unit: flexUnit,
		weekdays: days,
	};
}

/** Completion rate per week for the last `weeks` weeks (oldest first); null where nothing was asked for. */
export function weeklyRates(log: HabitLog, todayS: string, weekStart: number, weeks = 52): { start: string; rate: number | null }[] {
	const units = habitUnits(log, todayS, weekStart);
	const thisWeek = startOfWeek(todayS, weekStart);
	const out: { start: string; rate: number | null }[] = [];
	for (let k = weeks - 1; k >= 0; k--) {
		const start = addDays(thisWeek, -7 * k);
		const end = addDays(start, 6);
		let met = 0;
		let judged = 0;
		for (const u of units) {
			if (u.kind === "month" || u.start > end || u.end < start) continue;
			// a daily unit falls in exactly one week; a weekly one is judged in its own week
			if (u.result === "met") {
				met++;
				judged++;
			} else if (u.result === "missed") judged++;
		}
		out.push({ start, rate: judged ? met / judged : null });
	}
	return out;
}

export interface HabitSummary {
	id: string;
	title: string;
	project?: string;
	/** a flexible habit: its target and what it is counted per */
	target?: number;
	stats: HabitStats;
	/** the last 7 days, oldest first */
	last7: HabitDay[];
}

/** How the Habits page draws each habit's days: the week grid, or one horizontal line of cells. */
export type HabitsLayoutMode = "grid" | "line";
export type HabitGroupBy = "none" | "project" | "goal";
export type HabitSortBy = "name" | "streak" | "rate" | "project";

/** Filter value for habits that have no project, or no goal. */
export const HABIT_UNSET = "\u0000";

export interface HabitsLayout {
	mode: HabitsLayoutMode;
	groupBy: HabitGroupBy;
	sortBy: HabitSortBy;
	descending: boolean;
	/** "" is every project; `HABIT_UNSET` is habits with none */
	project: string;
	/** "" is every goal; `HABIT_UNSET` is habits with none */
	goal: string;
}

export const DEFAULT_HABITS_LAYOUT: HabitsLayout = { mode: "grid", groupBy: "none", sortBy: "name", descending: false, project: "", goal: "" };

const HABIT_GROUPS: readonly HabitGroupBy[] = ["none", "project", "goal"];
const HABIT_SORTS: readonly HabitSortBy[] = ["name", "streak", "rate", "project"];

/** A saved layout, with anything missing or unknown put back to the default. */
export function habitsLayoutOf(value: Partial<HabitsLayout> | undefined): HabitsLayout {
	const groupBy = value?.groupBy;
	const sortBy = value?.sortBy;
	return {
		mode: value?.mode === "line" ? "line" : "grid",
		groupBy: groupBy && (HABIT_GROUPS as readonly string[]).includes(groupBy) ? groupBy : "none",
		sortBy: sortBy && (HABIT_SORTS as readonly string[]).includes(sortBy) ? sortBy : "name",
		descending: value?.descending === true,
		project: typeof value?.project === "string" ? value.project : "",
		goal: typeof value?.goal === "string" ? value.goal : "",
	};
}

export interface HabitListRow extends HabitSummary {
	/** the goal the habit is aligned to, when it has one */
	goal?: string;
}

const named = (row: { project?: string; goal?: string }, which: "project" | "goal") => (which === "project" ? row.project : row.goal) ?? "";
const wanted = (filter: string) => (filter === HABIT_UNSET ? "" : filter);

/** Habits that pass the project and goal filters. An empty filter keeps every habit. */
export function filterHabits<T extends { project?: string; goal?: string }>(rows: T[], layout: HabitsLayout): T[] {
	return rows.filter((row) => {
		if (layout.project && named(row, "project") !== wanted(layout.project)) return false;
		if (layout.goal && named(row, "goal") !== wanted(layout.goal)) return false;
		return true;
	});
}

/** Order by the chosen field. A habit without that value goes last either way; the title breaks ties. */
export function sortHabits<T extends HabitListRow>(rows: T[], layout: HabitsLayout): T[] {
	const dir = layout.descending ? -1 : 1;
	const byName = (a: T, b: T) => a.title.localeCompare(b.title);
	const text = (pick: (row: T) => string) => (a: T, b: T) => {
		const x = pick(a);
		const y = pick(b);
		if (!x && !y) return byName(a, b);
		if (!x) return 1;
		if (!y) return -1;
		return x.localeCompare(y) * dir || byName(a, b);
	};
	const num = (pick: (row: T) => number | null) => (a: T, b: T) => {
		const x = pick(a);
		const y = pick(b);
		if (x === null && y === null) return byName(a, b);
		if (x === null) return 1;
		if (y === null) return -1;
		return (x - y) * dir || byName(a, b);
	};
	const cmp =
		layout.sortBy === "streak"
			? num((row) => row.stats.current)
			: layout.sortBy === "rate"
				? num((row) => row.stats.rate30)
				: layout.sortBy === "project"
					? text((row) => row.project ?? "")
					: (a: T, b: T) => byName(a, b) * dir;
	return [...rows].sort(cmp);
}

export interface HabitGroup<T> {
	/** "" when the habit has no project or no goal, or when the list is not grouped */
	key: string;
	rows: T[];
}

/** One group per project or goal, named ones first. `none` is a single group. */
export function groupHabits<T extends { project?: string; goal?: string }>(rows: T[], layout: HabitsLayout): HabitGroup<T>[] {
	if (layout.groupBy === "none") return [{ key: "", rows }];
	const which = layout.groupBy;
	const map = new Map<string, T[]>();
	for (const row of rows) {
		const key = named(row, which);
		const list = map.get(key);
		if (list) list.push(row);
		else map.set(key, [row]);
	}
	return [...map.entries()]
		.sort((a, b) => (!a[0] ? 1 : !b[0] ? -1 : a[0].localeCompare(b[0])))
		.map(([key, grouped]) => ({ key, rows: grouped }));
}

/** One row per habit for the overview, ordered by title. */
export function summarize(logs: HabitLog[], todayS: string, weekStart: number): HabitSummary[] {
	return logs
		.map((log) => ({
			id: log.id,
			title: log.title || log.id,
			project: log.project,
			target: scheduleAt(log, todayS)?.target,
			stats: habitStats(log, todayS, weekStart),
			last7: habitDays(log, addDays(todayS, -6), todayS, todayS),
		}))
		.sort((a, b) => a.title.localeCompare(b.title));
}
