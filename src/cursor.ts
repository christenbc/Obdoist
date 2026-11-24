/**
 * Which indexed task a cursor line belongs to.
 * Line numbers are 0-based, the same as `Task.line` and the editor cursor.
 * A line inside a task's block (the task itself, or a description or comment under it)
 * belongs to that task. When one task sits inside another, the inner one wins.
 */
export function taskCovering<T extends { path: string; line: number; endLine: number }>(
	tasks: readonly T[],
	path: string,
	line: number,
): T | undefined {
	let found: T | undefined;
	for (const task of tasks) {
		if (task.path !== path || line < task.line || line > task.endLine) continue;
		if (!found || task.line > found.line) found = task;
	}
	return found;
}

/** Skip moves a repeating task to its next date. A finished or cancelled one stays put. */
export function canSkipOccurrence(task: { recurrence?: string; done: boolean; cancelled: boolean }): boolean {
	return !!task.recurrence?.trim() && !task.done && !task.cancelled;
}
