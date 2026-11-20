import { describe, expect, it } from "vitest";
import { applyGoalFrontmatter, goalKey, parseGoalNote, renameGoalHeading, renameGoalInText, renderNewGoal, weekAlignment, type Goal } from "../src/goals";
import type { Task } from "../src/model";

const NOTE = `---
tipo: objetivo
estado: activo
progreso: 55
area-de-vida: Salud
por-que: ""
horizonte: 2026
inicio: 2026-01-01
fin: 2026-12-31
padre: "[[Visión 2026 🌠]]"
tags:
  - objetivo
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
	it("reads a goal note, including an empty why and a parent wikilink", () => {
		const g = parseGoalNote("Goals/OBJ-03 - Rutina.md", "OBJ-03 - Rutina", NOTE)!;
		expect(g).toMatchObject({
			note: "OBJ-03 - Rutina",
			status: "activo",
			progress: 55,
			area: "Salud",
			why: "",
			horizon: "2026",
			start: "2026-01-01",
			end: "2026-12-31",
			parent: "Visión 2026 🌠",
		});
	});

	it("counts a note that only has the tag, and skips a vision note", () => {
		const tagged = parseGoalNote("a.md", "Loose", "---\ntags: [objetivo]\nestado: pausado\nprogreso: 150\n---\n");
		expect(tagged).toMatchObject({ status: "pausado", progress: 100 });
		expect(parseGoalNote("v.md", "Visión", "---\ntipo: vision-anual\ntags:\n  - vision\n---\n")).toBeNull();
		expect(parseGoalNote("x.md", "X", "---\ntipo: objetivo\nestado: weird\nprogreso: nope\n---\n")).toMatchObject({ status: "activo", progress: 0 });
	});
});

describe("weekAlignment", () => {
	const active = goal({ note: "OBJ-03 - Rutina", status: "activo" });
	const paused = goal({ note: "OBJ-09 - Pausa", status: "pausado" });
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
	it("round-trips a new note, including the cover and the parent link", () => {
		const note = renderNewGoal({
			name: "Ship it",
			status: "activo",
			progress: 140,
			area: "Work",
			why: "So it ships",
			horizon: "año",
			start: "2026-01-01",
			end: "not-a-date",
			parent: "Vision 2026",
			cover: "[[covers/ship.png]]",
		});
		expect(parseGoalNote("Obdoist/goals/Ship it.md", "Ship it", note)).toMatchObject({
			status: "activo",
			progress: 100,
			area: "Work",
			why: "So it ships",
			horizon: "año",
			start: "2026-01-01",
			parent: "Vision 2026",
			cover: "[[covers/ship.png]]",
		});
		expect(parseGoalNote("Obdoist/goals/Ship it.md", "Ship it", note)?.end).toBeUndefined();
	});

	it("points task lines at the new name and leaves the rest", () => {
		const text = "- [ ] gym 🎯 [[Ship it]] 🎯 3\n- [ ] laundry\n";
		expect(renameGoalInText(text, "Ship it", "Launch")).toBe("- [ ] gym 🎯 [[Launch]] 🎯 3\n- [ ] laundry\n");
		expect(renameGoalHeading("# Ship it\n\n## Por qué\n", "Ship it", "Launch")).toBe("# Launch\n\n## Por qué\n");
	});

	it("clears a cover and keeps the objetivo tag", () => {
		const fm: Record<string, unknown> = { tags: ["otro"], cover: "[[old.png]]", padre: "[[Old]]" };
		applyGoalFrontmatter(fm, {
			name: "Ship it",
			status: "pausado",
			progress: 10,
			area: "",
			why: "",
			horizon: "",
			start: "",
			end: "",
			parent: "",
			cover: "",
		});
		expect(fm.cover).toBeUndefined();
		expect(fm.padre).toBeUndefined();
		expect(fm.tags).toEqual(["otro", "objetivo"]);
		expect(fm.estado).toBe("pausado");
	});
});
