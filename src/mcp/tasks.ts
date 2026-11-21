/**
 * Turn the task index into the shapes the tools return.
 * Pure: the bridge supplies the tasks, this file does not read the vault.
 */
import { compileFilter } from "../query";
import type { Task } from "../model";
import { taskDeadline } from "../taskdates";
import type { QueryData, TaskDetail, TaskRef, TaskView } from "./api";

export const QUERY_LIMIT = 100;

export function toView(task: Task): TaskView {
	return {
		title: task.title,
		status: task.cancelled ? "cancelled" : task.done ? "done" : task.inProgress ? "in_progress" : "open",
		path: task.path,
		line: task.line + 1,
		raw: task.raw,
		date: task.scheduled,
		deadline: taskDeadline(task) ?? (task.scheduled ? undefined : task.due),
		start: task.start,
		priority: task.priority,
		labels: task.labels,
		project: task.project,
		section: task.section,
		assignee: task.assignee,
		recurrence: task.recurrence,
		id: task.id,
		habitId: task.habitId,
		blocked: task.isBlocked,
		time: task.time,
	};
}

export function toDetail(task: Task): TaskDetail {
	return {
		...toView(task),
		description: task.description,
		comments: task.comments.map((c) => ({ text: c.text, author: c.author, at: c.ts })),
		subtasks: task.subtasks.map((s) => ({ title: s.title, done: s.done, line: s.line + 1 })),
	};
}

/** Open occurrence of a habit or id wins over a finished copy of the same line. */
export function resolveTask(tasks: Task[], ref: TaskRef): Task | undefined {
	const id = ref.id?.trim();
	if (id) {
		const habit = id.replace(/^\^/, "");
		const hits = /^hb-[a-z0-9]{6}$/.test(habit) ? tasks.filter((t) => t.habitId === habit) : tasks.filter((t) => t.id === id);
		return hits.find((t) => !t.done && !t.cancelled) ?? hits[0];
	}
	if (ref.path && typeof ref.line === "number") {
		const line = ref.line;
		return tasks.find((t) => t.path === ref.path && t.line === line - 1);
	}
	return undefined;
}

/**
 * Same rules as a saved filter: open tasks only, unless the query mentions
 * `completed` or `cancelled`. `tasks` should already exclude archived projects.
 */
export function runQuery(tasks: Task[], query: string, todayS: string, me: string): { ok: true; data: QueryData } | { ok: false; error: string } {
	const compiled = compileFilter(query, todayS, { me });
	if (!compiled.ok) return { ok: false, error: compiled.error.message };
	const matched = tasks.filter((t) => (compiled.includesDone || !t.done) && compiled.test(t));
	return {
		ok: true,
		data: {
			tasks: matched.slice(0, QUERY_LIMIT).map(toView),
			total: matched.length,
			truncated: matched.length > QUERY_LIMIT,
		},
	};
}
