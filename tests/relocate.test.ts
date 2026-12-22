import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { leavesView, placeOf, tasksToRelocate } from "../src/views/relocate";

describe("placeOf", () => {
	it("sends a task with no project to the inbox", () => {
		expect(placeOf(undefined)).toEqual({ type: "inbox" });
	});

	it("sends a task to that project's view", () => {
		expect(placeOf("Hogar")).toEqual({ type: "project", name: "Hogar" });
	});
});

describe("leavesView", () => {
	it("stays when the task is already on this screen", () => {
		expect(leavesView({ type: "project", name: "Hogar" }, "Hogar")).toBe(false);
		expect(leavesView({ type: "inbox" }, undefined)).toBe(false);
	});

	it("leaves when the task moves to another project, or off the inbox", () => {
		expect(leavesView({ type: "inbox" }, "Hogar")).toBe(true);
		expect(leavesView({ type: "project", name: "Hogar" }, undefined)).toBe(true);
		expect(leavesView({ type: "project", name: "Hogar" }, "Compras")).toBe(true);
		expect(leavesView({ type: "today" }, "Hogar")).toBe(true);
	});
});

describe("tasksToRelocate", () => {
	const tasks = parseFileTasks("tasks/active.md", "- [ ] parent\n\t- [ ] child\n- [ ] other\n");

	it("moves a sub-task with its parent, not on its own", () => {
		expect(tasksToRelocate(tasks, "projects/Home.md").map((x) => x.title)).toEqual(["parent", "other"]);
	});

	it("leaves alone what already lives in that note", () => {
		expect(tasksToRelocate(tasks, "tasks/active.md")).toEqual([]);
	});
});
