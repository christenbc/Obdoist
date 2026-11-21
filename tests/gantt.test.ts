import { describe, expect, it } from "vitest";
import { patchLine } from "../src/codec";
import { barDragPatch, buildAxis, dateAt, resizeEndPatch, resizeStartPatch, shiftPatch, spanDays, taskSpan, weekGridOffset, xOf } from "../src/gantt";

const apply = (line: string, patch: object) => patchLine(line, patch);

describe("taskSpan", () => {
	it("covers the earliest to the latest of 🛫 ⏳ 📅", () => {
		expect(taskSpan({ scheduled: "2026-11-12" })).toEqual({ start: "2026-11-12", end: "2026-11-12", date: "2026-11-12", deadline: undefined });
		expect(taskSpan({ scheduled: "2026-11-12", due: "2026-11-20" })).toMatchObject({ start: "2026-11-12", end: "2026-11-20", date: "2026-11-12", deadline: "2026-11-20" });
		expect(taskSpan({ start: "2026-11-10", scheduled: "2026-11-12", due: "2026-11-20" })).toMatchObject({ start: "2026-11-10", end: "2026-11-20" });
		expect(taskSpan({ start: "2026-11-10", scheduled: "2026-11-12" })).toMatchObject({ start: "2026-11-10", end: "2026-11-12" });
	});
	it("a repeating task does not stretch to its deadline", () => {
		expect(taskSpan({ scheduled: "2026-11-12", due: "2026-11-20", recurrence: "every week" })).toEqual({
			start: "2026-11-12",
			end: "2026-11-12",
			date: "2026-11-12",
			deadline: undefined,
		});
		expect(taskSpan({ start: "2026-11-10", scheduled: "2026-11-12", due: "2026-11-20", recurrence: "every week" })).toMatchObject({
			start: "2026-11-10",
			end: "2026-11-12",
			deadline: undefined,
		});
		expect(resizeEndPatch({ scheduled: "2026-11-12", recurrence: "every day" }, "2026-11-16")).toEqual({});
	});
	it("treats a lone 📅 as a one-day date and ignores undated tasks", () => {
		expect(taskSpan({ due: "2026-11-20" })).toEqual({ start: "2026-11-20", end: "2026-11-20", date: "2026-11-20", deadline: undefined });
		expect(taskSpan({})).toBeUndefined();
	});
	it("counts days inclusively", () => {
		expect(spanDays(taskSpan({ scheduled: "2026-11-12" })!)).toBe(1);
		expect(spanDays(taskSpan({ scheduled: "2026-11-12", due: "2026-11-14" })!)).toBe(3);
	});
});

describe("shiftPatch", () => {
	it("moves every date by the same amount in one write", () => {
		const line = "- [ ] a 🛫 2026-11-10 ⏳ 2026-11-12 📅 2026-11-20";
		const x = { start: "2026-11-10", scheduled: "2026-11-12", due: "2026-11-20" };
		expect(apply(line, shiftPatch(x, 3))).toBe("- [ ] a 🛫 2026-11-13 ⏳ 2026-11-15 📅 2026-11-23");
		expect(apply(line, shiftPatch(x, -2))).toBe("- [ ] a 🛫 2026-11-08 ⏳ 2026-11-10 📅 2026-11-18");
		expect(shiftPatch(x, 0)).toEqual({});
	});
	it("moves a lone 📅 (the task's date) and a lone ⏳", () => {
		expect(apply("- [ ] a 📅 2026-11-20", shiftPatch({ due: "2026-11-20" }, 1))).toBe("- [ ] a 📅 2026-11-21");
		expect(apply("- [ ] a ⏳ 2026-11-20", shiftPatch({ scheduled: "2026-11-20" }, -1))).toBe("- [ ] a ⏳ 2026-11-19");
	});
});

describe("resizing", () => {
	it("left edge writes 🛫, never after the date; equal to the date removes it", () => {
		expect(apply("- [ ] a ⏳ 2026-11-12", resizeStartPatch({ scheduled: "2026-11-12" }, "2026-11-09"))).toBe("- [ ] a ⏳ 2026-11-12 🛫 2026-11-09");
		expect(apply("- [ ] a 🛫 2026-11-09 ⏳ 2026-11-12", resizeStartPatch({ start: "2026-11-09", scheduled: "2026-11-12" }, "2026-11-12"))).toBe("- [ ] a ⏳ 2026-11-12");
		expect(resizeStartPatch({ scheduled: "2026-11-12" }, "2026-11-12")).toEqual({});
		expect(resizeStartPatch({ scheduled: "2026-11-12" }, "2026-11-15")).toEqual({}); // clamped to the date, nothing to write
	});
	it("right edge writes 📅, never before the date; equal to the date removes it", () => {
		expect(apply("- [ ] a ⏳ 2026-11-12", resizeEndPatch({ scheduled: "2026-11-12" }, "2026-11-16"))).toBe("- [ ] a ⏳ 2026-11-12 📅 2026-11-16");
		expect(apply("- [ ] a ⏳ 2026-11-12 📅 2026-11-20", resizeEndPatch({ scheduled: "2026-11-12", due: "2026-11-20" }, "2026-11-18"))).toBe("- [ ] a ⏳ 2026-11-12 📅 2026-11-18");
		expect(apply("- [ ] a ⏳ 2026-11-12 📅 2026-11-20", resizeEndPatch({ scheduled: "2026-11-12", due: "2026-11-20" }, "2026-11-05"))).toBe("- [ ] a ⏳ 2026-11-12");
	});
	it("a lone 📅 is kept as the date (⏳) when its right edge is extended", () => {
		expect(apply("- [ ] a 📅 2026-11-12", resizeEndPatch({ due: "2026-11-12" }, "2026-11-16"))).toBe("- [ ] a 📅 2026-11-16 ⏳ 2026-11-12");
		expect(resizeEndPatch({ due: "2026-11-12" }, "2026-11-12")).toEqual({});
	});
	it("applies one drag to a task of its own", () => {
		expect(barDragPatch({ scheduled: "2026-11-12", due: "2026-11-14" }, "move", 2)).toEqual({ scheduled: "2026-11-14", due: "2026-11-16" });
		expect(barDragPatch({ scheduled: "2026-11-12" }, "move", 0)).toEqual({});
		expect(barDragPatch({}, "move", 3)).toEqual({});
	});
	it("a task with only 🛫 gets a date at the dragged end", () => {
		expect(resizeEndPatch({ start: "2026-11-10" }, "2026-11-14")).toEqual({ due: "2026-11-14" });
		expect(resizeEndPatch({ start: "2026-11-10" }, "2026-11-08")).toEqual({ due: "2026-11-10" });
	});
});

describe("axis", () => {
	const today = "2026-11-11";
	it("spans bars plus a week before and a month after today, with padding", () => {
		const a = buildAxis([], today, "week");
		expect(a.first).toBe("2026-11-02");
		expect(a.last).toBe("2026-12-13");
		expect(a.days).toBe(42);
		expect(a.dayPx).toBe(16);
		const b = buildAxis([{ start: "2026-10-01", end: "2027-01-31" }], today, "day");
		expect(b.first).toBe("2026-09-29");
		expect(b.last).toBe("2027-02-02");
		expect(b.dayPx).toBe(36);
	});
	it("clamps absurd ranges", () => {
		const a = buildAxis([{ start: "2015-01-01", end: "2040-01-01" }], today, "month");
		expect(a.days).toBeLessThanOrEqual(545);
		expect(a.first <= today && a.last >= today).toBe(true);
	});
	it("maps dates to pixels and back", () => {
		const a = buildAxis([], today, "day");
		expect(xOf(a, a.first)).toBe(0);
		expect(xOf(a, "2026-11-11")).toBe(9 * 36);
		expect(xOf(a, "1999-01-01")).toBe(0); // clamped
		expect(dateAt(a, 9 * 36 + 5)).toBe("2026-11-11");
		expect(dateAt(a, -50)).toBe(a.first);
	});
	it("aligns week grid lines with the week start", () => {
		const a = buildAxis([], today, "day"); // first = Mon 2026-11-02
		expect(weekGridOffset(a, 1)).toBe(0);
		expect(weekGridOffset(a, 0)).toBe(6 * 36); // Sundays: next one is 6 days later
	});
});
