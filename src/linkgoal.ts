import { alignsTo, type Goal } from "./goals";
import type { Task } from "./model";
import { compareTitles, plainTitle } from "./parentmatch";
import { norm } from "./query";

/** How many matches the picker shows before asking for a narrower search. */
export const LINK_PAGE = 40;

export function taskLinkTitle(task: Task): string {
	return plainTitle(task.title) || task.title;
}

/**
 * Tasks that can still be aligned to `goal`: not cancelled, and not already on it.
 * Open tasks with no goal come first, then open tasks on another goal, then finished ones.
 */
export function linkCandidates(tasks: Task[], goal: Goal, query: string): { shown: Task[]; total: number } {
	const pool = tasks.filter((t) => !t.cancelled && !alignsTo(t, goal));
	const q = norm(query.trim());
	const matched = q ? pool.filter((t) => linkHaystack(t).includes(q)) : pool;
	matched.sort((a, b) => linkRank(a) - linkRank(b) || compareTitles(taskLinkTitle(a), taskLinkTitle(b)));
	return { shown: matched.slice(0, LINK_PAGE), total: matched.length };
}

function linkHaystack(task: Task): string {
	return norm([taskLinkTitle(task), task.project ?? "", task.goal ?? "", ...task.labels].join(" "));
}

/** 0 = open and unaligned, 1 = open on another goal, 2 = finished. */
function linkRank(task: Task): number {
	if (!task.done && !task.goal) return 0;
	if (!task.done) return 1;
	return 2;
}
