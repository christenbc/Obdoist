import { addDays, addMonths, diffDays, parseYmd, startOfWeek, weekday } from "./dates";
import { periodOf, scheduleAt, type HabitLog, type ScheduleSeg } from "./habitlog";
import { compareTitles } from "./parentmatch";
import { nthWeekday, parseRecurrence, step, withinEnd, type Rule } from "./recurrence";

/**
 * Analysis of habit logs. Everything here is derived: nothing is stored besides the log lines.
 *
 * A habit is judged in *units*: each expected day of a fixed schedule (`every day`, `every Monday`…), and
 * each week or month of a flexible one (`🎯 3` per week). A unit is `met`, `missed`, `skip` (excused) or
 * `pending` (it can still be done). Rates and streaks count units, so a streak of a flexible habit is a
 * streak of weeks, and a skipped unit neither breaks a streak nor counts toward it.
 *
 * A fixed unit stays open from its day until the next one is asked for, so a Monday habit done on Tuesday
 * is met. Done again before the next one, it meets that one early (at most one ahead), which is what the
 * task does when it is completed ahead of its date. For `every day` a unit lasts one day.
 *
 * Day states: `moved` is an expected day that was met on another one.
 */
export type DayState = "done" | "moved" | "skip" | "missed" | "scheduled" | "off" | "extra" | "before";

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

/** Does the schedule of that day ask for this habit to be done on exactly that day? (fixed schedules only) */
function expectedOn(log: HabitLog, date: string): boolean {
	const first = log.schedule[0];
	if (!first || date < first.from) return false;
	const seg = scheduleAt(log, date);
	if (!seg || seg.target) return false;
	const rule = parseRecurrence(seg.rule);
	return !!rule && !rule.whenDone && isExpected(rule, seg.from, date);
}

/** First day from `date` on that a fixed rule asks for, looking a few years ahead. */
function nextExpected(rule: Rule, anchor: string, date: string): string | null {
	for (let i = 0, d = date; i < 1500; i++, d = addDays(d, 1)) if (isExpected(rule, anchor, d)) return d;
	return null;
}

interface Analysis {
	units: Unit[];
	/** expected days of a fixed schedule that have no line of their own → how they are drawn */
	marks: Map<string, DayState>;
	/** logged days that met or excused a unit */
	used: Set<string>;
}

const flexUnitOf = (seg: ScheduleSeg | undefined, rule: Rule | null): "week" | "month" | null => (seg?.target ? (rule?.unit === "month" ? "month" : "week") : null);

/** The same log is asked about several times while a page is drawn. A changed note gives a new log object. */
const cache = new WeakMap<HabitLog, { key: string; value: Analysis }>();

function analyse(log: HabitLog, todayS: string, weekStart: number): Analysis {
	const key = `${todayS}|${weekStart}`;
	const hit = cache.get(log);
	if (hit?.key === key) return hit.value;
	const value = work(log, todayS, weekStart);
	cache.set(log, { key, value });
	return value;
}

function work(log: HabitLog, todayS: string, weekStart: number): Analysis {
	const units: Unit[] = [];
	const used = new Set<string>();
	const marks = new Map<string, DayState>();
	const segs = log.schedule;
	if (!segs.length) return { units, marks, used };
	const rules = segs.map((s) => parseRecurrence(s.rule));
	const first = segs[0].from;

	/** the last expected day, while it can still be met */
	let open: Unit | null = null;
	/** a completion ahead of its day: it meets the next unit */
	let ahead: string | null = null;
	/** `when done`: the day it is due next */
	let due: string | null = null;

	const add = (start: string): Unit => {
		const u: Unit = { start, end: start, kind: "day", done: 0, result: "pending" };
		units.push(u);
		return u;
	};
	const settle = (u: Unit, day: string, state: "done" | "skip") => {
		u.result = state === "done" ? "met" : "skip";
		u.done = state === "done" ? 1 : 0;
		used.add(day);
	};
	const miss = () => {
		if (open) open.result = "missed";
		open = null;
	};

	// done shortly before the first day it was asked for: that first time is the one it met
	const rule0 = rules[0];
	if (rule0 && !segs[0].target) {
		const e1 = rule0.whenDone ? first : nextExpected(rule0, first, first);
		const e2 = e1 && (rule0.whenDone ? step(rule0, e1) : nextExpected({ ...rule0, until: undefined }, first, addDays(e1, 1)));
		if (e1 && e2) {
			const gap = diffDays(e2, e1);
			const since = addDays(e1, gap === 1 ? -2 : -gap); // a full gap before is the time before that one
			for (const [day, state] of log.entries) if (state === "done" && day < first && day > since && day <= todayS && (!ahead || day > ahead)) ahead = day;
			// a daily habit also done on its first day simply started a day earlier
			if (ahead && (rule0.whenDone || (gap === 1 && log.entries.has(e1)))) {
				settle(add(ahead), ahead, "done");
				if (rule0.whenDone) due = step(rule0, ahead);
				ahead = null;
			}
		}
	}

	let k = 0;
	for (let d = first; d <= todayS; ) {
		const was = k;
		while (k + 1 < segs.length && segs[k + 1].from <= d) k++;
		const seg = segs[k];
		const rule = rules[k];
		if (k !== was) {
			// the old schedule had asked again by now: its last time is over
			const old = rules[was];
			if (open && old && !old.whenDone && isExpected(old, segs[was].from, d)) miss();
			due = null;
		}
		const flex = flexUnitOf(seg, rule);
		if (flex && withinEnd(d, rule?.until)) {
			if (open) (open as Unit).result = "skip"; // the schedule changed before its time ran out
			open = null;
			ahead = null;
			const per = periodOf(flex, d, weekStart);
			let cut: string | undefined;
			for (let j = k + 1; j < segs.length && segs[j].from <= per.end; j++) if (flexUnitOf(segs[j], rules[j]) !== flex) cut ??= segs[j].from;
			let done = 0;
			let skipped = 0;
			for (const [day, state] of log.entries) if (day >= per.start && day <= per.end) (state === "done" ? done++ : skipped++);
			const need = seg.target! - skipped;
			const ended = (cut ? addDays(cut, -1) : per.end) < todayS;
			const partial = per.start < d || !!cut;
			units.push({
				start: per.start,
				end: per.end,
				kind: flex,
				done,
				target: seg.target,
				result: done > 0 && done >= need ? "met" : !ended ? "pending" : partial || need <= 0 ? "skip" : "missed",
			});
			d = cut ?? per.next;
			continue;
		}
		const entry = d <= todayS ? log.entries.get(d) : undefined;
		if (rule?.whenDone && !flex) {
			due ??= d;
			if (d === due) {
				miss();
				if (withinEnd(d, rule.until)) open = add(d);
				due = step(rule, d);
			}
			if (entry && withinEnd(d, rule.until)) {
				if (open) settle(open, d, entry);
				else if (entry === "done") settle(add(d), d, entry);
				open = null;
				due = step(rule, d);
			}
		} else if (rule && !flex) {
			const going = withinEnd(d, rule.until);
			if (isExpected({ ...rule, until: undefined }, seg.from, d)) {
				miss();
				if (going) {
					const u = add(d);
					if (ahead) settle(u, ahead, "done");
					else open = u;
					ahead = null;
				}
			}
			if (entry && open) {
				settle(open, d, entry);
				open = null;
			} else if (entry === "done" && going && !ahead) ahead = d;
		}
		d = addDays(d, 1);
	}

	// done ahead of a day that has not come yet
	const seg = scheduleAt(log, todayS)!;
	const rule = rules[segs.indexOf(seg)];
	if (ahead && rule && !rule.whenDone && !seg.target) {
		const next = nextExpected(rule, seg.from, [addDays(todayS, 1), seg.from].sort()[1]);
		if (next) settle(add(next), ahead, "done");
	}

	for (const u of units) {
		if (u.kind !== "day" || log.entries.has(u.start)) continue;
		marks.set(u.start, u.result === "met" ? "moved" : u.result === "skip" ? "skip" : u.result === "missed" ? "missed" : "scheduled");
	}
	return { units, marks, used };
}

/** Is `date` inside a flexible schedule? */
function isFlexible(log: HabitLog, date: string): boolean {
	const first = log.schedule[0];
	if (!first || date < first.from) return false;
	const seg = scheduleAt(log, date);
	return !!seg?.target && withinEnd(date, parseRecurrence(seg.rule)?.until);
}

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
	const { marks, used } = analyse(log, todayS, 1);
	const drawn = drawnFrom(log);
	const out: HabitDay[] = [];
	for (let d = from; d <= to; d = addDays(d, 1)) {
		if (drawn && d < drawn) {
			out.push({ date: d, state: "before" });
			continue;
		}
		const entry = log.entries.get(d);
		let state: DayState;
		if (entry === "skip") state = "skip";
		else if (entry === "done") state = used.has(d) || isFlexible(log, d) ? "done" : "extra";
		else state = marks.get(d) ?? (d > todayS && expectedOn(log, d) ? "scheduled" : "off");
		out.push({ date: d, state });
	}
	return out;
}

/**
 * Every unit from the habit's first day up to today, oldest first. Fixed schedules give one unit per
 * expected day; flexible ones one per week or month. A time already done ahead of its day is there too.
 */
export function habitUnits(log: HabitLog, todayS: string, weekStart: number): Unit[] {
	return analyse(log, todayS, weekStart).units;
}

/** What a streak counts: days, times (a fixed schedule that is not daily), or the weeks/months of a flexible habit. */
export type StreakUnit = "day" | "time" | "week" | "month";

export interface HabitStats {
	/** units in a row met (skips and the unit still running do not break it) */
	current: number;
	best: number;
	/** 0..1, or null when there is nothing to judge yet */
	rate30: number | null;
	/** the 30 days before those */
	rate30Before: number | null;
	rate90: number | null;
	rateYear: number | null;
	rateAll: number | null;
	totalDone: number;
	/** what the streak counts */
	unit: StreakUnit;
	/**
	 * Sunday = 0 … Saturday = 6. On a fixed schedule: of the times that day was asked for, how many were met.
	 * Otherwise `expected` is 0 and `done` is how often it was done that day.
	 */
	weekdays: { weekday: number; done: number; expected: number }[];
}

function rateOf(units: Unit[], from: string, to = "9999-12-31"): number | null {
	let met = 0;
	let judged = 0;
	for (const u of units) {
		if (u.end < from || u.end > to) continue;
		if (u.result === "met") {
			met++;
			judged++;
		} else if (u.result === "missed") judged++;
	}
	return judged ? met / judged : null;
}

/** The words for a streak of a schedule: a habit asked for on most days counts days, `every Monday` counts times. */
function streakUnit(seg: ScheduleSeg | undefined): StreakUnit {
	const rule = seg ? parseRecurrence(seg.rule) : null;
	const flex = flexUnitOf(seg, rule);
	if (flex) return flex;
	if (!rule || rule.interval !== 1) return rule ? "time" : "day";
	return rule.unit === "day" || (rule.unit === "week" && (rule.weekdays?.length ?? 0) >= 5) ? "day" : "time";
}

export function habitStats(log: HabitLog, todayS: string, weekStart: number): HabitStats {
	const units = habitUnits(log, todayS, weekStart);
	let current = 0;
	let best = 0;
	let kind: Unit["kind"] | undefined;
	for (const u of units) {
		// a streak of days does not go on as a streak of weeks
		if (kind && u.kind !== kind) current = best = 0;
		kind = u.kind;
		if (u.result === "met") {
			current++;
			best = Math.max(best, current);
		} else if (u.result === "missed") current = 0;
	}
	const now = scheduleAt(log, todayS);
	const words = streakUnit(now);

	const days = [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, done: 0, expected: 0 }));
	if (now && !now.target && !parseRecurrence(now.rule)?.whenDone) {
		for (const u of units) {
			if (u.kind !== "day" || (u.result !== "met" && u.result !== "missed")) continue;
			const day = days[weekday(u.start)];
			day.expected++;
			if (u.result === "met") day.done++;
		}
	} else for (const [d, s] of log.entries) if (s === "done") days[weekday(d)].done++;

	let totalDone = 0;
	for (const s of log.entries.values()) if (s === "done") totalDone++;
	return {
		current,
		best,
		rate30: rateOf(units, addDays(todayS, -29)),
		rate30Before: rateOf(units, addDays(todayS, -59), addDays(todayS, -30)),
		rate90: rateOf(units, addDays(todayS, -89)),
		rateYear: rateOf(units, addDays(todayS, -364)),
		rateAll: rateOf(units, "0000-01-01"),
		totalDone,
		unit: kind && kind !== "day" ? kind : kind === "day" && (words === "week" || words === "month") ? "day" : words,
		weekdays: days,
	};
}

export interface RatePoint {
	/** first day of the week or month */
	start: string;
	/** null where nothing was asked for */
	rate: number | null;
	met: number;
	judged: number;
}

/** Completion over the last year, oldest first: by week, or by month for a habit judged by the month. */
export function rateSeries(log: HabitLog, todayS: string, weekStart: number): { by: "week" | "month"; points: RatePoint[] } {
	const now = scheduleAt(log, todayS);
	if (flexUnitOf(now, now ? parseRecurrence(now.rule) : null) !== "month") return { by: "week", points: weeklyRates(log, todayS, weekStart, 52) };
	const units = habitUnits(log, todayS, weekStart);
	const thisMonth = `${todayS.slice(0, 8)}01`;
	const points: RatePoint[] = [];
	for (let k = 11; k >= 0; k--) {
		const start = addMonths(thisMonth, -k);
		points.push(ratePoint(units, start, addDays(addMonths(start, 1), -1)));
	}
	return { by: "month", points };
}

/** The units that end between two days, both included. */
function ratePoint(units: Unit[], start: string, end: string): RatePoint {
	let met = 0;
	let judged = 0;
	for (const u of units) {
		if (u.end < start || u.end > end) continue;
		if (u.result === "met") {
			met++;
			judged++;
		} else if (u.result === "missed") judged++;
	}
	return { start, rate: judged ? met / judged : null, met, judged };
}

/** Completion rate per week for the last `weeks` weeks (oldest first); null where nothing was asked for. */
export function weeklyRates(log: HabitLog, todayS: string, weekStart: number, weeks = 52): RatePoint[] {
	// a month is not judged in any one week
	const units = habitUnits(log, todayS, weekStart).filter((u) => u.kind !== "month");
	const thisWeek = startOfWeek(todayS, weekStart);
	const out: RatePoint[] = [];
	for (let k = weeks - 1; k >= 0; k--) {
		const start = addDays(thisWeek, -7 * k);
		out.push(ratePoint(units, start, addDays(start, 6)));
	}
	return out;
}

/** Where a habit goes on the Habits page. */
export type HabitSection = "today" | "rest" | "ended";

/** What the page needs to know about the recurring task that writes a log. */
export interface HabitTaskState {
	/** it is open and still repeats */
	live: boolean;
	/** the day it is planned for */
	date?: string;
}

/** Today: planned for today or before, or already done today. Ended: no open recurring task writes it any more. */
export function habitSection(log: HabitLog, task: HabitTaskState | undefined, todayS: string): HabitSection {
	if (!task?.live) return "ended";
	if (log.entries.get(todayS) === "done") return "today";
	return !task.date || task.date <= todayS ? "today" : "rest";
}

/** Habits of the Today part that are still to be ticked or skipped. */
export function habitsPending(logs: Iterable<HabitLog>, taskOf: (id: string) => HabitTaskState | undefined, todayS: string): number {
	let n = 0;
	for (const log of logs) if (!log.entries.has(todayS) && habitSection(log, taskOf(log.id), todayS) === "today") n++;
	return n;
}

/** Times a flexible habit was done in the week or month that is running, and how many it asks for. */
export function flexProgress(log: HabitLog, todayS: string, weekStart: number): { done: number; target: number; unit: "week" | "month" } | null {
	const seg = scheduleAt(log, todayS);
	const unit = flexUnitOf(seg, seg ? parseRecurrence(seg.rule) : null);
	if (!unit) return null;
	const per = periodOf(unit, todayS, weekStart);
	let done = 0;
	for (const [d, s] of log.entries) if (s === "done" && d >= per.start && d <= per.end) done++;
	return { done, target: seg!.target!, unit };
}

export interface HabitSummary {
	id: string;
	title: string;
	project?: string;
	/** a flexible habit: its target and what it is counted per */
	target?: number;
	stats: HabitStats;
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
	const byName = (a: T, b: T) => compareTitles(a.title, b.title);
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
		}))
		.sort((a, b) => compareTitles(a.title, b.title));
}
