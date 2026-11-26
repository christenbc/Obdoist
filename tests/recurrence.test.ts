import { describe, expect, it } from "vitest";
import { nextOccurrence, parseRecurrence, repeatSuggestions, ruleToText, typedSuggestions } from "../src/recurrence";

describe("parseRecurrence", () => {
	it("parses the basic forms", () => {
		expect(parseRecurrence("every day")).toMatchObject({ unit: "day", interval: 1 });
		expect(parseRecurrence("every 3 weeks")).toMatchObject({ unit: "week", interval: 3 });
		expect(parseRecurrence("every other day")).toMatchObject({ unit: "day", interval: 2 });
		expect(parseRecurrence("every weekday")?.weekdays).toEqual([1, 2, 3, 4, 5]);
		expect(parseRecurrence("every monday and friday")?.weekdays).toEqual([1, 5]);
		expect(parseRecurrence("every day when done")?.whenDone).toBe(true);
		expect(parseRecurrence("every day until 2026-12-31")).toMatchObject({ unit: "day", until: "2026-12-31" });
		expect(parseRecurrence("every week on Monday when done until 2026-06-01")).toMatchObject({ weekdays: [1], whenDone: true, until: "2026-06-01" });
		expect(parseRecurrence("every day until 2026-02-31")).toBeNull();
		expect(parseRecurrence("hello")).toBeNull();
	});
	it("parses 'on' clauses", () => {
		expect(parseRecurrence("every week on Thursday")).toMatchObject({ unit: "week", weekdays: [4] });
		expect(parseRecurrence("every 2 weeks on Monday, Wednesday")).toMatchObject({ interval: 2, weekdays: [1, 3] });
		expect(parseRecurrence("every month on the 12th")).toMatchObject({ unit: "month", monthDay: 12 });
		expect(parseRecurrence("every month on the last")).toMatchObject({ monthDay: -1 });
		expect(parseRecurrence("every month on the 2nd Thursday")).toMatchObject({ nth: { n: 2, weekday: 4 } });
		expect(parseRecurrence("every month on the last Friday")).toMatchObject({ nth: { n: -1, weekday: 5 } });
		expect(parseRecurrence("every day on the 3rd")).toBeNull();
		expect(parseRecurrence("every month on the 40th")).toBeNull();
	});
	it("round-trips through ruleToText", () => {
		for (const t of [
			"every day",
			"every 2 weeks on Monday, Wednesday",
			"every week on Thursday",
			"every weekday",
			"every month on the 12th",
			"every 3 months on the last",
			"every month on the 2nd Thursday",
			"every year when done",
			"every day until 2026-12-31",
			"every weekday when done until 2026-06-01",
		]) {
			expect(ruleToText(parseRecurrence(t)!)).toBe(t);
		}
	});
});

describe("nextOccurrence", () => {
	it("keeps working for simple rules", () => {
		expect(nextOccurrence("every day", "2026-11-12", "2026-11-12")).toBe("2026-11-13");
		expect(nextOccurrence("every week", "2026-11-12", "2026-11-12")).toBe("2026-11-19");
		expect(nextOccurrence("every weekday", "2026-11-13", "2026-11-13")).toBe("2026-11-16");
	});
	it("honours the interval with weekdays", () => {
		// Mon 2026-11-09 → Wed same week, then two weeks later
		expect(nextOccurrence("every 2 weeks on Monday, Wednesday", "2026-11-09", "2026-11-09")).toBe("2026-11-11");
		expect(nextOccurrence("every 2 weeks on Monday, Wednesday", "2026-11-11", "2026-11-11")).toBe("2026-11-23");
	});
	it("handles day of month, last day and n-th weekday", () => {
		expect(nextOccurrence("every month on the 12th", "2026-11-12", "2026-11-12")).toBe("2026-12-12");
		expect(nextOccurrence("every month on the 31st", "2026-01-31", "2026-01-31")).toBe("2026-02-28");
		expect(nextOccurrence("every month on the last", "2026-11-30", "2026-11-30")).toBe("2026-12-31");
		expect(nextOccurrence("every month on the 2nd Thursday", "2026-11-12", "2026-11-12")).toBe("2026-12-10");
		expect(nextOccurrence("every month on the last Friday", "2026-11-27", "2026-11-27")).toBe("2026-12-25");
		expect(nextOccurrence("every 2 months on the 12th", "2026-11-12", "2026-11-12")).toBe("2027-01-12");
	});
	it("completing late schedules the next one in the future", () => {
		expect(nextOccurrence("every month on the 12th", "2026-09-12", "2026-11-14")).toBe("2026-12-12");
	});
	it("stops on the end date, which still counts", () => {
		expect(nextOccurrence("every day until 2026-11-13", "2026-11-12", "2026-11-12")).toBe("2026-11-13");
		expect(nextOccurrence("every day until 2026-11-12", "2026-11-12", "2026-11-12")).toBeNull();
		expect(nextOccurrence("every week until 2026-11-18", "2026-11-12", "2026-11-12")).toBeNull();
	});
});

describe("suggestions", () => {
	it("are built from the date", () => {
		const s = repeatSuggestions("2026-11-12").map((o) => o.rule);
		expect(s).toEqual([
			"every day",
			"every week on Thursday",
			"every weekday",
			"every month on the 12th",
			"every month on the 2nd Thursday",
			"every year",
		]);
		expect(repeatSuggestions("2026-11-26").map((o) => o.rule)).toContain("every month on the last Thursday");
		for (const o of repeatSuggestions("2026-11-12")) expect(parseRecurrence(o.rule)).not.toBeNull();
	});
	it("complete typed numbers", () => {
		expect(typedSuggestions("3").map((o) => o.rule)).toEqual(["every 3 days", "every 3 weeks", "every 3 months", "every 3 years"]);
		expect(typedSuggestions("1")).toEqual([]);
		expect(typedSuggestions("abc")).toEqual([]);
	});
});
