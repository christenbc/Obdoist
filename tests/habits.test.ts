import { describe, expect, it } from "vitest";
import { addDays } from "../src/dates";
import { DEFAULT_HABITS_LAYOUT, filterHabits, flexProgress, groupHabits, habitDays, habitSection, habitsPending, habitStats, habitUnits, habitsLayoutOf, isExpected, rateSeries, sortHabits, summarize, weeklyRates, type HabitListRow } from "../src/habits";
import { scheduleSeg, type HabitLog, type HabitState, type ScheduleSeg } from "../src/habitlog";
import { nextOccurrence, parseRecurrence } from "../src/recurrence";

const TODAY = "2026-11-12"; // Thursday
const log = (schedule: ScheduleSeg[], entries: Record<string, HabitState> = {}, title = "H"): HabitLog => ({
	id: "hb-aaaaaa",
	title,
	schedule,
	entries: new Map(Object.entries(entries)),
});
/** done on each of the listed days */
const done = (...days: string[]): Record<string, HabitState> => Object.fromEntries(days.map((d) => [d, "done" as const]));
const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
const rule = (t: string) => parseRecurrence(t)!;

describe("isExpected", () => {
	it("every N days counts from the anchor", () => {
		const r = rule("every 2 days");
		expect(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-05"].map((d) => isExpected(r, "2026-11-01", d))).toEqual([true, false, true, true]);
		expect(isExpected(r, "2026-11-01", "2026-10-30")).toBe(false); // before the first day
	});

	it("weekdays, and every other week", () => {
		const mf = rule("every week on Monday, Friday");
		expect(["2026-11-09", "2026-11-10", "2026-11-13"].map((d) => isExpected(mf, "2026-11-02", d))).toEqual([true, false, true]);
		const biweekly = rule("every 2 weeks on Monday");
		expect(["2026-11-02", "2026-11-09", "2026-11-16"].map((d) => isExpected(biweekly, "2026-11-02", d))).toEqual([true, false, true]);
		expect(isExpected(rule("every weekday"), "2026-11-02", "2026-11-14")).toBe(false); // Saturday
	});

	it("a plain every week is the weekday of the first day", () => {
		expect(isExpected(rule("every week"), "2026-11-02", "2026-11-09")).toBe(true);
		expect(isExpected(rule("every week"), "2026-11-02", "2026-11-10")).toBe(false);
	});

	it("months clamp the day, and handle the last day and the n-th weekday", () => {
		expect(isExpected(rule("every month on the 31st"), "2026-01-31", "2026-02-28")).toBe(true);
		expect(isExpected(rule("every month on the last"), "2026-01-31", "2026-04-30")).toBe(true);
		expect(isExpected(rule("every month on the 2nd Tuesday"), "2026-01-13", "2026-11-10")).toBe(true);
		expect(isExpected(rule("every month on the 2nd Tuesday"), "2026-01-13", "2026-11-17")).toBe(false);
		expect(isExpected(rule("every 2 months"), "2026-01-15", "2026-03-15")).toBe(true);
		expect(isExpected(rule("every 2 months"), "2026-01-15", "2026-02-15")).toBe(false);
	});

	it("years", () => {
		expect(isExpected(rule("every year"), "2024-05-10", "2026-05-10")).toBe(true);
		expect(isExpected(rule("every year"), "2024-05-10", "2026-05-11")).toBe(false);
	});
});

describe("habitDays", () => {
	const l = log([{ from: "2026-11-05", rule: "every day" }], { "2026-11-05": "done", "2026-11-07": "skip", "2026-11-09": "done", "2026-11-12": "done" });
	const states = (from: string, to: string) => habitDays(l, from, to, TODAY).map((d) => d.state);

	it("labels done, skipped, missed and not yet started", () => {
		expect(states("2026-11-04", "2026-11-10")).toEqual(["before", "done", "missed", "skip", "missed", "done", "missed"]);
	});

	it("leaves days before the habit blank, unless a completion was logged earlier", () => {
		const started = log([{ from: "2026-11-05", rule: "every day" }]);
		expect(habitDays(started, "2026-11-02", "2026-11-05", TODAY).map((d) => d.state)).toEqual(["before", "before", "before", "missed"]);
		const backdated = log([{ from: "2026-11-05", rule: "every day" }], done("2026-11-03"));
		expect(habitDays(backdated, "2026-11-02", "2026-11-05", TODAY).map((d) => d.state)).toEqual(["before", "extra", "off", "missed"]);
	});

	it("today is scheduled until it is done, and the future is scheduled", () => {
		expect(habitDays(log([{ from: "2026-11-05", rule: "every day" }]), "2026-11-12", "2026-11-13", TODAY).map((d) => d.state)).toEqual(["scheduled", "scheduled"]);
		expect(states("2026-11-12", "2026-11-12")).toEqual(["done"]);
	});

	it("days after the end date are not asked for", () => {
		const ended = log([{ from: "2026-11-10", rule: "every day until 2026-11-11" }]);
		expect(habitDays(ended, "2026-11-10", "2026-11-13", TODAY).map((d) => d.state)).toEqual(["missed", "missed", "off", "off"]);
		expect(isExpected(rule("every day until 2026-11-11"), "2026-11-10", "2026-11-11")).toBe(true);
		expect(isExpected(rule("every day until 2026-11-11"), "2026-11-10", "2026-11-12")).toBe(false);
	});

	it("an expected day met on another one is moved, and one that can still be met is pending", () => {
		const mondays = log([{ from: "2026-11-02", rule: "every week" }], done("2026-11-03"));
		expect(habitDays(mondays, "2026-11-02", "2026-11-04", TODAY).map((d) => d.state)).toEqual(["moved", "done", "off"]);
		expect(habitDays(mondays, "2026-11-09", "2026-11-09", TODAY).map((d) => d.state)).toEqual(["scheduled"]); // Thursday: until Monday 16
		expect(habitDays(mondays, "2026-11-09", "2026-11-09", "2026-11-16").map((d) => d.state)).toEqual(["missed"]);
	});

	it("more times than the next one can take are extra", () => {
		const mondays = log([{ from: "2026-11-02", rule: "every week" }], done("2026-11-02", "2026-11-03", "2026-11-04"));
		expect(habitDays(mondays, "2026-11-02", "2026-11-04", TODAY).map((d) => d.state)).toEqual(["done", "done", "extra"]);
		expect(habitDays(mondays, "2026-11-09", "2026-11-09", TODAY)[0].state).toBe("moved");
	});
});

describe("streaks and rates (fixed schedule)", () => {
	const daily = (entries: Record<string, HabitState>, from = "2026-11-01") => log([{ from, rule: "every day" }], entries);

	it("counts the days in a row, and today does not break it until the day is over", () => {
		const s = habitStats(daily(done(...range("2026-11-09", 3))), TODAY, 1); // 9, 10, 11 done; 12 still open
		expect(s.current).toBe(3);
		const missedYesterday = habitStats(daily(done("2026-11-09", "2026-11-10")), TODAY, 1);
		expect(missedYesterday.current).toBe(0);
	});

	it("keeps the best streak after a miss", () => {
		const s = habitStats(daily(done(...range("2026-11-01", 5), "2026-11-07", "2026-11-08")), TODAY, 1);
		expect(s.best).toBe(5);
		expect(s.current).toBe(0); // 6 missed... and 9-11 missed too
	});

	it("a skipped day neither breaks the streak nor counts for it", () => {
		const s = habitStats(daily({ ...done("2026-11-08", "2026-11-10", "2026-11-11"), "2026-11-09": "skip" }, "2026-11-08"), TODAY, 1);
		expect(s.current).toBe(3);
		expect(s.rate30).toBe(1);
	});

	it("rates leave out skipped days and today when it is still open", () => {
		const l = daily({ ...done(...range("2026-11-01", 7)), "2026-11-08": "skip" }); // 1-7 done, 8 skipped, 9-11 missed, 12 open
		const s = habitStats(l, TODAY, 1);
		expect(s.rate30).toBeCloseTo(7 / 10);
		expect(s.rateAll).toBeCloseTo(7 / 10);
		expect(s.totalDone).toBe(7);
	});

	it("is null with nothing to judge, and for a habit that starts today", () => {
		expect(habitStats(log([]), TODAY, 1).rate30).toBeNull();
		expect(habitStats(log([{ from: TODAY, rule: "every day" }]), TODAY, 1).rate30).toBeNull();
	});

	it("the weekday pattern says how often it was done and asked for", () => {
		const l = log([{ from: "2026-11-02", rule: "every day" }], done("2026-11-02", "2026-11-09", "2026-11-03")); // two Mondays, one Tuesday
		const s = habitStats(l, TODAY, 1);
		const mon = s.weekdays.find((w) => w.weekday === 1)!;
		const tue = s.weekdays.find((w) => w.weekday === 2)!;
		expect(mon).toMatchObject({ done: 2, expected: 2 });
		expect(tue).toMatchObject({ done: 1, expected: 2 });
	});

	it("a schedule change applies from its day on, without rewriting the past", () => {
		const l = log(
			[
				{ from: "2026-11-02", rule: "every day" },
				{ from: "2026-11-09", rule: "every weekday" },
			],
			done(...range("2026-11-02", 7)),
		);
		const days = habitDays(l, "2026-11-07", "2026-11-10", TODAY).map((d) => d.state);
		// Sat 7 and Sun 8 were asked for (every day) and done; from Mon 9 only weekdays count, and 9 and 10 were missed
		expect(days).toEqual(["done", "done", "missed", "missed"]);
		const later = habitDays(log(l.schedule, {}), "2026-11-14", "2026-11-15", "2026-11-20").map((d) => d.state);
		expect(later).toEqual(["off", "off"]); // a weekend after the change
	});
});

describe("flexible habits (target per week)", () => {
	// weeks start on Monday: 2-8 Nov, 9-15 Nov (today is Thursday 12)
	const flex = (entries: Record<string, HabitState>) => log([{ from: "2026-11-02", rule: "every week", target: 3 }], entries);

	it("judges whole weeks against the target", () => {
		const units = habitUnits(flex({ ...done("2026-11-02", "2026-11-04", "2026-11-06"), ...done("2026-11-09", "2026-11-10") }), TODAY, 1);
		expect(units.map((u) => [u.start, u.result, u.done])).toEqual([
			["2026-11-02", "met", 3],
			["2026-11-09", "pending", 2],
		]);
	});

	it("an unmet finished week is a miss and resets the streak; the week still running does not", () => {
		const week1 = habitStats(flex(done("2026-11-02", "2026-11-04")), TODAY, 1); // 2 of 3, week over
		expect(week1).toMatchObject({ current: 0, unit: "week" });
		const met = habitStats(flex({ ...done("2026-11-02", "2026-11-04", "2026-11-06"), ...done("2026-11-09", "2026-11-10", "2026-11-11") }), TODAY, 1);
		expect(met.current).toBe(2);
		expect(met.best).toBe(2);
		expect(met.rate30).toBe(1);
	});

	it("the heatmap marks done days and nothing else", () => {
		const l = flex(done("2026-11-03"));
		expect(habitDays(l, "2026-11-02", "2026-11-04", TODAY).map((d) => d.state)).toEqual(["off", "done", "off"]);
	});

	it("a target on a month counts the calendar month", () => {
		const l = log([{ from: "2026-10-01", rule: "every month", target: 2 }], done("2026-10-05", "2026-10-20", "2026-11-03"));
		const units = habitUnits(l, TODAY, 1);
		expect(units.map((u) => [u.start, u.kind, u.result])).toEqual([
			["2026-10-01", "month", "met"],
			["2026-11-01", "month", "pending"],
		]);
	});

	it("the week starts where the setting says", () => {
		const l = log([{ from: "2026-11-01", rule: "every week", target: 2 }], done("2026-11-01", "2026-11-02")); // Sunday + Monday
		expect(habitUnits(l, "2026-11-08", 0)[0]).toMatchObject({ start: "2026-11-01", result: "met", done: 2 });
		// with Monday-first weeks the Sunday belongs to the week before: one check there, one in the next
		expect(habitUnits(l, "2026-11-08", 1).map((u) => [u.start, u.done, u.result])).toEqual([
			["2026-10-26", 1, "skip"], // it started on the last day of that week
			["2026-11-02", 1, "pending"],
		]);
	});
});

describe("done on another day", () => {
	const T = "2026-12-22"; // Tuesday
	const stats = (schedule: ScheduleSeg[], entries: Record<string, HabitState>, on = T) => habitStats(log(schedule, entries), on, 1);

	it("a Monday habit always done on Tuesday is met", () => {
		const s = stats([{ from: "2026-10-26", rule: "every week" }], done(...Array.from({ length: 8 }, (_, k) => addDays("2026-10-27", 7 * k))));
		expect(s).toMatchObject({ current: 8, best: 8, rate30: 1, unit: "time" });
	});

	it("postponing once does not put every later day out of step", () => {
		const days = [...Array.from({ length: 5 }, (_, i) => addDays("2026-11-01", 2 * i)), ...Array.from({ length: 21 }, (_, i) => addDays("2026-11-12", 2 * i))];
		const s = stats([{ from: "2026-11-01", rule: "every 2 days" }], done(...days));
		expect(s.current).toBe(26);
		expect(s.rateAll).toBe(1);
	});

	it("a time that was never done is still a miss", () => {
		const s = stats([{ from: "2026-11-30", rule: "every week on Monday" }], done("2026-12-01", "2026-12-15"));
		expect(habitUnits(log([{ from: "2026-11-30", rule: "every week on Monday" }], done("2026-12-01", "2026-12-15")), T, 1).map((u) => u.result)).toEqual(["met", "missed", "met", "pending"]);
		expect(s.current).toBe(1);
		expect(s.rate30).toBeCloseTo(2 / 3);
	});

	it("done early meets the next time, and only one ahead", () => {
		const units = habitUnits(log([{ from: "2026-12-07", rule: "every week on Monday" }], done("2026-12-07", "2026-12-09", "2026-12-10")), T, 1);
		expect(units.map((u) => u.result)).toEqual(["met", "met", "pending"]);
	});

	it("a skip on another day excuses the time it stands for", () => {
		expect(habitUnits(log([{ from: "2026-12-14", rule: "every week on Monday" }], { "2026-12-16": "skip" }), T, 1).map((u) => u.result)).toEqual(["skip", "pending"]);
	});

	it("when done counts from the last time", () => {
		const every3 = Array.from({ length: 11 }, (_, i) => addDays("2026-11-21", 3 * i)); // … 2026-12-21
		expect(stats([{ from: "2026-11-21", rule: "every 3 days when done" }], done(...every3))).toMatchObject({ current: 11, rate30: 1 });
		// five days apart: late, but before it would have come round again
		expect(stats([{ from: "2026-12-01", rule: "every 3 days when done" }], done("2026-12-01", "2026-12-06", "2026-12-11", "2026-12-16", "2026-12-21")).current).toBe(5);
		// a gap of ten days is a miss
		expect(stats([{ from: "2026-12-01", rule: "every 3 days when done" }], done("2026-12-01", "2026-12-11", "2026-12-21"))).toMatchObject({ current: 1 });
	});

	it("created for tomorrow and done today", () => {
		expect(stats([{ from: "2026-12-23", rule: "every day" }], done(T))).toMatchObject({ current: 1, rate30: 1, totalDone: 1 });
	});

	it("completing every rule on time is 100 %", () => {
		const rules = ["every day", "every 2 days", "every 3 days", "every weekday", "every week", "every 2 weeks", "every week on Monday, Friday", "every 2 weeks on Monday, Friday", "every month", "every month on the 31st", "every month on the last", "every month on the 2nd Tuesday", "every 3 months", "every year", "every 4 days when done", "every month when done"];
		for (const text of rules) {
			for (const start of ["2024-01-05", "2026-01-07", "2026-01-31", "2024-02-29"]) {
				const days: string[] = [];
				for (let d: string | null = start; d && d <= T; d = nextOccurrence(text, d, d)) days.push(d);
				const s = stats([scheduleSeg(start, text)], done(...days));
				expect([text, start, s.rateAll, s.current]).toEqual([text, start, 1, days.length]);
			}
		}
	});
});

describe("changes and partial periods", () => {
	const T = "2026-12-22";

	it("a streak of days does not go on as weeks", () => {
		const l = log(
			[
				{ from: "2026-10-23", rule: "every day" },
				{ from: "2026-12-07", rule: "every week", target: 3 },
			],
			done(...range("2026-10-23", 45), "2026-12-08", "2026-12-10", "2026-12-12", "2026-12-15", "2026-12-17", "2026-12-19"),
		);
		expect(habitStats(l, T, 1)).toMatchObject({ current: 2, best: 2, unit: "week" });
	});

	it("a week that started before the habit is not a miss, and counts when met", () => {
		const born = (entries: Record<string, HabitState>, target: number) => habitUnits(log([{ from: "2026-12-12", rule: "every week", target }], entries), T, 1)[0].result;
		expect(born(done("2026-12-12", "2026-12-13"), 5)).toBe("skip");
		expect(born(done("2026-12-12", "2026-12-13"), 2)).toBe("met");
	});

	it("skips lower what a flexible week asks for", () => {
		const week = (entries: Record<string, HabitState>) => habitUnits(log([{ from: "2026-12-14", rule: "every week", target: 5 }], entries), T, 1)[0].result;
		const three = done("2026-12-14", "2026-12-15", "2026-12-16");
		expect(week({ ...three, "2026-12-17": "skip", "2026-12-18": "skip" })).toBe("met");
		expect(week({ ...three, "2026-12-17": "skip" })).toBe("missed");
	});

	it("a weekly time still open when the schedule turns flexible is not a miss", () => {
		const l = log(
			[
				{ from: "2026-12-07", rule: "every week on Monday" },
				{ from: "2026-12-16", rule: "every week", target: 2 },
			],
			done("2026-12-07", "2026-12-16", "2026-12-18"),
		);
		expect(habitUnits(l, T, 1).map((u) => [u.start, u.result])).toEqual([
			["2026-12-07", "met"],
			["2026-12-14", "skip"],
			["2026-12-14", "met"],
			["2026-12-21", "pending"],
		]);
	});

	it("weekdays never pass 100 %", () => {
		const s = habitStats(log([{ from: "2026-12-14", rule: "every week on Monday" }], done("2026-11-30", "2026-12-07", "2026-12-14")), T, 1);
		for (const d of s.weekdays) expect(d.done).toBeLessThanOrEqual(d.expected);
	});

	it("compares the last 30 days with the 30 before", () => {
		const s = habitStats(log([{ from: "2026-10-01", rule: "every day" }], done(...range("2026-11-23", 30))), T, 1);
		expect([s.rate30, s.rate30Before]).toEqual([1, 0]);
	});
});

describe("the page", () => {
	const daily = (entries: Record<string, HabitState> = {}) => log([{ from: "2026-11-01", rule: "every day" }], entries);

	it("splits habits into today, the rest and the ended ones", () => {
		expect(habitSection(daily(), { live: true, date: TODAY }, TODAY)).toBe("today");
		expect(habitSection(daily(), { live: true, date: "2026-11-09" }, TODAY)).toBe("today");
		expect(habitSection(daily(), { live: true, date: "2026-11-13" }, TODAY)).toBe("rest");
		expect(habitSection(daily(done(TODAY)), { live: true, date: "2026-11-13" }, TODAY)).toBe("today"); // done: it stays, ticked
		expect(habitSection(daily(), { live: false, date: TODAY }, TODAY)).toBe("ended");
		expect(habitSection(daily(), undefined, TODAY)).toBe("ended");
	});

	it("counts the habits of today that are still to be done", () => {
		const due = () => ({ live: true, date: TODAY });
		const logs = [daily(), daily(done(TODAY)), daily({ [TODAY]: "skip" })];
		expect(habitsPending(logs, due, TODAY)).toBe(1);
		expect(habitsPending([daily()], () => ({ live: true, date: "2026-11-13" }), TODAY)).toBe(0);
		expect(habitsPending([daily()], () => undefined, TODAY)).toBe(0);
	});

	it("counts the running period of a flexible habit", () => {
		expect(flexProgress(log([{ from: "2026-11-02", rule: "every week", target: 3 }], done("2026-11-06", "2026-11-09", "2026-11-10")), TODAY, 1)).toEqual({ done: 2, target: 3, unit: "week" });
		expect(flexProgress(daily(), TODAY, 1)).toBeNull();
	});

	it("draws a habit judged by the month by month", () => {
		const s = rateSeries(log([{ from: "2026-10-01", rule: "every month", target: 2 }], done("2026-10-05", "2026-10-20")), TODAY, 1);
		expect(s.by).toBe("month");
		expect(s.points).toHaveLength(12);
		expect(s.points.slice(-3).map((p) => [p.start, p.rate])).toEqual([["2026-09-01", null], ["2026-10-01", 1], ["2026-11-01", null]]);
	});
});

describe("series and summary", () => {
	it("weeklyRates gives one rate per week, null before the habit started", () => {
		const l = log([{ from: "2026-11-02", rule: "every day" }], done(...range("2026-11-02", 7)));
		const r = weeklyRates(l, TODAY, 1, 4);
		expect(r.map((w) => w.start)).toEqual(["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"]);
		expect(r[0].rate).toBeNull();
		expect(r[2].rate).toBe(1);
		expect(r[3].rate).toBe(0); // 9, 10, 11 missed (today still open)
	});

	it("summarize orders habits by title", () => {
		const a = { ...log([{ from: "2026-11-01", rule: "every day" }], done("2026-11-12"), "Zeta"), id: "hb-zzzzzz" };
		const b = { ...log([{ from: "2026-11-01", rule: "every week", target: 3 }], {}, "Alfa"), id: "hb-bbbbbb" };
		const rows = summarize([a, b], TODAY, 1);
		expect(rows.map((r) => r.title)).toEqual(["Alfa", "Zeta"]);
		expect(rows[0].target).toBe(3);
	});
});

describe("habits layout", () => {
	const row = (title: string, project: string | undefined, goal: string | undefined, current: number, rate30: number | null): HabitListRow => ({
		id: title,
		title,
		project,
		goal,
		stats: { current, best: current, rate30, rate30Before: null, rate90: null, rateYear: null, rateAll: null, totalDone: current, unit: "day", weekdays: [] },
	});

	it("keeps a saved mode and fills in the rest", () => {
		expect(habitsLayoutOf({ mode: "line" })).toEqual({ ...DEFAULT_HABITS_LAYOUT, mode: "line" });
		expect(habitsLayoutOf(undefined).groupBy).toBe("none");
	});

	it("filters by project and goal, including habits that have neither", () => {
		const rows = [row("A", "Casa", "Salud"), row("B", undefined, "Salud"), row("C", "Casa", undefined)];
		expect(filterHabits(rows, { ...DEFAULT_HABITS_LAYOUT, project: "Casa" }).map((r) => r.title)).toEqual(["A", "C"]);
		expect(filterHabits(rows, { ...DEFAULT_HABITS_LAYOUT, goal: "\u0000" }).map((r) => r.title)).toEqual(["C"]);
	});

	it("sorts by streak and rate, and leaves a missing value last", () => {
		const rows = [row("A", "Casa", undefined, 1, 0.2), row("B", undefined, undefined, 4, null), row("C", "Casa", undefined, 4, 0.9)];
		expect(sortHabits(rows, { ...DEFAULT_HABITS_LAYOUT, sortBy: "streak", descending: true }).map((r) => r.title)).toEqual(["B", "C", "A"]);
		expect(sortHabits(rows, { ...DEFAULT_HABITS_LAYOUT, sortBy: "rate", descending: true }).map((r) => r.title)).toEqual(["C", "A", "B"]);
	});

	it("groups by project, with the ones that have none last", () => {
		const rows = [row("A", "Casa", undefined, 0, null), row("B", undefined, undefined, 0, null), row("C", "Viaje", undefined, 0, null)];
		expect(groupHabits(rows, { ...DEFAULT_HABITS_LAYOUT, groupBy: "project" }).map((g) => g.key)).toEqual(["Casa", "Viaje", ""]);
	});
});
