import { describe, expect, it } from "vitest";
import { goalKey, type Goal } from "../src/goals";
import { linkCandidates } from "../src/linkgoal";
import type { Task } from "../src/model";

function goal(note: string): Goal {
	return { key: goalKey(note), note, path: `${note}.md`, status: "active", progress: 0, area: "", why: "" };
}

function task(partial: Partial<Task> & Pick<Task, "title">): Task {
	return {
		key: partial.key ?? partial.title,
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
		subtasks: [],
		children: [],
		description: [],
		comments: [],
		blockers: [],
		blocks: [],
		isBlocked: false,
		missingDeps: [],
		...partial,
	};
}

const salud = goal("Salud");

describe("linkCandidates", () => {
	const tasks = [
		task({ title: "Comprar kettle", project: "Casa" }),
		task({ title: "Lavar ropa", goal: "Salud" }),
		task({ title: "Revisión anual", goal: "Trabajo" }),
		task({ title: "Archivada", cancelled: true }),
		task({ title: "Hecha ayer", done: true, project: "Casa" }),
		task({ title: "Rutina de sueño", labels: ["noche"] }),
	];

	it("hides cancelled tasks and tasks already on this goal", () => {
		const titles = linkCandidates(tasks, salud, "").shown.map((t) => t.title);
		expect(titles).toEqual(["Comprar kettle", "Rutina de sueño", "Revisión anual", "Hecha ayer"]);
	});

	it("matches title, project, goal and label, ignoring case and accents", () => {
		expect(linkCandidates(tasks, salud, "casa").shown.map((t) => t.title)).toEqual(["Comprar kettle", "Hecha ayer"]);
		expect(linkCandidates(tasks, salud, "TRABAJO").shown.map((t) => t.title)).toEqual(["Revisión anual"]);
		expect(linkCandidates(tasks, salud, "noche").shown.map((t) => t.title)).toEqual(["Rutina de sueño"]);
		expect(linkCandidates(tasks, salud, "zzz").total).toBe(0);
	});

	it("reports how many matches were left off the page", () => {
		const many = Array.from({ length: 45 }, (_, i) => task({ title: `Tarea ${String(i).padStart(2, "0")}`, key: String(i) }));
		const page = linkCandidates(many, salud, "");
		expect(page.shown).toHaveLength(40);
		expect(page.total).toBe(45);
		expect(page.shown[0].title).toBe("Tarea 00");
	});
});
