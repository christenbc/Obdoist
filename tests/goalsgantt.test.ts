import { describe, expect, it } from "vitest";
import { buildAxis } from "../src/gantt";
import { GOAL_AXIS_LIMITS, goalDragPatch, goalSpan } from "../src/goalsgantt";

describe("goalSpan", () => {
	it("runs from start to end, whichever order they are written in", () => {
		expect(goalSpan({ start: "2026-01-01", end: "2026-12-31" })).toEqual({ start: "2026-01-01", end: "2026-12-31" });
		expect(goalSpan({ start: "2026-12-31", end: "2026-01-01" })).toEqual({ start: "2026-01-01", end: "2026-12-31" });
	});

	it("makes a one-day bar from a single date, and none without dates", () => {
		expect(goalSpan({ end: "2026-11-30" })).toEqual({ start: "2026-11-30", end: "2026-11-30" });
		expect(goalSpan({ start: "2026-03-01" })).toEqual({ start: "2026-03-01", end: "2026-03-01" });
		expect(goalSpan({})).toBeUndefined();
	});
});

describe("goalDragPatch", () => {
	const g = { start: "2026-04-01", end: "2026-11-30" };

	it("moves both dates by the same days, and only the ones that exist", () => {
		expect(goalDragPatch(g, "move", 7)).toEqual({ start: "2026-04-08", end: "2026-12-07" });
		expect(goalDragPatch({ end: "2026-11-30" }, "move", -2)).toEqual({ end: "2026-11-28" });
	});

	it("resizes one edge, never past the other", () => {
		expect(goalDragPatch(g, "start", -10)).toEqual({ start: "2026-03-22" });
		expect(goalDragPatch(g, "start", 400)).toEqual({ start: "2026-11-30" });
		expect(goalDragPatch(g, "end", 30)).toEqual({ end: "2026-12-30" });
		expect(goalDragPatch(g, "end", -400)).toEqual({ end: "2026-04-01" });
	});

	it("gives a goal with one date its other end, and does nothing for no movement or no dates", () => {
		expect(goalDragPatch({ end: "2026-11-30" }, "start", -14)).toEqual({ start: "2026-11-16" });
		expect(goalDragPatch({ start: "2026-03-01" }, "end", 10)).toEqual({ end: "2026-03-11" });
		expect(goalDragPatch(g, "move", 0)).toEqual({});
		expect(goalDragPatch({}, "move", 3)).toEqual({});
	});
});

describe("the goals axis", () => {
	it("reaches further than the task Gantt, so a goal from January still starts on the page in November", () => {
		const spans = [{ start: "2025-01-15", end: "2026-12-31" }];
		const tasks = buildAxis(spans, "2026-11-20", "month");
		const goals = buildAxis(spans, "2026-11-20", "month", GOAL_AXIS_LIMITS);
		expect(tasks.first > "2025-01-15").toBe(true);
		expect(goals.first <= "2025-01-15").toBe(true);
	});
});
