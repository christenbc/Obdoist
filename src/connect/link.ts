import { calendarRef } from "./calendarPlan";
import { taskRef } from "./schedule";
import type { NavTarget, Task } from "../model";

/** What an email link carries: the vault it was made for, the task handle, and the project name. All optional but the vault. */
export interface OpenLink {
	vault?: string;
	ref?: string;
	project?: string;
}

export function parseOpenLink(params: Record<string, string>): OpenLink {
	const text = (value: string | undefined, max: number) => {
		const s = (value ?? "").trim();
		return s && s.length <= max ? s : undefined;
	};
	return { vault: text(params.vault, 200), ref: text(params.ref, 24), project: text(params.project, 200) };
}

/** The task the handle names, or null. An open one first: a morning note points to those. A calendar event also stays for a finished one. */
export function findByRef(tasks: readonly Task[], salt: string, ref: string): Task | null {
	return tasks.find((task) => !task.done && !task.cancelled && taskRef(salt, task) === ref) ?? tasks.find((task) => !task.cancelled && calendarRef(salt, task) === ref) ?? null;
}

/**
 * Where a link lands. The task's own project wins over the one in the link, because the task may have moved since the mail went out.
 * No task and no project means the inbox: the app still opens somewhere useful.
 */
export function landing(task: Task | null, project?: string): { nav: NavTarget; task: Task | null } {
	const name = task ? task.project : project;
	return { nav: name ? { type: "project", name } : { type: "inbox" }, task };
}
