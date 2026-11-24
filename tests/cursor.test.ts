import { describe, expect, it } from "vitest";
import { canSkipOccurrence, taskCovering } from "../src/cursor";

const task = (path: string, line: number, endLine: number) => ({ path, line, endLine });

describe("taskCovering", () => {
	const tasks = [
		task("inbox.md", 0, 10),
		task("inbox.md", 2, 4),
		task("projects/Web.md", 3, 3),
	];

	it("returns the task on that line", () => {
		expect(taskCovering(tasks, "inbox.md", 0)).toEqual(tasks[0]);
		expect(taskCovering(tasks, "projects/Web.md", 3)).toEqual(tasks[2]);
	});

	it("returns the inner task when the cursor is inside a nested one", () => {
		expect(taskCovering(tasks, "inbox.md", 2)).toEqual(tasks[1]);
		expect(taskCovering(tasks, "inbox.md", 4)).toEqual(tasks[1]);
	});

	it("returns the parent for a line in its block that no child covers", () => {
		expect(taskCovering(tasks, "inbox.md", 6)).toEqual(tasks[0]);
		expect(taskCovering(tasks, "inbox.md", 10)).toEqual(tasks[0]);
	});

	it("returns nothing outside the block or in another note", () => {
		expect(taskCovering(tasks, "inbox.md", 11)).toBeUndefined();
		expect(taskCovering(tasks, "other.md", 0)).toBeUndefined();
	});
});

describe("canSkipOccurrence", () => {
	it("allows an open repeating task", () => {
		expect(canSkipOccurrence({ recurrence: "every day", done: false, cancelled: false })).toBe(true);
	});

	it("refuses a task that does not repeat, or one that is finished", () => {
		expect(canSkipOccurrence({ done: false, cancelled: false })).toBe(false);
		expect(canSkipOccurrence({ recurrence: "  ", done: false, cancelled: false })).toBe(false);
		expect(canSkipOccurrence({ recurrence: "every day", done: true, cancelled: false })).toBe(false);
		expect(canSkipOccurrence({ recurrence: "every day", done: false, cancelled: true })).toBe(false);
	});
});
