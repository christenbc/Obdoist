import type { Task } from "./model";

/**
 * Drop every task that lives inside another task of the set. Deleting or moving a
 * task takes its sub-tasks along, so touching the child afterwards would find nothing.
 */
export function withoutDescendants(tasks: Task[]): Task[] {
	const set = new Set(tasks);
	return tasks.filter((x) => {
		for (let p = x.parent; p; p = p.parent) if (set.has(p)) return false;
		return true;
	});
}

/** What "complete / reopen" does to a selection: reopen only when every task is already done. */
export function toggleTargets(tasks: Task[]): { mode: "complete" | "reopen"; run: Task[]; blocked: Task[] } {
	if (tasks.length && tasks.every((x) => x.done)) return { mode: "reopen", run: tasks, blocked: [] };
	const open = tasks.filter((x) => !x.done);
	return { mode: "complete", run: open.filter((x) => !x.isBlocked), blocked: open.filter((x) => x.isBlocked) };
}

function isUnder(task: Task, ancestor: Task): boolean {
	for (let p = task.parent; p; p = p.parent) if (p === ancestor) return true;
	return false;
}

/**
 * Tasks to complete or reopen. Completing or reopening a task takes its sub-tasks
 * along, so a selected descendant is not toggled again, and a blocked sub-task of
 * one we complete is not reported as skipped.
 */
export function completionPlan(tasks: Task[]): { mode: "complete" | "reopen"; run: Task[]; blocked: Task[] } {
	const plan = toggleTargets(tasks);
	if (plan.mode === "reopen") return { mode: "reopen", run: withoutDescendants(plan.run), blocked: [] };
	const run = withoutDescendants(plan.run);
	return { mode: "complete", run, blocked: plan.blocked.filter((b) => !run.some((p) => isUnder(b, p))) };
}

/** Labels shared by all, by some, or by none of the tasks (to draw the tri-state boxes). */
export function labelState(tasks: Task[]): { all: string[]; some: string[] } {
	const count = new Map<string, number>();
	for (const x of tasks) for (const l of new Set(x.labels)) count.set(l, (count.get(l) ?? 0) + 1);
	const all: string[] = [];
	const some: string[] = [];
	for (const [l, n] of count) (n === tasks.length ? all : some).push(l);
	return { all, some };
}

/** A task's labels after adding and removing some (existing ones keep their order). */
export function labelsAfter(labels: string[], add: string[], remove: string[]): string[] {
	const drop = new Set(remove.map((l) => l.toLowerCase()));
	const out = labels.filter((l) => !drop.has(l.toLowerCase()));
	for (const l of add) if (!out.some((o) => o.toLowerCase() === l.toLowerCase())) out.push(l);
	return out;
}

/** What "start / stop" does to a selection: stop only when every open task is already in progress. */
export function progressTargets(tasks: Task[]): { mode: "start" | "stop"; run: Task[] } {
	const open = tasks.filter((x) => !x.done);
	if (open.length && open.every((x) => x.inProgress)) return { mode: "stop", run: open };
	return { mode: "start", run: open.filter((x) => !x.inProgress) };
}

/** What "cancel / restore" does to a selection: restore only when every task is already cancelled. */
export function cancelTargets(tasks: Task[]): { mode: "cancel" | "restore"; run: Task[] } {
	if (tasks.length && tasks.every((x) => x.cancelled)) return { mode: "restore", run: tasks };
	return { mode: "cancel", run: tasks.filter((x) => !x.done) };
}
