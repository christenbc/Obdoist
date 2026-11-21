import { taskRef } from "./deliver";
import type { NavTarget, Task } from "./model";

/** What an email link carries: the vault it was made for, the task handle, and the project name. All optional but the vault. */
export interface DeliverLink {
	vault?: string;
	ref?: string;
	project?: string;
}

export function parseDeliverLink(params: Record<string, string>): DeliverLink {
	const text = (value: string | undefined, max: number) => {
		const s = (value ?? "").trim();
		return s && s.length <= max ? s : undefined;
	};
	return { vault: text(params.vault, 200), ref: text(params.ref, 24), project: text(params.project, 200) };
}

/** The open task the handle names, or null. A finished task is not what a morning note points to. */
export function findByRef(tasks: readonly Task[], salt: string, ref: string): Task | null {
	return tasks.find((task) => !task.done && !task.cancelled && taskRef(salt, task) === ref) ?? null;
}

/**
 * Where a link lands. The task's own project wins over the one in the link, because the task may have moved since the mail went out.
 * No task and no project means the inbox: the app still opens somewhere useful.
 */
export function landing(task: Task | null, project?: string): { nav: NavTarget; task: Task | null } {
	const name = task ? task.project : project;
	return { nav: name ? { type: "project", name } : { type: "inbox" }, task };
}
