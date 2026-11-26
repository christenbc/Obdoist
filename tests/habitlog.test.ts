import { describe, expect, it } from "vitest";
import { parseLine, patchLine, parseFileTasks } from "../src/codec";
import {
	clampFlexCount,
	effectiveTarget,
	flexMax,
	flexibleRule,
	habitPath,
	parseFlexible,
	newHabitId,
	parseHabitLog,
	parseSchedule,
	renderHabitLog,
	scheduleAt,
	scheduleText,
	setEntry,
	updateMeta,
	type HabitLog,
} from "../src/habitlog";

describe("🎯 target and the habit id on the task line", () => {
	it("reads the target and the ^hb- block id, and neither leaks into the title", () => {
		const p = parseLine("- [ ] Correr 🎯 3 🔁 every week ⏳ 2026-11-16 ^hb-a81d40")!;
		expect(p).toMatchObject({ title: "Correr", target: 3, recurrence: "every week", scheduled: "2026-11-16", habitId: "hb-a81d40" });
	});

	it("the rule text stops at 🎯, whichever side it is on", () => {
		expect(parseLine("- [ ] x 🔁 every week 🎯 2")).toMatchObject({ recurrence: "every week", target: 2 });
		expect(parseLine("- [ ] x 🎯 2 🔁 every month")).toMatchObject({ recurrence: "every month", target: 2 });
	});

	it("ignores nonsense targets and block ids that are not habit ids", () => {
		expect(parseLine("- [ ] x 🎯 0")!.target).toBeUndefined();
		expect(parseLine("- [ ] x ^abc123")!.habitId).toBeUndefined();
		expect(parseLine("- [ ] x ^hb-ZZZ")!.habitId).toBeUndefined();
	});

	it("patchLine writes the target after the title and removes it again", () => {
		const line = "- [ ] Correr 🔁 every week ⏳ 2026-11-16";
		const out = patchLine(line, { target: 3 });
		expect(out).toBe("- [ ] Correr 🎯 3 🔁 every week ⏳ 2026-11-16");
		expect(patchLine(out, { target: 4 })).toContain("🎯 4");
		expect(patchLine(out, { target: null })).toBe(line);
	});

	it("keeps priority before the Tasks fields when a target is present", () => {
		const out = patchLine("- [ ] Correr 🎯 3 🔁 every week", { priority: 2 });
		expect(out).toBe("- [ ] Correr 🎯 3 ⏫ 🔁 every week");
	});

	it("patchLine sets, replaces and removes the habit id, but never overwrites a user's block id", () => {
		const line = "- [ ] Meditar 🔁 every day ⏳ 2026-11-16";
		const withId = patchLine(line, { habitId: "hb-3f9a2c" });
		expect(withId).toBe(`${line} ^hb-3f9a2c`);
		expect(patchLine(withId, { status: "x" })).toBe(`- [x] Meditar 🔁 every day ⏳ 2026-11-16 ^hb-3f9a2c`);
		expect(patchLine(withId, { habitId: null })).toBe(line);
		const mine = `${line} ^mine-1`;
		expect(patchLine(mine, { habitId: "hb-3f9a2c" })).toBe(mine);
	});

	it("exposes both on parsed tasks", () => {
		const [t] = parseFileTasks("n.md", "- [ ] Correr 🎯 3 🔁 every week ^hb-a81d40");
		expect(t).toMatchObject({ target: 3, habitId: "hb-a81d40" });
	});
});

describe("schedule text", () => {
	it("a target only counts on a plain every week / every month", () => {
		expect(effectiveTarget("every week", 3)).toBe(3);
		expect(effectiveTarget("every month", 4)).toBe(4);
		expect(effectiveTarget("every day", 3)).toBeUndefined();
		expect(effectiveTarget("every 2 weeks", 3)).toBeUndefined();
		expect(effectiveTarget("every week on Monday", 3)).toBeUndefined();
		expect(effectiveTarget("every week when done", 3)).toBeUndefined();
		expect(effectiveTarget("every week", undefined)).toBeUndefined();
	});

	it("a flexible goal is any count a week or a month can hold", () => {
		expect(flexMax("week")).toBe(7);
		expect(flexMax("month")).toBe(31);
		expect(clampFlexCount("week", 0)).toBe(1);
		expect(clampFlexCount("week", 3.9)).toBe(3);
		expect(clampFlexCount("week", 9)).toBe(7);
		expect(clampFlexCount("month", 40)).toBe(31);
		expect(clampFlexCount("week", Number.NaN)).toBe(1);
		expect(parseFlexible("every week x4")).toEqual({ unit: "week", count: 4 });
		expect(parseFlexible("6 times a month")).toEqual({ unit: "month", count: 6 });
		expect(parseFlexible("1 time per week")).toEqual({ unit: "week", count: 1 });
		expect(parseFlexible("every week x3 until 2026-12-31")).toEqual({ unit: "week", count: 3 });
		expect(parseFlexible("every day")).toBeNull();
		expect(parseFlexible("every week on Monday x3")).toBeNull();
		expect(flexibleRule("week", 6)).toBe("every week x6");
		expect(flexibleRule("month", 99)).toBe("every month x31");
		expect(flexibleRule("week", 1)).toBe("every week x1");
	});

	it("writes and reads a schedule with or without a target", () => {
		expect(scheduleText("every day")).toBe("every day");
		expect(scheduleText("Every weekday")).toBe("every weekday");
		expect(scheduleText("every week", 3)).toBe("every week x3");
		expect(scheduleText("every day", 3)).toBe("every day");
		expect(scheduleText("every day until 2026-12-31")).toBe("every day until 2026-12-31");
		expect(scheduleText("every week until 2026-12-31", 3)).toBe("every week until 2026-12-31 x3");
		expect(parseSchedule("2026-11-10 every week until 2026-12-31 x3")).toEqual({ from: "2026-11-10", rule: "every week until 2026-12-31", target: 3 });
		expect(parseSchedule("2026-11-10 every week x3")).toEqual({ from: "2026-11-10", rule: "every week", target: 3 });
		expect(parseSchedule("2026-11-10 every week on Monday, Friday")).toEqual({ from: "2026-11-10", rule: "every week on Monday, Friday" });
		expect(parseSchedule("nonsense")).toBeNull();
	});

	it("picks the schedule in force on a day", () => {
		const log = { schedule: [{ from: "2026-01-01", rule: "every day" }, { from: "2026-06-01", rule: "every weekday" }] };
		expect(scheduleAt(log, "2026-03-01")?.rule).toBe("every day");
		expect(scheduleAt(log, "2026-06-01")?.rule).toBe("every weekday");
		expect(scheduleAt(log, "2025-12-31")?.rule).toBe("every day");
		expect(scheduleAt({ schedule: [] }, "2026-01-01")).toBeUndefined();
	});
});

const PATH = "habits/hb-aaaaaa.md";

describe("habit log notes", () => {
	const base: Omit<HabitLog, "path"> = {
		id: "hb-3f9a2c",
		title: 'Meditar: "10 min" #calma',
		project: "Casa",
		schedule: [{ from: "2026-11-10", rule: "every day" }],
		entries: new Map([
			["2026-11-13", "skip"],
			["2026-11-12", "done"],
		]),
	};

	it("renders and parses back, with the entries sorted and a title that needs quoting", () => {
		const text = renderHabitLog(base);
		expect(text.startsWith("---\nobdoist: habit\ntitle: ")).toBe(true);
		expect(text).not.toContain("habit: hb-");
		expect(text.endsWith("- 2026-11-12 ✅\n- 2026-11-13 ⏭\n")).toBe(true);
		const back = parseHabitLog(text, "Obdoist/habits/hb-3f9a2c.md")!;
		expect(back).toMatchObject({ id: "hb-3f9a2c", title: 'Meditar: "10 min" #calma', project: "Casa", path: "Obdoist/habits/hb-3f9a2c.md" });
		expect(back.schedule).toEqual(base.schedule);
		expect([...back.entries]).toEqual([["2026-11-12", "done"], ["2026-11-13", "skip"]]);
	});

	it("is not a habit log without a valid habit id", () => {
		expect(parseHabitLog("# just a note", "habits/hb-aaaaaa.md")).toBeNull();
		expect(parseHabitLog("---\nobdoist: habit\n---\n- 2026-01-01 ✅", "habits/nope.md")).toBeNull();
		expect(parseHabitLog("---\nobdoist: habit\n---\n- 2026-01-01 ✅", "habits/hb-aaaaaa.md")?.id).toBe("hb-aaaaaa");
	});

	it("the last line of a day wins, and lines that are not entries are ignored", () => {
		const text = "---\nobdoist: habit\n---\nnotes I wrote\n- 2026-01-01 ✅\n- 2026-01-01 ⏭\n- 2026-01-02 ✅ with a comment\n- not an entry\n";
		const log = parseHabitLog(text, PATH)!;
		expect([...log.entries]).toEqual([["2026-01-01", "skip"], ["2026-01-02", "done"]]);
	});

	it("setEntry appends, replaces in place and removes, keeping everything else", () => {
		let text = renderHabitLog(base);
		text = setEntry(text, "2026-11-14", "done");
		expect(text.endsWith("- 2026-11-13 ⏭\n- 2026-11-14 ✅\n")).toBe(true);
		text = setEntry(text, "2026-11-13", "done");
		expect(text).toContain("- 2026-11-13 ✅");
		expect(text).not.toContain("⏭");
		text = setEntry(text, "2026-11-12", null);
		expect([...parseHabitLog(text, PATH)!.entries.keys()]).toEqual(["2026-11-13", "2026-11-14"]);
		expect(setEntry(text, "2030-01-01", null)).toBe(text);
	});

	it("setEntry collapses a day that somebody duplicated by hand", () => {
		const text = "---\nobdoist: habit\n---\n- 2026-01-01 ✅\nnote\n- 2026-01-01 ✅\n";
		expect(setEntry(text, "2026-01-01", "skip")).toBe("---\nobdoist: habit\n---\nnote\n- 2026-01-01 ⏭\n");
	});

	it("updateMeta refreshes the title and adds a schedule entry only when it changed", () => {
		const text = renderHabitLog(base);
		const same = updateMeta(text, { title: base.title, project: "Casa", schedule: { from: "2026-12-01", rule: "every day" } });
		expect(same).toBe(text);
		const renamed = updateMeta(text, { title: "Meditar mucho", project: undefined, schedule: { from: "2026-12-01", rule: "every week", target: 3 } });
		const log = parseHabitLog(renamed, PATH)!;
		expect(log.title).toBe("Meditar mucho");
		expect(log.project).toBeUndefined();
		expect(log.schedule).toEqual([
			{ from: "2026-11-10", rule: "every day" },
			{ from: "2026-12-01", rule: "every week", target: 3 },
		]);
		expect([...log.entries.keys()]).toEqual(["2026-11-12", "2026-11-13"]);
	});

	it("ids are habit-shaped and avoid the ones taken", () => {
		let n = 0;
		const id = newHabitId(new Set(), () => (n++ % 36) / 36);
		expect(id).toMatch(/^hb-[a-z0-9]{6}$/);
		const seq = [0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
		let i = 0;
		const rnd = () => seq[i++];
		expect(newHabitId(new Set(["hb-aaaaaa"]), rnd)).toBe("hb-ssssss");
		expect(habitPath("Obdoist/habits/", "hb-aaaaaa")).toBe("Obdoist/habits/hb-aaaaaa.md");
	});

	it("copies the goal and only rewrites it when the caller passes one", () => {
		const text = renderHabitLog({ ...base, goal: "OBJ-03 - Rutina" });
		expect(parseHabitLog(text, PATH)!.goal).toBe("OBJ-03 - Rutina");
		const kept = updateMeta(text, { title: base.title, project: "Casa" });
		expect(parseHabitLog(kept, PATH)!.goal).toBe("OBJ-03 - Rutina");
		const renamed = updateMeta(text, { title: base.title, project: "Casa", goal: "OBJ-01 - Lanzar" });
		expect(parseHabitLog(renamed, PATH)!.goal).toBe("OBJ-01 - Lanzar");
		const cleared = updateMeta(text, { title: base.title, project: "Casa", goal: undefined });
		expect(parseHabitLog(cleared, PATH)!.goal).toBeUndefined();
	});
});
