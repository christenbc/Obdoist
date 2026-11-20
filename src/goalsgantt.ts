/**
 * Goals on a timeline: the days a goal covers and what dragging its bar writes back.
 * Pure module (no Obsidian), unit-tested. The axis and pixel maths are the task Gantt's (`gantt.ts`).
 */
import { addDays } from "./dates";
import type { Goal } from "./goals";

/** How far from today the timeline may reach: goals last months, so wider than the task Gantt. */
export const GOAL_AXIS_LIMITS = { back: 730, ahead: 730 };

export interface GoalSpan {
	start: string;
	end: string;
}

/** `start` to `end`. A goal with one of them is a one-day bar on it, and one with neither has no bar. */
export function goalSpan(g: Pick<Goal, "start" | "end">): GoalSpan | undefined {
	const dates = [g.start, g.end].filter((d): d is string => !!d).sort();
	if (!dates.length) return undefined;
	return { start: dates[0], end: dates[dates.length - 1] };
}

export interface GoalDatesPatch {
	start?: string;
	end?: string;
}

/**
 * What one bar drag writes. Moving shifts the dates the goal has; the left edge sets `start`
 * (never past the end) and the right edge sets `end` (never before the start).
 */
export function goalDragPatch(g: Pick<Goal, "start" | "end">, mode: "move" | "start" | "end", delta: number): GoalDatesPatch {
	const span = goalSpan(g);
	if (!delta || !span) return {};
	if (mode === "move") {
		return { ...(g.start ? { start: addDays(g.start, delta) } : {}), ...(g.end ? { end: addDays(g.end, delta) } : {}) };
	}
	if (mode === "start") {
		const next = addDays(span.start, delta);
		return { start: next > span.end ? span.end : next };
	}
	const next = addDays(span.end, delta);
	return { end: next < span.start ? span.start : next };
}
