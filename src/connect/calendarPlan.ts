/**
 * What goes to a calendar and what comes back, with no network and no files.
 *
 * A task is on the calendar when it is open, has a date and a time (`⏰`), and passes the chosen filter.
 * What leaves the vault: the title (or a generic one), the start, the length and the reminders in minutes.
 * The `hash` of each item is what the plugin saw when it uploaded: a change coming back names that hash, so
 * the plugin can tell whether the task moved here in the meantime.
 */
import { addDays } from "../dates";
import type { LinePatch } from "../codec";
import type { ReminderOffset, ReminderUnit } from "../model";
import { normalizeClock, normalizeReminders, remindersEqual, taskReminderIdentity } from "../reminders";
import { taskDate } from "../taskdates";
import { taskRef } from "./schedule";

/** Same window the server keeps: a week back to ninety days ahead, and at most 300 events. */
export const CAL_BACK_DAYS = 7;
export const CAL_AHEAD_DAYS = 90;
export const CAL_MAX_ITEMS = 300;

export type TitleMode = "task" | "generic";
/** Where the reminders of a synced task go: both, only the calendar (Obdoist stays quiet), or only Obdoist (the event has none). */
export type ReminderMode = "both" | "calendar" | "obdoist";
export type CalendarProviderId = "google" | "microsoft";

/** How many reminders each calendar can hold. Google five, Outlook one. The rest stay with Obdoist. */
export const PROVIDER_REMINDERS: Record<CalendarProviderId, number> = { google: 5, microsoft: 1 };

export interface CalendarOptions {
	titleMode: TitleMode;
	genericTitle: string;
	/** minutes, used when the task has no `⏱️` */
	defaultDuration: number;
	reminderMode: ReminderMode;
}

/** The fields of a task this module reads. */
export interface CalTask {
	done: boolean;
	cancelled: boolean;
	scheduled?: string;
	due?: string;
	time?: string;
	duration?: number;
	reminders: readonly ReminderOffset[];
	id?: string;
	habitId?: string;
	path: string;
	titleRaw: string;
	title: string;
}

/** An item of `PUT /v1/calendar/tasks`. */
export interface CalendarItem {
	ref: string;
	title: string;
	start: string;
	durationMin: number;
	reminders: number[];
	hash: string;
}

/** A change from `GET /v1/calendar/changes`. */
export interface CalendarChange {
	id: string;
	ref: string;
	provider: CalendarProviderId;
	kind: "move" | "delete";
	start: string | null;
	durationMin: number | null;
	reminders: number[] | null;
	baseHash: string;
}

const UNIT_MINUTES: Record<ReminderUnit, number> = { m: 1, h: 60, d: 1440, w: 10080 };

export const offsetMinutes = (o: ReminderOffset): number => o.n * UNIT_MINUTES[o.unit];

/** Minutes before the start, longest lead first as the task keeps them. Duplicates and absurd leads are dropped. */
export function reminderMinutes(list: readonly ReminderOffset[]): number[] {
	const out: number[] = [];
	for (const offset of normalizeReminders(list)) {
		const m = offsetMinutes(offset);
		if (m <= 40320 && !out.includes(m)) out.push(m);
	}
	return out;
}

/** The shortest way to write a number of minutes: `1w`, `2d`, `3h`, `45m`. */
export function minutesToOffset(minutes: number): ReminderOffset {
	if (minutes <= 0) return { n: 0, unit: "m" };
	if (minutes % 10080 === 0) return { n: minutes / 10080, unit: "w" };
	if (minutes % 1440 === 0) return { n: minutes / 1440, unit: "d" };
	if (minutes % 60 === 0) return { n: minutes / 60, unit: "h" };
	return { n: minutes, unit: "m" };
}

/** Short stable text hash. Not for secrecy: it only has to tell two states apart. */
function hash53(text: string): string {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const ch = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function effectiveDuration(task: Pick<CalTask, "duration">, opts: Pick<CalendarOptions, "defaultDuration">): number {
	const n = task.duration ?? opts.defaultDuration;
	return Number.isInteger(n) && n >= 1 && n <= 1440 ? n : Math.min(1440, Math.max(1, Math.round(opts.defaultDuration) || 30));
}

/** Reminders as the event carries them. Obdoist-only mode leaves the event without any. */
export function eventReminders(task: Pick<CalTask, "reminders">, opts: Pick<CalendarOptions, "reminderMode">): number[] {
	return opts.reminderMode === "obdoist" ? [] : reminderMinutes(task.reminders);
}

/** The date and time a task claims on the calendar, or null when it does not qualify. */
export function slotOf(task: CalTask): { date: string; time: string } | null {
	if (task.done || task.cancelled) return null;
	const date = taskDate(task);
	const time = normalizeClock(task.time);
	return date && time ? { date, time } : null;
}

/** What the plugin saw: start, length and reminders. A title edit is not a change here. */
export function calendarHash(task: CalTask, opts: CalendarOptions): string {
	const slot = slotOf(task);
	if (!slot) return "";
	return hash53(`${slot.date}T${slot.time}|${effectiveDuration(task, opts)}|${eventReminders(task, opts).join(",")}`);
}

/** A handle of at least six characters, which is what the server asks for. */
export function calendarRef(salt: string, task: Pick<CalTask, "id" | "habitId" | "path" | "titleRaw">): string {
	return taskRef(salt, task).padStart(6, "0");
}

/** The window of dates that are sent, as `YYYY-MM-DD`. */
export function windowOf(todayS: string): { from: string; to: string } {
	return { from: addDays(todayS, -CAL_BACK_DAYS), to: addDays(todayS, CAL_AHEAD_DAYS) };
}

/** The tasks that belong on the calendar, in start order, at most 300. */
export function selectForCalendar<T extends CalTask>(tasks: readonly T[], todayS: string, match: (task: T) => boolean = () => true): T[] {
	const { from, to } = windowOf(todayS);
	const picked: Array<{ task: T; at: string }> = [];
	for (const task of tasks) {
		const slot = slotOf(task);
		if (!slot || slot.date < from || slot.date > to || !match(task)) continue;
		picked.push({ task, at: `${slot.date}T${slot.time}` });
	}
	picked.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
	return picked.slice(0, CAL_MAX_ITEMS).map((x) => x.task);
}

/** Tasks that would be on the calendar but have no stable identity yet. A habit has its own id. */
export const needsId = (task: Pick<CalTask, "id" | "habitId">): boolean => !task.id && !task.habitId;

function eventTitle(task: CalTask, opts: CalendarOptions): string {
	const text = opts.titleMode === "generic" ? opts.genericTitle : task.title || task.titleRaw || "—";
	const plain = text.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").replace(/\s+/g, " ").trim();
	const clipped = plain.length > 140 ? `${plain.slice(0, 139)}…` : plain;
	return clipped || "—";
}

export function buildItems(tasks: readonly CalTask[], salt: string, opts: CalendarOptions): CalendarItem[] {
	const items: CalendarItem[] = [];
	const seen = new Set<string>();
	for (const task of tasks) {
		const slot = slotOf(task);
		if (!slot) continue;
		const ref = calendarRef(salt, task);
		if (seen.has(ref)) continue;
		seen.add(ref);
		items.push({
			ref,
			title: eventTitle(task, opts),
			start: `${slot.date}T${slot.time}`,
			durationMin: effectiveDuration(task, opts),
			reminders: eventReminders(task, opts),
			hash: calendarHash(task, opts),
		});
	}
	return items;
}

/**
 * The reminders a task keeps after the calendar says what it holds now. What the calendar could not hold
 * (the farther ones past its limit) stays; what it holds replaces the nearer ones.
 */
export function mergeReminders(current: readonly ReminderOffset[], fromCalendar: readonly number[], provider: CalendarProviderId): ReminderOffset[] {
	const mine = reminderMinutes(current);
	const sorted = [...mine].sort((a, b) => a - b);
	const held = new Set(sorted.slice(0, PROVIDER_REMINDERS[provider]));
	const kept = mine.filter((m) => !held.has(m));
	const next = [...new Set([...kept, ...fromCalendar.filter((m) => Number.isInteger(m) && m >= 0 && m <= 40320)])];
	return normalizeReminders(next.map(minutesToOffset));
}

export type Incoming = { patch: LinePatch } | { skip: "conflict" | "noop" };

/**
 * The edit a change from the calendar asks for.
 * The task must still be as it was when the server last saw it; otherwise the vault wins and the next upload
 * puts the task back on the calendar.
 */
export function incomingPatch(task: CalTask, change: CalendarChange, opts: CalendarOptions): Incoming {
	const slot = slotOf(task);
	if (!slot || calendarHash(task, opts) !== change.baseHash) return { skip: "conflict" };
	if (change.kind === "delete") {
		// it stays a dated task: only the time and the length go, so it is no longer on any calendar. The bell stays.
		const patch: LinePatch = { time: null };
		if (task.duration !== undefined) patch.duration = null;
		return { patch };
	}
	const patch: LinePatch = {};
	const [date, time] = (change.start ?? "").split("T");
	const clock = normalizeClock(time);
	if (!date || !clock || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { skip: "noop" };
	if (date !== slot.date) {
		if (task.scheduled) patch.scheduled = date;
		else patch.due = date;
	}
	if (clock !== slot.time) patch.time = clock;
	const now = effectiveDuration(task, opts);
	if (change.durationMin !== null && Number.isInteger(change.durationMin) && change.durationMin >= 1 && change.durationMin <= 1440 && change.durationMin !== now) {
		patch.duration = change.durationMin;
	}
	// the calendar's own list only counts when the reminders were meant for it
	if (opts.reminderMode !== "obdoist" && change.reminders) {
		const next = mergeReminders(task.reminders, change.reminders, change.provider);
		if (!remindersEqual(next, normalizeReminders(task.reminders))) patch.reminders = next;
	}
	return Object.keys(patch).length ? { patch } : { skip: "noop" };
}

/** Tasks the calendar already covers, so the local watch and the email may leave their bell alone (calendar-only mode). */
export function coveredIdentities<T extends CalTask>(tasks: readonly T[], todayS: string, match: (task: T) => boolean): Set<string> {
	return new Set(selectForCalendar(tasks, todayS, match).map((task) => taskReminderIdentity(task)));
}
