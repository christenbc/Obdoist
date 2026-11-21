import { describe, expect, it } from "vitest";
import { patchLine } from "../src/codec";
import { datePatch, detailDatePatch, scheduleFromTitle, taskDate, taskDeadline, UNLINKED_SCHEDULE } from "../src/taskdates";

describe("task date and deadline", () => {
	it("⏳ is the date and 📅 only a deadline when both exist", () => {
		expect(taskDate({ scheduled: "2026-11-12", due: "2026-11-20" })).toBe("2026-11-12");
		expect(taskDeadline({ scheduled: "2026-11-12", due: "2026-11-20" })).toBe("2026-11-20");
		// 📅 alone is the date (older notes, other tools), not a deadline
		expect(taskDate({ due: "2026-11-20" })).toBe("2026-11-20");
		expect(taskDeadline({ due: "2026-11-20" })).toBeUndefined();
		expect(taskDate({})).toBeUndefined();
		// a repeating task has a date, never a deadline
		expect(taskDeadline({ scheduled: "2026-11-12", due: "2026-11-20", recurrence: "every week" })).toBeUndefined();
		expect(taskDate({ scheduled: "2026-11-12", due: "2026-11-20", recurrence: "every week" })).toBe("2026-11-12");
	});

	it("datePatch writes ⏳ and migrates 📅-only tasks", () => {
		const apply = (line: string, task: { scheduled?: string; due?: string; recurrence?: string }, date: string | null) => patchLine(line, datePatch(task, date));
		expect(apply("- [ ] a", {}, "2026-11-12")).toBe("- [ ] a ⏳ 2026-11-12");
		expect(apply("- [ ] a ⏳ 2026-11-12 📅 2026-11-20", { scheduled: "2026-11-12", due: "2026-11-20" }, "2026-11-13")).toBe("- [ ] a ⏳ 2026-11-13 📅 2026-11-20");
		expect(apply("- [ ] a 📅 2026-11-20", { due: "2026-11-20" }, "2026-11-13")).toBe("- [ ] a ⏳ 2026-11-13");
		// clearing removes the date but never the deadline
		expect(apply("- [ ] a ⏳ 2026-11-12 📅 2026-11-20", { scheduled: "2026-11-12", due: "2026-11-20" }, null)).toBe("- [ ] a 📅 2026-11-20");
		expect(apply("- [ ] a 📅 2026-11-20", { due: "2026-11-20" }, null)).toBe("- [ ] a");
		// clearing the date of a repeating task also drops the deadline, so the old 📅 does not become the date
		expect(apply("- [ ] a 🔁 every week ⏳ 2026-11-12 📅 2026-11-20", { scheduled: "2026-11-12", due: "2026-11-20", recurrence: "every week" }, null)).toBe("- [ ] a 🔁 every week");
	});

	it("detail dialog: date and deadline fields", () => {
		const run = (line: string, task: { scheduled?: string; due?: string }, draft: { date: string; deadline: string }, base: { date: string; deadline: string }) =>
			patchLine(line, detailDatePatch(task, draft, base));
		const both = { scheduled: "2026-11-12", due: "2026-11-20" };
		const line = "- [ ] a ⏳ 2026-11-12 📅 2026-11-20";
		const base = { date: "2026-11-12", deadline: "2026-11-20" };
		expect(run(line, both, base, base)).toBe(line); // nothing changed
		expect(run(line, both, { ...base, deadline: "2026-11-25" }, base)).toBe("- [ ] a ⏳ 2026-11-12 📅 2026-11-25");
		expect(run(line, both, { ...base, deadline: "" }, base)).toBe("- [ ] a ⏳ 2026-11-12");
		expect(run(line, both, { ...base, date: "2026-11-14" }, base)).toBe("- [ ] a ⏳ 2026-11-14 📅 2026-11-20");
		// 📅-only task: its 📅 shows as the date; editing the date migrates it to ⏳
		const legacy = { due: "2026-11-20" };
		const lbase = { date: "2026-11-20", deadline: "" };
		expect(run("- [ ] a 📅 2026-11-20", legacy, { date: "2026-11-22", deadline: "" }, lbase)).toBe("- [ ] a ⏳ 2026-11-22");
		// ...and adding a deadline keeps the old date as ⏳ and turns the deadline into 📅
		expect(run("- [ ] a 📅 2026-11-20", legacy, { date: "2026-11-20", deadline: "2026-11-30" }, lbase)).toBe("- [ ] a 📅 2026-11-30 ⏳ 2026-11-20"); // order is irrelevant to Tasks
	});
});

describe("schedule follows a rewritten title", () => {
	const now = new Date(2026, 10, 17, 12, 0, 0); // Tue 17 Nov 2026
	const title = "hacer las cosas el 6 de agosto para el año siguiente a las 18:00";

	it("moves the date and the time, and leaves the words in place", () => {
		const draft = { date: "2027-08-07", time: "09:00", recurrence: "" };
		const linked = scheduleFromTitle(title, draft, { ...UNLINKED_SCHEDULE }, now);
		expect(draft).toEqual({ date: "2027-08-06", time: "18:00", recurrence: "" });
		expect(linked).toEqual({ date: true, time: true, recurrence: false });
	});

	it("keeps a saved date when the title never stated one", () => {
		const draft = { date: "2027-08-07", time: "18:00", recurrence: "every week" };
		const linked = scheduleFromTitle("hacer las cosas", draft, { ...UNLINKED_SCHEDULE }, now);
		expect(draft).toEqual({ date: "2027-08-07", time: "18:00", recurrence: "every week" });
		expect(linked).toEqual(UNLINKED_SCHEDULE);
	});

	it("clears a date the title used to state and no longer does", () => {
		const draft = { date: "2027-08-06", time: "18:00", recurrence: "every monday" };
		const linked = scheduleFromTitle("hacer las cosas", draft, { date: true, time: true, recurrence: true }, now);
		expect(draft).toEqual({ date: "", time: "", recurrence: "" });
		expect(linked).toEqual(UNLINKED_SCHEDULE);
	});

	it("reads a repeat out of the name and dates it", () => {
		const draft = { date: "", time: "", recurrence: "" };
		const linked = scheduleFromTitle("regar cada lunes", draft, { ...UNLINKED_SCHEDULE }, now);
		expect(draft).toMatchObject({ date: "2026-11-23", recurrence: "every monday" });
		expect(linked.recurrence).toBe(true);
	});
});
