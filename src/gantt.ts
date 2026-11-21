/**
 * Gantt maths: which days a task covers, how to edit those days, and the
 * time axis. Pure module (no Obsidian), unit-tested.
 *
 * A task's bar runs from the earliest of 🛫 start / ⏳ date to the latest of
 * ⏳ date / 📅 deadline. A task with only a date is a one-day bar.
 * A repeating task has no deadline, so 📅 beside ⏳ does not extend its bar.
 */
import type { LinePatch } from "./codec";
import { addDays, diffDays, weekday } from "./dates";
import type { GanttZoom, Task } from "./model";
import { taskDate, taskDeadline } from "./taskdates";

type Dates = Pick<Task, "start" | "scheduled" | "due"> & { recurrence?: string | null };

export interface Span {
	start: string;
	end: string;
	/** the task's own date (⏳, or a lone 📅) */
	date?: string;
	/** 📅 deadline that sits next to a ⏳ date */
	deadline?: string;
}

export const ZOOM_PX: Record<GanttZoom, number> = { day: 36, week: 16, month: 5 };

export function taskSpan(x: Dates): Span | undefined {
	const date = taskDate(x);
	const deadline = taskDeadline(x);
	const dates = [x.start, date, deadline].filter((d): d is string => !!d).sort();
	if (!dates.length) return undefined;
	return { start: dates[0], end: dates[dates.length - 1], date, deadline };
}

/** Days a span covers (a one-day bar is 1). */
export const spanDays = (s: Span): number => diffDays(s.end, s.start) + 1;

/** Move every date of the task by the same number of days (one patch, one write). */
export function shiftPatch(x: Dates, delta: number): LinePatch {
	const patch: LinePatch = {};
	if (!delta) return patch;
	if (x.start) patch.start = addDays(x.start, delta);
	if (x.scheduled) patch.scheduled = addDays(x.scheduled, delta);
	if (x.due) patch.due = addDays(x.due, delta);
	return patch;
}

/** Dragging the left edge sets 🛫 (never later than the date; equal to the date removes it). */
export function resizeStartPatch(x: Dates, newStart: string): LinePatch {
	const date = taskDate(x);
	const start = date && newStart > date ? date : newStart;
	if (date && start === date) return x.start ? { start: null } : {};
	return { start };
}

/**
 * Dragging the right edge sets the 📅 deadline (never earlier than the date;
 * equal to the date removes it). A lone 📅 is really the date, so it is kept as ⏳.
 * A repeating task has no deadline, so the drag changes nothing.
 */
export function resizeEndPatch(x: Dates, newEnd: string): LinePatch {
	if (x.recurrence?.trim()) return {};
	const date = taskDate(x);
	if (!date) return { due: x.start && newEnd < x.start ? x.start : newEnd };
	const end = newEnd < date ? date : newEnd;
	if (end === date) return x.scheduled && x.due ? { due: null } : {};
	return x.scheduled ? { due: end } : { scheduled: date, due: end };
}

/** One bar drag, applied to a task of its own: move shifts every date, an edge resizes that task's span. */
export function barDragPatch(x: Dates, mode: "move" | "start" | "end", delta: number): LinePatch {
	if (!delta) return {};
	if (mode === "move") return shiftPatch(x, delta);
	const span = taskSpan(x);
	if (!span) return {};
	return mode === "start" ? resizeStartPatch(x, addDays(span.start, delta)) : resizeEndPatch(x, addDays(span.end, delta));
}

export interface Axis {
	first: string;
	last: string;
	days: number;
	dayPx: number;
}

/** Visible range: all bars plus a week before and a month after today, clamped to ~540 days (`limits` widens that). */
export function buildAxis(spans: Span[], today: string, zoom: GanttZoom, limits = { back: 180, ahead: 360 }): Axis {
	let first = addDays(today, -7);
	let last = addDays(today, 30);
	for (const s of spans) {
		if (s.start < first) first = s.start;
		if (s.end > last) last = s.end;
	}
	const lo = addDays(today, -limits.back);
	const hi = addDays(today, limits.ahead);
	if (first < lo) first = lo;
	if (last > hi) last = hi;
	first = addDays(first, -2);
	last = addDays(last, 2);
	return { first, last, days: diffDays(last, first) + 1, dayPx: ZOOM_PX[zoom] };
}

/** Pixel offset of the start of a day (clamped into the axis). */
export function xOf(axis: Axis, date: string): number {
	const d = Math.max(0, Math.min(axis.days, diffDays(date, axis.first)));
	return d * axis.dayPx;
}

/** Date under a pixel offset of the timeline. */
export function dateAt(axis: Axis, px: number): string {
	const d = Math.max(0, Math.min(axis.days - 1, Math.floor(px / axis.dayPx)));
	return addDays(axis.first, d);
}

/** Pixel offset where weeks start, for the grid lines. */
export function weekGridOffset(axis: Axis, weekStart: number): number {
	return ((weekStart - weekday(axis.first) + 7) % 7) * axis.dayPx;
}
