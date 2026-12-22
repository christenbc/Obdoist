import { habitStats } from "./habits";
import type { HabitLog } from "./habitlog";

/** A habit streak of this many expected days is enough to show the funding note. */
export const FUNDING_STREAK = 7;
/** This many completed tasks, habit days included, is the other way the note appears. */
export const FUNDING_DONE = 50;

export const SPONSOR_URL = "https://github.com/sponsors/christenbc";
export const COFFEE_URL = "https://buymeacoffee.com/christen.bc";

/** Finished one-off tasks, plus each day marked done in a habit log. Cancelled tasks are left out. */
export function doneCount(tasks: Iterable<{ done: boolean; cancelled: boolean; recurrence?: string }>, habits: Iterable<HabitLog>): number {
	let n = 0;
	for (const task of tasks) if (task.done && !task.cancelled && !task.recurrence) n++;
	for (const log of habits) for (const state of log.entries.values()) if (state === "done") n++;
	return n;
}

/** Longest run of expected days across fixed-schedule habits. A flexible habit counts weeks or months, not days. */
export function bestDayStreak(habits: Iterable<HabitLog>, todayS: string, weekStart: number): number {
	let best = 0;
	for (const log of habits) {
		const stats = habitStats(log, todayS, weekStart);
		if (stats.unit === "day" || stats.unit === "time") best = Math.max(best, stats.best);
	}
	return best;
}

/** The note is due once either threshold has been reached. */
export function fundingDue(done: number, bestDayStreak: number): boolean {
	return done >= FUNDING_DONE || bestDayStreak >= FUNDING_STREAK;
}
