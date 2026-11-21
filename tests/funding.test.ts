import { describe, expect, it } from "vitest";
import { addDays } from "../src/dates";
import { bestDayStreak, doneCount, FUNDING_DONE, FUNDING_STREAK, fundingDue } from "../src/funding";
import type { HabitLog, HabitState } from "../src/habitlog";

const TODAY = "2026-11-12";
const log = (rule: string, days: string[], from = days[0] ?? TODAY): HabitLog => ({
	id: "hb-aaaaaa",
	title: "H",
	schedule: [{ from, rule }],
	entries: new Map(days.map((d) => [d, "done" as HabitState])),
});
const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

describe("fundingDue", () => {
	it("stays quiet under both thresholds", () => {
		expect(fundingDue(FUNDING_DONE - 1, FUNDING_STREAK - 1)).toBe(false);
	});

	it("a streak of seven expected days is enough", () => {
		expect(fundingDue(0, FUNDING_STREAK)).toBe(true);
	});

	it("fifty completed tasks are enough", () => {
		expect(fundingDue(FUNDING_DONE, 0)).toBe(true);
	});
});

describe("what counts", () => {
	it("counts finished tasks and habit days, and leaves out cancelled and recurring lines", () => {
		const tasks = [
			{ done: true, cancelled: false },
			{ done: true, cancelled: true },
			{ done: false, cancelled: false },
			{ done: true, cancelled: false, recurrence: "every day" },
		];
		expect(doneCount(tasks, [log("every day", ["2026-11-01", "2026-11-02"])])).toBe(3);
	});

	it("reads a seven-day streak, and ignores a flexible habit counted in weeks", () => {
		const daily = log("every day", range("2026-11-01", 7));
		expect(bestDayStreak([daily], TODAY, 1)).toBeGreaterThanOrEqual(FUNDING_STREAK);
		const flexible: HabitLog = {
			id: "hb-bbbbbb",
			title: "Flex",
			schedule: [{ from: "2026-10-05", rule: "every week", target: 3 }],
			entries: new Map(range("2026-10-05", 40).map((d) => [d, "done" as HabitState])),
		};
		expect(bestDayStreak([flexible], TODAY, 1)).toBe(0);
	});
});
