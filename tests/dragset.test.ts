import { describe, expect, it } from "vitest";
import type { Task } from "../src/model";
import { anchorOrder, structuralDrag, tasksForDrag } from "../src/views/dragset";
import { Selection } from "../src/views/selection";

const mk = (title: string, extra: Partial<Task> = {}, path = "a.md"): Task =>
	({ path, titleRaw: title, title, labels: [], done: false, isBlocked: false, inProgress: false, ...extra }) as Task;

describe("tasksForDrag", () => {
	const parent = mk("parent");
	const child = mk("child", { parent });
	const other = mk("other");
	const lone = mk("lone");
	const all = [parent, child, other, lone];
	const ids = all.map((t) => Selection.id(t));

	it("carries only the grabbed task when it is not part of a multi-selection", () => {
		const sel = new Selection();
		sel.toggle(parent);
		sel.toggle(other);
		expect(tasksForDrag(lone, sel, all, ids)).toEqual([lone]);
		sel.clear();
		sel.toggle(parent);
		expect(tasksForDrag(parent, sel, all, ids)).toEqual([parent]);
	});

	it("carries the whole selection in on-screen order", () => {
		const sel = new Selection();
		sel.toggle(parent);
		sel.toggle(child);
		sel.toggle(other);
		const screen = [Selection.id(other), Selection.id(child), Selection.id(parent)];
		expect(tasksForDrag(child, sel, all, screen).map((t) => t.title)).toEqual(["other", "child", "parent"]);
	});

	it("drops a selected sub-task once the drag moves the task itself", () => {
		const sel = new Selection();
		sel.toggle(parent);
		sel.toggle(child);
		sel.toggle(other);
		const moving = structuralDrag(tasksForDrag(child, sel, all, ids));
		expect(moving.map((t) => t.title)).toEqual(["parent", "other"]);
	});
});

describe("anchorOrder", () => {
	const a = mk("a");
	const b = mk("b");
	it("keeps order before an anchor and reverses it after", () => {
		expect(anchorOrder([a, b], "before")).toEqual([a, b]);
		expect(anchorOrder([a, b], "after")).toEqual([b, a]);
	});
});
