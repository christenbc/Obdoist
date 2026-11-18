import { withoutDescendants } from "../bulk";
import type { Task } from "../model";
import { Selection } from "./selection";

/**
 * Tasks a drag should carry.
 *
 * Grabbing a task that belongs to a selection of several carries the whole
 * selection, in the order the rows are shown. Grabbing anything else carries
 * only that task. Descendants stay in the list: a date or a label is per task,
 * while a move that takes the parent's block along drops them later.
 */
export function tasksForDrag(grabbed: Task, selection: Selection, all: Task[], visibleIds: string[]): Task[] {
	if (selection.size <= 1 || !selection.has(grabbed)) return [grabbed];
	const picked = selection.resolve(all);
	if (!picked.length) return [grabbed];
	const order = new Map(visibleIds.map((id, i) => [id, i]));
	return picked
		.map((task, i) => ({ task, i, at: order.get(Selection.id(task)) }))
		.sort((a, b) => {
			if (a.at === undefined && b.at === undefined) return a.i - b.i;
			if (a.at === undefined) return 1;
			if (b.at === undefined) return -1;
			return a.at - b.at;
		})
		.map((x) => x.task);
}

/**
 * A move of the task itself takes its sub-tasks with the block, so a selected
 * descendant must not be written again.
 */
export const structuralDrag = (tasks: Task[]): Task[] => withoutDescendants(tasks);

/**
 * Order in which to land tasks next to a fixed anchor so they keep `tasks` order.
 * "before" inserts each one immediately before the anchor (forward). "after"
 * inserts each one immediately after it, so the later task has to go first.
 */
export function anchorOrder(tasks: Task[], where: "before" | "after"): Task[] {
	return where === "after" ? [...tasks].reverse() : [...tasks];
}
