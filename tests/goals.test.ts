import { describe, expect, it } from "vitest";
import { COVER_CENTER, areaNames, matchAreas, datesForHorizon, endFromHorizon, DEFAULT_GOALS_LAYOUT, formatCoverPosition, parseCoverPosition, addKeyResultText, applyGoalFrontmatter, editKeyResultText, filterGoals, goalKey, groupGoals, durationParts, goalSignals, goalTime, goalTaskProgress, keyResults, latestReview, listKeyResults, moveKeyResultText, paceTone, parseAreaNote, parseGoalNote, removeKeyResultText, renameGoalHeading, renameGoalInText, renderNewGoal, sortGoals, visibleGoals, toggleKeyResultText, weekAlignment, type Goal, type GoalTime } from "../src/goals";
import type { Task } from "../src/model";

const NOTE = `---
type: goal
status: active
area: Salud
why: ""
horizon: 2026
start: 2026-01-01
end: 2026-12-31
tags:
  - goal
---

# OBJ-03
`;

function goal(partial: Partial<Goal> & Pick<Goal, "note" | "status">): Goal {
	return {
		key: goalKey(partial.note),
		path: `${partial.note}.md`,
		progress: 0,
		area: "",
		why: "",
		...partial,
	};
}

function task(partial: Partial<Task> & Pick<Task, "title">): Task {
	return {
		key: partial.title,
		path: "a.md",
		line: 0,
		endLine: 0,
		indent: "",
		raw: "",
		status: " ",
		done: false,
		cancelled: false,
		inProgress: false,
		titleRaw: partial.title,
		reminders: [],
		priority: 4,
		blockedBy: [],
		labels: [],
		...partial,
	};
}

describe("parseGoalNote", () => {
	it("reads a goal note, including an empty why", () => {
		const g = parseGoalNote("Goals/OBJ-03 - Rutina.md", "OBJ-03 - Rutina", NOTE)!;
		expect(g).toMatchObject({
			note: "OBJ-03 - Rutina",
			status: "active",
			progress: 0,
			area: "Salud",
			why: "",
			horizon: "2026",
			start: "2026-01-01",
			end: "2026-12-31",
		});
	});

	it("counts a note that only has the tag, and skips a vision note", () => {
		const tagged = parseGoalNote("a.md", "Loose", "---\ntags: [goal]\nstatus: paused\n---\n");
		expect(tagged).toMatchObject({ status: "paused", progress: 0 });
		expect(parseGoalNote("v.md", "Visión", "---\ntype: annual-vision\ntags:\n  - vision\n---\n")).toBeNull();
		expect(parseGoalNote("o.md", "O", "---\ntipo: objetivo\nestado: activo\n---\n")).toBeNull();
		expect(parseGoalNote("x.md", "X", "---\ntype: goal\nstatus: weird\n---\n")).toMatchObject({ status: "active", progress: 0 });
	});
});

describe("weekAlignment", () => {
	const active = goal({ note: "OBJ-03 - Rutina", status: "active" });
	const paused = goal({ note: "OBJ-09 - Pausa", status: "paused" });
	const todayS = "2026-11-18";

	it("keeps this week's open work on its goal, and dated tasks with no goal apart", () => {
		const week = weekAlignment(
			[active, paused],
			[
				task({ title: "gym", goal: "OBJ-03 - Rutina", scheduled: "2026-11-18" }),
				task({ title: "bells", goal: "OBJ-03 - Rutina", scheduled: "2026-11-17", recurrence: "every week" }),
				task({ title: "laundry", scheduled: "2026-11-19" }),
				task({ title: "done", goal: "OBJ-03 - Rutina", scheduled: "2026-11-18", done: true }),
				task({ title: "later", goal: "OBJ-03 - Rutina", scheduled: "2026-12-01" }),
				task({ title: "child", scheduled: "2026-11-18" }),
			],
			todayS,
			1,
		);
		expect(week.goals.map((g) => g.goal.note)).toEqual(["OBJ-03 - Rutina"]);
		expect(week.goals[0].tasks.map((t) => t.title)).toEqual(["gym"]);
		expect(week.goals[0].habits.map((t) => t.title)).toEqual(["bells"]);
		expect(week.unaligned.map((t) => t.title).sort()).toEqual(["child", "laundry"]);
	});
});

describe("goal notes", () => {
	it("round-trips a new note, including the cover", () => {
		const note = renderNewGoal({
			name: "Ship it",
			status: "active",
			focus: false,
			area: "Work",
			why: "So it ships",
			assignee: "",
			horizon: "year",
			start: "2026-01-01",
			end: "not-a-date",
			cover: "[[covers/ship.png]]",
		});
		expect(parseGoalNote("Obdoist/goals/Ship it.md", "Ship it", note)).toMatchObject({
			status: "active",
			area: "Work",
			why: "So it ships",
			horizon: "year",
			start: "2026-01-01",
			cover: "[[covers/ship.png]]",
		});
		expect(parseGoalNote("Obdoist/goals/Ship it.md", "Ship it", note)?.end).toBeUndefined();
	});

	it("points task lines at the new name and leaves the rest", () => {
		const text = "- [ ] gym 🧭 [[Ship it]] 🎯 3\n- [ ] laundry\n";
		expect(renameGoalInText(text, "Ship it", "Launch")).toBe("- [ ] gym 🧭 [[Launch]] 🎯 3\n- [ ] laundry\n");
		expect(renameGoalHeading("# Ship it\n\n## Por qué\n", "Ship it", "Launch")).toBe("# Launch\n\n## Por qué\n");
	});

	it("clears a cover and keeps the goal tag", () => {
		const fm: Record<string, unknown> = { tags: ["otro"], cover: "[[old.png]]" };
		applyGoalFrontmatter(fm, {
			name: "Ship it",
			status: "paused",
			focus: false,
			area: "",
			why: "",
			assignee: "",
			horizon: "",
			start: "",
			end: "",
			cover: "",
		});
		expect(fm.cover).toBeUndefined();
		expect(fm.tags).toEqual(["otro", "goal"]);
		expect(fm.status).toBe("paused");
	});
});

const KR_NOTE = `---
type: goal
status: active
tags:
  - goal
---

# G

## Key results / Milestones

- [x] KR1: done
- [ ] KR2: half way (3/6)
- [ ] KR3: not yet
- [-] KR4: dropped, not counted

## Review log

- **2026-10:** older
- **2026-11-12:** newer
`;

describe("derived progress", () => {
	it("counts key results, with a partial box as its fraction and a dropped one left out", () => {
		expect(keyResults("## Key results\n- [x] a\n- [ ] b (1/4)\n- [-] c\n\n## Other\n- [x] not here\n")).toEqual({ done: 1.25, total: 2 });
		expect(keyResults("# no key results here\n- [x] a\n")).toEqual({ done: 0, total: 0 });
	});

	it("is the share of key results done, and ignores a progress written in the note", () => {
		expect(parseGoalNote("g.md", "G", KR_NOTE)).toMatchObject({ progress: 50, krTotal: 3, krDone: 1.5 });
		expect(parseGoalNote("g.md", "G", KR_NOTE.replace("status: active", "status: active\nprogress: 90"))).toMatchObject({ progress: 50 });
		expect(parseGoalNote("g.md", "G", "---\ntype: goal\n---\n# G\n")).toMatchObject({ progress: 0 });
	});

	it("never writes a progress line", () => {
		const fm: Record<string, unknown> = {};
		applyGoalFrontmatter(fm, { name: "G", status: "active", focus: true, area: "", why: "", assignee: "", horizon: "", start: "", end: "", cover: "" });
		expect(fm).not.toHaveProperty("progress");
		expect(fm.focus).toBe(true);
		const note = renderNewGoal({ name: "G", status: "active", focus: false, area: "", why: "", assignee: "", horizon: "", start: "", end: "", cover: "" });
		expect(note).not.toContain("progress:");
	});

	it("reads the newest review entry, and the focus flag", () => {
		expect(latestReview("## Review log\n- **2026-10:** a\n- **2026-11-12:** b\n")).toBe("2026-11-12");
		expect(latestReview("## Why\n- **2026-11:** not a log\n")).toBeUndefined();
		expect(parseGoalNote("g.md", "G", "---\ntype: goal\nfocus: true\n---\n")?.focus).toBe(true);
	});
});

describe("goalSignals", () => {
	const today = "2026-11-20";
	const base = goal({ note: "G", status: "active", progress: 25, krDone: 1, krTotal: 4 });
	const aligned = (partial: Partial<Task>) => task({ title: "x", goal: "G", ...partial });

	it("flags a goal that ends within a month with little done, and one already over", () => {
		expect(goalSignals({ ...base, end: "2026-11-30" }, [], today)).toMatchObject({ endsIn: 10, behind: true });
		expect(goalSignals({ ...base, end: "2026-11-30", progress: 80 }, [], today)).toMatchObject({ endsIn: 10, behind: false });
		expect(goalSignals({ ...base, end: "2026-11-01", progress: 80 }, [], today)).toMatchObject({ endsIn: -19, behind: true });
		expect(goalSignals({ ...base, end: "2027-06-30" }, [], today).endsIn).toBeUndefined();
	});

	it("does not call a goal behind when it has no key results and no number", () => {
		const unknown = goal({ note: "G", status: "active", end: "2026-11-30" });
		expect(goalSignals(unknown, [], today)).toMatchObject({ endsIn: 10, behind: false });
	});

	it("is quiet without dated, finished or logged work, and not otherwise", () => {
		expect(goalSignals(base, [], today).quiet).toBe(true);
		expect(goalSignals(base, [aligned({ scheduled: "2026-11-25" })], today).quiet).toBe(false);
		expect(goalSignals(base, [aligned({ scheduled: "2026-09-01" })], today).quiet).toBe(true);
		expect(goalSignals(base, [aligned({ done: true, doneDate: "2026-11-10" })], today).quiet).toBe(false);
		expect(goalSignals({ ...base, lastReview: "2026-11-01" }, [], today).quiet).toBe(false);
		expect(goalSignals({ ...base, start: "2027-01-01" }, [], today).quiet).toBe(false);
	});

	it("has no signals once the goal is not active", () => {
		expect(goalSignals({ ...base, status: "paused", end: "2026-11-01" }, [], today)).toEqual({ behind: false, quiet: false });
	});
});

describe("area notes", () => {
	it("reads a direction, and the area defaults to the note name", () => {
		expect(parseAreaNote("a.md", "Health", "---\ntype: area\ndirection: \"Strong enough to keep going\"\n---\n")).toEqual({
			key: "health",
			name: "Health",
			path: "a.md",
			direction: "Strong enough to keep going",
		});
		expect(parseAreaNote("a.md", "Salud", "---\ntype: area\narea: Health\n---\n")?.name).toBe("Health");
		expect(parseAreaNote("g.md", "G", "---\ntype: goal\n---\n")).toBeNull();
	});
});

describe("editing key results in the note", () => {
	const note = `---
type: goal
---

# G

## Key results / Milestones

- [x] KR1: first
- [ ] KR2: second (1/4)
- [-] KR3: dropped

## Review log

- **2026-11:** x
`;
	const list = listKeyResults(note);

	it("lists them with their line and state, frontmatter skipped", () => {
		expect(list.map((k) => [k.text, k.state])).toEqual([
			["KR1: first", "done"],
			["KR2: second (1/4)", "open"],
			["KR3: dropped", "dropped"],
		]);
		expect(note.split("\n")[list[0].line]).toBe("- [x] KR1: first");
	});

	it("ticks, unticks and reopens a dropped one", () => {
		expect(toggleKeyResultText(note, list[1])).toContain("- [x] KR2: second (1/4)");
		expect(toggleKeyResultText(note, list[0])).toContain("- [ ] KR1: first");
		expect(toggleKeyResultText(note, list[2])).toContain("- [ ] KR3: dropped");
	});

	it("rewords and removes, and leaves the note alone when the line moved on", () => {
		expect(editKeyResultText(note, list[1], "  KR2: renamed  ")).toContain("- [ ] KR2: renamed\n");
		expect(editKeyResultText(note, list[1], "   ")).toBe(note);
		const removed = removeKeyResultText(note, list[1]);
		expect(removed).not.toContain("KR2");
		expect(listKeyResults(removed)).toHaveLength(2);
		const stale = note.replace("KR2: second (1/4)", "KR2: changed elsewhere");
		expect(toggleKeyResultText(stale, list[1])).toBe(stale);
		expect(removeKeyResultText(stale, list[1])).toBe(stale);
	});

	it("adds after the last one, under an empty heading, or in a new section ahead of the log", () => {
		const added = addKeyResultText(note, "  KR4:  new ");
		expect(listKeyResults(added).map((k) => k.text)).toEqual(["KR1: first", "KR2: second (1/4)", "KR3: dropped", "KR4: new"]);
		expect(added.indexOf("KR4")).toBeLessThan(added.indexOf("## Review log"));
		const empty = addKeyResultText("# G\n\n## Key results\n\n## Review log\n", "A");
		expect(empty).toBe("# G\n\n## Key results\n\n- [ ] A\n\n## Review log\n");
		const none = addKeyResultText("---\ntype: goal\n---\n\n# G\n\n## Review log\n\n- x\n", "A");
		expect(none).toBe("---\ntype: goal\n---\n\n# G\n\n## Key results / Milestones\n\n- [ ] A\n\n## Review log\n\n- x\n");
		expect(addKeyResultText("# G\n", "A")).toBe("# G\n\n## Key results / Milestones\n\n- [ ] A\n");
		expect(addKeyResultText(note, "  ")).toBe(note);
	});

	it("keeps CRLF notes in CRLF", () => {
		const crlf = note.replace(/\n/g, "\r\n");
		const out = addKeyResultText(crlf, "KR4");
		expect(out).not.toMatch(/[^\r]\n/);
		expect(listKeyResults(out)).toHaveLength(4);
	});

	it("feeds progress: the goal carries its list", () => {
		const g = parseGoalNote("g.md", "G", note)!;
		expect(g.keyResults).toHaveLength(3);
		expect(g).toMatchObject({ krTotal: 2, krDone: 1.25, progress: 63 });
		expect(keyResults(note)).toEqual({ done: 1.25, total: 2 });
	});
});

describe("goals layout", () => {
	const mk = (note: string, extra: Partial<Goal> = {}) => goal({ note, status: "active", ...extra });
	const a = mk("Alpha", { area: "Work", end: "2026-12-31", progress: 80, horizon: "year" });
	const b = mk("Beta", { area: "Home", end: "2026-06-01", progress: 20, horizon: "quarter" });
	const c = mk("Gamma", { area: "", progress: 50 });
	const d = mk("Delta", { area: "Work", status: "paused", end: "2026-09-01", progress: 10, horizon: "year" });
	const all = [a, b, c, d];
	const layout = (patch: Partial<typeof DEFAULT_GOALS_LAYOUT>) => ({ ...DEFAULT_GOALS_LAYOUT, ...patch });
	const names = (gs: Goal[]) => gs.map((g) => g.note);

	it("sorts by name, end, start or progress, either way, with a missing date last", () => {
		expect(names(sortGoals(all, layout({})))).toEqual(["Alpha", "Beta", "Delta", "Gamma"]);
		expect(names(sortGoals(all, layout({ descending: true })))).toEqual(["Gamma", "Delta", "Beta", "Alpha"]);
		expect(names(sortGoals(all, layout({ sortBy: "end" })))).toEqual(["Beta", "Delta", "Alpha", "Gamma"]);
		expect(names(sortGoals(all, layout({ sortBy: "end", descending: true })))).toEqual(["Alpha", "Delta", "Beta", "Gamma"]);
		expect(names(sortGoals(all, layout({ sortBy: "progress", descending: true })))).toEqual(["Alpha", "Gamma", "Beta", "Delta"]);
		expect(names(sortGoals(all, layout({ sortBy: "start" })))).toEqual(["Alpha", "Beta", "Delta", "Gamma"]);
	});

	it("filters by area, ignoring case and accents, and keeps everything when none is picked", () => {
		expect(names(filterGoals(all, layout({ area: "work" })))).toEqual(["Alpha", "Delta"]);
		expect(filterGoals(all, layout({}))).toHaveLength(4);
	});

	it("groups by area, status or horizon in a sensible order, and not at all", () => {
		expect(groupGoals(all, "area").map((g) => g.key)).toEqual(["Home", "Work", ""]);
		expect(groupGoals(all, "status").map((g) => g.key)).toEqual(["active", "paused"]);
		expect(groupGoals(all, "horizon").map((g) => g.key)).toEqual(["year", "quarter", ""]);
		expect(groupGoals(all, "none")).toEqual([{ key: "", goals: all }]);
		expect(groupGoals([], "none")).toEqual([]);
		expect(names(groupGoals(all, "area")[1].goals)).toEqual(["Alpha", "Delta"]);
	});
});

describe("cover position", () => {
	const fields = { name: "G", status: "active" as const, focus: false, area: "", why: "", assignee: "", horizon: "", start: "", end: "" };

	it("reads and writes `x% y%`, clamped, and ignores nonsense", () => {
		expect(parseCoverPosition("30% 70%")).toEqual({ x: 30, y: 70 });
		expect(parseCoverPosition("30 70")).toEqual({ x: 30, y: 70 });
		expect(parseCoverPosition("-20% 140%")).toEqual({ x: 0, y: 100 });
		expect(parseCoverPosition("center top")).toBeUndefined();
		expect(parseCoverPosition("")).toBeUndefined();
		expect(formatCoverPosition({ x: 33.4, y: 120 })).toBe("33% 100%");
	});

	it("is saved with the cover, and only when it is not the centre", () => {
		const note = renderNewGoal({ ...fields, cover: "[[a.png]]", coverPos: { x: 20, y: 80 } });
		expect(note).toContain('cover-position: "20% 80%"');
		expect(parseGoalNote("g.md", "G", note)).toMatchObject({ cover: "[[a.png]]", coverPos: { x: 20, y: 80 } });
		expect(renderNewGoal({ ...fields, cover: "[[a.png]]", coverPos: COVER_CENTER })).not.toContain("cover-position");
		expect(renderNewGoal({ ...fields, cover: "", coverPos: { x: 20, y: 80 } })).not.toContain("cover-position");
		expect(parseGoalNote("g.md", "G", renderNewGoal({ ...fields, cover: "[[a.png]]" }))?.coverPos).toBeUndefined();
	});

	it("is dropped from the note when the cover is removed or recentred", () => {
		const fm: Record<string, unknown> = { cover: "[[a.png]]", "cover-position": "20% 80%" };
		applyGoalFrontmatter(fm, { ...fields, cover: "[[a.png]]", coverPos: { x: 50, y: 50 } });
		expect(fm["cover-position"]).toBeUndefined();
		applyGoalFrontmatter(fm, { ...fields, cover: "[[a.png]]", coverPos: { x: 10, y: 90 } });
		expect(fm["cover-position"]).toBe("10% 90%");
		applyGoalFrontmatter(fm, { ...fields, cover: "", coverPos: { x: 10, y: 90 } });
		expect(fm.cover).toBeUndefined();
		expect(fm["cover-position"]).toBeUndefined();
	});
});

describe("horizon", () => {
	it("ends a month, a quarter or a year after the start, on the day before", () => {
		expect(endFromHorizon("2026-09-01", "quarter")).toBe("2026-11-30");
		expect(endFromHorizon("2026-01-01", "year")).toBe("2026-12-31");
		expect(endFromHorizon("2026-03-15", "year")).toBe("2027-03-14");
		expect(endFromHorizon("2026-01-31", "month")).toBe("2026-02-27");
		expect(endFromHorizon("2026-01-01", "half")).toBe("2026-06-30");
		expect(endFromHorizon("2026-07-15", "half")).toBe("2027-01-14");
		expect(endFromHorizon("2026-11-20", "Month")).toBe("2026-12-19");
	});

	it("gives no end for no horizon, free text or a start that is not a date", () => {
		expect(endFromHorizon("2026-09-01", "")).toBeUndefined();
		expect(endFromHorizon("2026-09-01", "someday")).toBeUndefined();
		expect(endFromHorizon("", "year")).toBeUndefined();
	});

	it("groups year, half year, quarter, month, then the rest", () => {
		const mk = (note: string, horizon?: string) => goal({ note, status: "active", ...(horizon ? { horizon } : {}) });
		const keys = groupGoals([mk("a", "month"), mk("b"), mk("c", "year"), mk("d", "whenever"), mk("e", "quarter"), mk("f", "half")], "horizon").map((g) => g.key);
		expect(keys).toEqual(["year", "half", "quarter", "month", "whenever", ""]);
	});
});

describe("area autocomplete", () => {
	it("lists each area once, from goals and area notes, alphabetical", () => {
		const names = areaNames([{ area: "Work" }, { area: "home" }, { area: "" }, { area: "Work" }], [{ name: "Home" }, { name: "Health" }]);
		expect(names).toEqual(["Health", "Home", "Work"]);
	});

	it("matches the start first, then anywhere, ignoring case, and lists all when empty", () => {
		const names = ["Health", "Home", "Learning", "Money", "Work"];
		expect(matchAreas(names, "ho")).toEqual(["Home"]);
		expect(matchAreas(names, "ea")).toEqual(["Health", "Learning"]);
		expect(matchAreas(names, "M")).toEqual(["Money", "Home"]);
		expect(matchAreas(names, "")).toEqual(names);
		expect(matchAreas(names, "zzz")).toEqual([]);
		expect(matchAreas(names, "", 2)).toEqual(["Health", "Home"]);
	});
});

describe("reordering key results", () => {
	const note = `---
type: goal
---

# G

## Key results

- [ ] A
Some words between them.
- [x] B
- [-] C
- [ ] D (1/2)

## Review log
`;
	const list = listKeyResults(note);
	const order = (n: string) => listKeyResults(n).map((k) => k.text);

	it("moves one up or down and shifts the others", () => {
		expect(order(moveKeyResultText(note, list[0], 2))).toEqual(["B", "C", "A", "D (1/2)"]);
		expect(order(moveKeyResultText(note, list[3], 0))).toEqual(["D (1/2)", "A", "B", "C"]);
		expect(order(moveKeyResultText(note, list[1], 3))).toEqual(["A", "C", "D (1/2)", "B"]);
	});

	it("keeps each key result's box and the text between them where it was", () => {
		const out = moveKeyResultText(note, list[0], 2);
		expect(out.split("\n").slice(8, 13)).toEqual(["- [x] B", "Some words between them.", "- [-] C", "- [ ] A", "- [ ] D (1/2)"]);
		expect(out).toContain("## Review log");
	});

	it("does nothing for the same place, a place that does not exist, or a line that moved on", () => {
		expect(moveKeyResultText(note, list[1], 1)).toBe(note);
		expect(moveKeyResultText(note, list[1], 9)).toBe(note);
		expect(moveKeyResultText(note, list[1], -1)).toBe(note);
		expect(moveKeyResultText(note.replace("- [x] B", "- [x] B changed"), list[1], 0)).toBe(note.replace("- [x] B", "- [x] B changed"));
	});

	it("keeps CRLF notes in CRLF", () => {
		const crlf = note.replace(/\n/g, "\r\n");
		const out = moveKeyResultText(crlf, listKeyResults(crlf)[0], 1);
		expect(out).not.toMatch(/[^\r]\n/);
		expect(order(out)).toEqual(["B", "A", "C", "D (1/2)"]);
	});
});

describe("task progress of a goal", () => {
	const g = goal({ note: "G", status: "active" });
	const mine = (partial: Partial<Task>) => task({ title: partial.title ?? "t", goal: "G", ...partial });

	it("counts done tasks out of all of them, leaving out habits and cancelled ones", () => {
		const tasks = [
			mine({ title: "a", done: true }),
			mine({ title: "b" }),
			mine({ title: "c" }),
			mine({ title: "habit", recurrence: "every day" }),
			mine({ title: "dropped", cancelled: true }),
			task({ title: "other", goal: "Elsewhere" }),
			task({ title: "none" }),
		];
		expect(goalTaskProgress(g, tasks)).toEqual({ done: 1, total: 3 });
	});

	it("is zero of zero for a goal with no tasks", () => {
		expect(goalTaskProgress(g, [])).toEqual({ done: 0, total: 0 });
	});
});

describe("paused, completed and abandoned goals", () => {
	const mk = (note: string, status: Goal["status"]) => goal({ note, status });
	const all = [mk("a", "active"), mk("p", "paused"), mk("c", "completed"), mk("x", "abandoned")];
	const layout = (patch: Partial<typeof DEFAULT_GOALS_LAYOUT>) => ({ ...DEFAULT_GOALS_LAYOUT, ...patch });
	const names = (gs: Goal[]) => gs.map((g) => g.note);

	it("hides them until the layout asks for them, one kind at a time", () => {
		expect(names(visibleGoals(all, layout({})))).toEqual(["a"]);
		expect(names(visibleGoals(all, layout({ showPaused: true })))).toEqual(["a", "p"]);
		expect(names(visibleGoals(all, layout({ showCompleted: true })))).toEqual(["a", "c"]);
		expect(names(visibleGoals(all, layout({ showAbandoned: true })))).toEqual(["a", "x"]);
		expect(names(visibleGoals(all, layout({ showPaused: true, showCompleted: true, showAbandoned: true })))).toEqual(["a", "p", "c", "x"]);
	});

	it("lists everything when grouped by status", () => {
		expect(names(visibleGoals(all, layout({ groupBy: "status" })))).toEqual(["a", "p", "c", "x"]);
	});
});

describe("manual order of goals", () => {
	const mk = (note: string) => goal({ note, status: "active" });
	const goals = [mk("Alpha"), mk("Beta"), mk("Gamma"), mk("Delta")];
	const manual = { ...DEFAULT_GOALS_LAYOUT, sortBy: "manual" as const };
	const names = (gs: Goal[]) => gs.map((g) => g.note);

	it("follows the saved order, then the rest by name, and ignores the direction", () => {
		expect(names(sortGoals(goals, manual, []))).toEqual(["Alpha", "Beta", "Delta", "Gamma"]);
		expect(names(sortGoals(goals, manual, ["gamma", "alpha"]))).toEqual(["Gamma", "Alpha", "Beta", "Delta"]);
		expect(names(sortGoals(goals, { ...manual, descending: true }, ["gamma", "alpha"]))).toEqual(["Gamma", "Alpha", "Beta", "Delta"]);
	});

	it("leaves the other sorts alone when an order is saved", () => {
		expect(names(sortGoals(goals, DEFAULT_GOALS_LAYOUT, ["gamma"]))).toEqual(["Alpha", "Beta", "Delta", "Gamma"]);
	});
});

describe("goalTime", () => {
	const g = { status: "active" as const, start: "2026-01-01", end: "2026-01-11" };

	it("is the share of the days between start and end that has gone by", () => {
		expect(goalTime(g, "2026-01-01")).toEqual({ pct: 0, daysLeft: 10, startsIn: 0, state: "running" });
		expect(goalTime(g, "2026-01-06")).toMatchObject({ pct: 50, daysLeft: 5, state: "running" });
		expect(goalTime(g, "2026-01-11")).toMatchObject({ pct: 100, daysLeft: 0, state: "running" });
	});

	it("is 0 before the start, with the days to go, and 100 after the end", () => {
		expect(goalTime(g, "2025-12-25")).toEqual({ pct: 0, daysLeft: 17, startsIn: 7, state: "upcoming" });
		expect(goalTime(g, "2026-01-15")).toMatchObject({ pct: 100, daysLeft: -4, state: "over" });
	});

	it("needs both dates and an active goal", () => {
		expect(goalTime({ status: "active", end: "2026-01-11" }, "2026-01-05")).toBeUndefined();
		expect(goalTime({ status: "active", start: "2026-01-01" }, "2026-01-05")).toBeUndefined();
		expect(goalTime({ ...g, status: "paused" }, "2026-01-05")).toBeUndefined();
		expect(goalTime({ ...g, status: "completed" }, "2026-01-05")).toBeUndefined();
	});

	it("copes with a one-day goal and with dates written the wrong way round", () => {
		expect(goalTime({ status: "active", start: "2026-01-05", end: "2026-01-05" }, "2026-01-05")).toMatchObject({ pct: 0, daysLeft: 0 });
		expect(goalTime({ status: "active", start: "2026-01-11", end: "2026-01-01" }, "2026-01-06")).toMatchObject({ pct: 50, daysLeft: 5 });
	});
});

describe("paceTone", () => {
	const running = (pct: number): GoalTime => ({ pct, daysLeft: 10, startsIn: 0, state: "running" });
	const over: GoalTime = { pct: 100, daysLeft: -3, startsIn: 0, state: "over" };
	const upcoming: GoalTime = { pct: 0, daysLeft: 30, startsIn: 5, state: "upcoming" };

	it("is green at the calendar or no more than 10 points behind", () => {
		expect(paceTone(80, running(70))).toBe("green");
		expect(paceTone(60, running(70))).toBe("green");
	});

	it("is amber between 10 and 25 points behind", () => {
		expect(paceTone(59, running(70))).toBe("amber");
		expect(paceTone(67, running(90))).toBe("amber");
		expect(paceTone(45, running(70))).toBe("amber");
	});

	it("is red more than 25 points behind", () => {
		expect(paceTone(44, running(70))).toBe("red");
		expect(paceTone(0, running(62))).toBe("red");
		expect(paceTone(0, running(89))).toBe("red");
	});

	it("is red once the end has passed and the measure is short of done", () => {
		expect(paceTone(90, over)).toBe("red");
		expect(paceTone(100, over)).toBe("green");
	});

	it("does not judge before the start or without dates", () => {
		expect(paceTone(0, upcoming)).toBeUndefined();
		expect(paceTone(40, undefined)).toBeUndefined();
	});
});

describe("durationParts", () => {
	const d = (a: string, b: string) => durationParts(a, b).map((p) => `${p.n} ${p.unit}`);

	it("is only days under a month", () => {
		expect(d("2026-11-20", "2026-11-30")).toEqual(["10 day"]);
		expect(d("2026-11-20", "2026-12-19")).toEqual(["29 day"]);
		expect(d("2026-11-20", "2026-11-21")).toEqual(["1 day"]);
		expect(d("2026-11-20", "2026-11-20")).toEqual(["0 day"]);
	});

	it("is months and days from a month on, by the calendar", () => {
		expect(d("2026-11-20", "2026-12-20")).toEqual(["1 month"]);
		expect(d("2026-11-20", "2027-02-27")).toEqual(["3 month", "7 day"]);
		expect(d("2026-01-31", "2026-03-02")).toEqual(["1 month", "2 day"]);
	});

	it("keeps only the two largest units once there are years", () => {
		expect(d("2026-11-20", "2027-11-20")).toEqual(["1 year"]);
		expect(d("2026-11-20", "2028-02-25")).toEqual(["1 year", "3 month"]);
		expect(d("2026-11-20", "2027-11-25")).toEqual(["1 year", "5 day"]);
	});

	it("does not mind the order of the dates", () => {
		expect(durationParts("2027-02-27", "2026-11-20")).toEqual(durationParts("2026-11-20", "2027-02-27"));
	});
});

describe("assignee", () => {
	const fields = { name: "G", status: "active" as const, focus: false, area: "", why: "", assignee: "Ana López", horizon: "", start: "", end: "", cover: "" };

	it("is written as a link and read back as the note name", () => {
		const note = renderNewGoal(fields);
		expect(note).toContain('assignee: "[[Ana López]]"');
		expect(parseGoalNote("G.md", "G", note)?.assignee).toBe("Ana López");
		expect(renderNewGoal({ ...fields, assignee: "" })).not.toContain("assignee");
	});

	it("reads a path, an alias, no quotes, a bare name and a list", () => {
		const read = (v: string) => parseGoalNote("G.md", "G", `---\ntype: goal\nassignee:${v}\n---\n`)?.assignee;
		expect(read(' "[[Obdoist/members/Ana López.md|Ana]]"')).toBe("Ana López");
		expect(read(" [[Ana López]]")).toBe("Ana López");
		expect(read(" Ana López")).toBe("Ana López");
		expect(read('\n  - "[[Ana López]]"\n  - "[[Carlos]]"')).toBe("Ana López");
		expect(read("")).toBeUndefined();
	});

	it("is set and removed in the frontmatter of an existing note", () => {
		const fm: Record<string, unknown> = { other: 1 };
		applyGoalFrontmatter(fm, fields);
		expect(fm).toMatchObject({ assignee: "[[Ana López]]", other: 1 });
		applyGoalFrontmatter(fm, { ...fields, assignee: "" });
		expect(fm).not.toHaveProperty("assignee");
	});

	const goals = [goal({ note: "a", status: "active", assignee: "Ana López" }), goal({ note: "b", status: "active" }), goal({ note: "c", status: "active", assignee: "Carlos" }), goal({ note: "d", status: "active", assignee: "ana lopez" })];
	const shown = (assignee: string, me = "") => filterGoals(goals, { ...DEFAULT_GOALS_LAYOUT, assignee }, me).map((g) => g.note);

	it("filters by member, by me and by nobody", () => {
		expect(shown("")).toEqual(["a", "b", "c", "d"]);
		expect(shown("ana lopez")).toEqual(["a", "d"]);
		expect(shown("none")).toEqual(["b"]);
		expect(shown("me", "carlos")).toEqual(["c"]);
		expect(shown("me+none", "carlos")).toEqual(["b", "c"]);
		expect(shown("me")).toEqual([]);
	});

	it("groups one member's goals together, with the unassigned last", () => {
		expect(groupGoals(goals, "assignee").map((g) => [g.key, g.goals.map((x) => x.note)])).toEqual([
			["ana lopez", ["a", "d"]],
			["carlos", ["c"]],
			["", ["b"]],
		]);
	});
});

describe("dates a horizon fills in", () => {
	const blank = { start: "", end: "", startAuto: false, endAuto: false };
	const day = "2026-09-01";

	it("fills both from today, follows another horizon, and takes them back with none", () => {
		const quarter = datesForHorizon(blank, "quarter", day);
		expect(quarter).toEqual({ start: day, end: "2026-11-30", startAuto: true, endAuto: true });
		expect(datesForHorizon(quarter, "month", day)).toMatchObject({ start: day, end: "2026-09-30" });
		expect(datesForHorizon(quarter, "", day)).toEqual(blank);
	});

	it("leaves the dates written by hand", () => {
		const start = { ...blank, start: "2026-10-01" };
		const filled = datesForHorizon(start, "month", day);
		expect(filled).toMatchObject({ start: "2026-10-01", end: "2026-10-31", startAuto: false });
		expect(datesForHorizon(filled, "", day)).toEqual(start);
		const end = { ...blank, end: "2026-12-24" };
		expect(datesForHorizon(end, "year", day)).toEqual(end);
		expect(datesForHorizon(end, "", day)).toEqual(end);
	});
});
