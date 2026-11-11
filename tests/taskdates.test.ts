import { describe, expect, it } from "vitest";
import { patchLine } from "../src/codec";
import { datePatch, detailDatePatch, taskDate, taskDeadline } from "../src/taskdates";

describe("task date and deadline", () => {
	it("⏳ is the date and 📅 only a deadline when both exist", () => {
		expect(taskDate({ scheduled: "2026-11-12", due: "2026-11-20" })).toBe("2026-11-12");
		expect(taskDeadline({ scheduled: "2026-11-12", due: "2026-11-20" })).toBe("2026-11-20");
		// 📅 alone is the date (older notes, other tools), not a deadline
		expect(taskDate({ due: "2026-11-20" })).toBe("2026-11-20");
		expect(taskDeadline({ due: "2026-11-20" })).toBeUndefined();
		expect(taskDate({})).toBeUndefined();
	});

	it("datePatch writes ⏳ and migrates 📅-only tasks", () => {
		const apply = (line: string, task: { scheduled?: string; due?: string }, date: string | null) => patchLine(line, datePatch(task, date));
		expect(apply("- [ ] a", {}, "2026-11-12")).toBe("- [ ] a ⏳ 2026-11-12");
		expect(apply("- [ ] a ⏳ 2026-11-12 📅 2026-11-20", { scheduled: "2026-11-12", due: "2026-11-20" }, "2026-11-13")).toBe("- [ ] a ⏳ 2026-11-13 📅 2026-11-20");
		expect(apply("- [ ] a 📅 2026-11-20", { due: "2026-11-20" }, "2026-11-13")).toBe("- [ ] a ⏳ 2026-11-13");
		// clearing removes the date but never the deadline
		expect(apply("- [ ] a ⏳ 2026-11-12 📅 2026-11-20", { scheduled: "2026-11-12", due: "2026-11-20" }, null)).toBe("- [ ] a 📅 2026-11-20");
		expect(apply("- [ ] a 📅 2026-11-20", { due: "2026-11-20" }, null)).toBe("- [ ] a");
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
