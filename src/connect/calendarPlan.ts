/**
 * What goes to a calendar and what comes back, with no network and no files.
 *
 * A task is on the calendar when it has a date and passes the chosen filter. With a time (`⏰`) it is an event at that time,
 * without one it takes the whole day. A finished task stays, marked. One that repeats is an event for the occurrence it is on
 * and a series for the ones after it.
 * What leaves the vault: the title (or a generic one), the start, the length, the reminders in minutes, whether it is finished,
 * its priority and its repeat. The link in the event is made by the server from the vault's name and the task's opaque handle.
 * The `hash` of each item is what the plugin saw when it uploaded: a change coming back names that hash, so
 * the plugin can tell whether the task moved here in the meantime.
 */
import { addDays } from "../dates";
import { extractLabels, type LinePatch } from "../codec";
import type { Priority, ReminderOffset, ReminderUnit } from "../model";
import { parseRecurrence, step, withinEnd, type Rule } from "../recurrence";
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
	priority?: Priority;
	recurrence?: string;
}

/** An item of `PUT /v1/calendar/tasks`. */
export interface CalendarItem {
	ref: string;
	title: string;
	start: string;
	durationMin: number;
	reminders: number[];
	hash: string;
	allDay?: true;
	done?: true;
	priority?: number;
	/** The item is a series that begins at `start` */
	rule?: RepeatRule;
	/** The task the event's link opens, when it is not `ref` */
	link?: string;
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
	allDay: boolean | null;
	/** Null when these did not change */
	title: string | null;
	done: boolean | null;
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

/** Reminders as the event carries them. Obdoist-only mode leaves the event without any, and a finished task rings nowhere. */
export function eventReminders(task: Pick<CalTask, "reminders" | "done">, opts: Pick<CalendarOptions, "reminderMode">): number[] {
	return opts.reminderMode === "obdoist" || task.done ? [] : reminderMinutes(task.reminders);
}

export interface Slot {
	date: string;
	/** null: the task has no `⏰` and takes the whole day */
	time: string | null;
}

/** The day, and the time if it has one, a task claims on the calendar. A finished task keeps its place; a cancelled one has none. */
export function slotOf(task: Pick<CalTask, "cancelled" | "scheduled" | "due" | "time">): Slot | null {
	if (task.cancelled) return null;
	const date = taskDate(task);
	return date ? { date, time: normalizeClock(task.time) ?? null } : null;
}

const repeats = (task: Pick<CalTask, "recurrence">): boolean => !!task.recurrence && !!parseRecurrence(task.recurrence);

/** The name as the calendar shows it: no links, no marks. */
function plainName(text: string): string {
	return text
		.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2")
		.replace(/\[([^\]]+)\]\(https?:\/\/[^)\s]+\)/g, "$1")
		.replace(/==(?:[🔴🟥🟠🟧🟡🟨🟢🟩🔵🟦🟣🟪])?(.+?)==/gu, "$1")
		.replace(/\*{1,3}([^*]+)\*{1,3}/g, "$1")
		.replace(/~~(.+?)~~/g, "$1")
		.replace(/`([^`]+)`/g, "$1")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * What the plugin saw, in two parts: when (start, length, reminders) and the name. A change from the calendar is judged
 * by the part it touches, so a rename here does not undo a move made there. Generic titles leave the name out.
 */
export function calendarHash(task: CalTask, opts: CalendarOptions): string {
	const slot = slotOf(task);
	if (!slot) return "";
	const when = slot.time ? `${slot.date}T${slot.time}|${effectiveDuration(task, opts)}|${eventReminders(task, opts).join(",")}` : slot.date;
	return `${hash53(when)}.${opts.titleMode === "generic" ? "" : hash53(task.title || task.titleRaw)}`;
}

/**
 * A handle of at least six characters, which is what the server asks for. Finishing a repeating task leaves the finished
 * line and a new one that can share an id, so the finished one is known by its date too.
 */
export function calendarRef(salt: string, task: Pick<CalTask, "id" | "habitId" | "path" | "titleRaw"> & Partial<Pick<CalTask, "done" | "recurrence" | "scheduled" | "due">>): string {
	const ref = task.done && task.recurrence ? hash53(`${salt}\u0002${taskReminderIdentity(task)}|done|${taskDate(task) ?? ""}`) : taskRef(salt, task);
	return ref.padStart(6, "0");
}

/** The handle of the occurrences that follow the one the task is on. */
export function seriesRef(salt: string, task: Pick<CalTask, "id" | "habitId" | "path" | "titleRaw">): string {
	return hash53(`${salt}\u0002${taskReminderIdentity(task)}|series`).padStart(6, "0");
}

/** The window of dates that are sent, as `YYYY-MM-DD`. */
export function windowOf(todayS: string): { from: string; to: string } {
	return { from: addDays(todayS, -CAL_BACK_DAYS), to: addDays(todayS, CAL_AHEAD_DAYS) };
}

/** What the server is told of a repeat. */
export type RepeatRule = Omit<Rule, "whenDone">;

/**
 * The occurrences after the one the task is on, as a series: its rule and the first day. The current one is an event of its own,
 * so it can be moved or finished alone. Null when the task does not repeat, or its next date depends on when it is finished.
 */
export function seriesOf(task: CalTask, todayS: string): { rule: RepeatRule; start: string } | null {
	const date = taskDate(task);
	const parsed = task.recurrence && !task.done && !task.cancelled ? parseRecurrence(task.recurrence) : null;
	if (!date || !parsed || parsed.whenDone || parsed.interval > 999) return null;
	const { whenDone: _, ...rule } = parsed;
	const { from, to } = windowOf(todayS);
	let start = step(parsed, date);
	for (let guard = 0; start < from && guard < 5000; guard++) start = step(parsed, start);
	return start >= from && start <= to && withinEnd(start, rule.until) ? { rule, start } : null;
}

/** Events the user deleted on a calendar, by handle: what the task said then. It stays off the calendars until it says something else. */
export type Skipped = Readonly<Record<string, string>>;
/** What has to change for a deleted event to come back: its day and time, or the repeat of a series. */
export const skipKey = (task: CalTask, series: boolean): string => (series ? (task.recurrence ?? "") : `${taskDate(task) ?? ""}T${normalizeClock(task.time) ?? ""}`);

/**
 * The tasks that belong on the calendar: open ones in date order, then finished ones, latest first, so a long week of
 * finished tasks never takes the place of one still to do.
 */
export function selectForCalendar<T extends CalTask>(tasks: readonly T[], todayS: string, match: (task: T) => boolean = () => true): T[] {
	const { from, to } = windowOf(todayS);
	const picked: Array<{ task: T; at: string }> = [];
	for (const task of tasks) {
		const slot = slotOf(task);
		// an overdue task that repeats is still here for the occurrences to come
		if (!slot || slot.date > to || (slot.date < from && !seriesOf(task, todayS))) continue;
		// a finished task with no id was never on a calendar, and is not worth writing one on
		if ((task.done && needsId(task)) || !match(task)) continue;
		picked.push({ task, at: `${slot.date}T${slot.time ?? ""}` });
	}
	picked.sort((a, b) => Number(a.task.done) - Number(b.task.done) || (a.at === b.at ? 0 : a.at < b.at !== a.task.done ? -1 : 1));
	return picked.slice(0, CAL_MAX_ITEMS).map((x) => x.task);
}

/** Tasks that would be on the calendar but have no stable identity yet. A habit has its own id. */
export const needsId = (task: Pick<CalTask, "id" | "habitId">): boolean => !task.id && !task.habitId;

const TITLE_MAX = 140;

function eventTitle(task: CalTask, opts: CalendarOptions): string {
	const text = opts.titleMode === "generic" ? opts.genericTitle : task.title || task.titleRaw || "—";
	const plain = text.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").replace(/\s+/g, " ").trim();
	const clipped = plain.length > TITLE_MAX ? `${plain.slice(0, TITLE_MAX - 1)}…` : plain;
	return clipped || "—";
}

export function buildItems(tasks: readonly CalTask[], salt: string, opts: CalendarOptions, todayS: string, skipped: Skipped = {}): CalendarItem[] {
	const items: CalendarItem[] = [];
	const seen = new Set<string>();
	const { from } = windowOf(todayS);
	const add = (task: CalTask, date: string, ref: string, series?: { rule: RepeatRule; link: string }) => {
		if (seen.has(ref) || items.length >= CAL_MAX_ITEMS || skipped[ref] === skipKey(task, !!series)) return;
		seen.add(ref);
		const time = normalizeClock(task.time);
		items.push({
			ref,
			title: eventTitle(task, opts),
			start: `${date}T${time ?? "00:00"}`,
			durationMin: time ? effectiveDuration(task, opts) : 1440,
			reminders: time ? eventReminders(task, opts) : [],
			hash: calendarHash(task, opts),
			...(time ? {} : { allDay: true }),
			...(task.done ? { done: true } : {}),
			...(task.priority && task.priority < 4 ? { priority: task.priority } : {}),
			...series,
		});
	};
	for (const task of tasks) {
		const slot = slotOf(task);
		if (!slot) continue;
		const ref = calendarRef(salt, task);
		if (slot.date >= from) add(task, slot.date, ref);
		const next = seriesOf(task, todayS);
		if (next) add(task, next.start, seriesRef(salt, task), { rule: next.rule, link: ref });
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

const MARKERS_RE = /(?:📅|⏳|🛫|✅|❌|➕|⏰|⏱|👤|🧭|🎯|🔔|🔁|🆔|⛔|🏁|🔺|⏫|🔼|🔽|⏬)\uFE0F?/gu;
const SPAN_RE = /\[\[[^\]]+\]\]|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|==.+?==|\*{1,3}[^*]+\*{1,3}|~~.+?~~|`[^`]+`/gu;

/**
 * The text of the task line for a name given on the calendar. The calendar shows no links, marks or labels, so the ones the
 * task had come back: a link or a mark when its words are still there, and every label. Task fields typed there are not read.
 */
export function renamedTitle(task: Pick<CalTask, "titleRaw">, name: string): string {
	let text = name.replace(MARKERS_RE, "").replace(/\s+/g, " ").trim();
	if (!text) return "";
	let from = 0;
	for (const [span] of task.titleRaw.matchAll(SPAN_RE)) {
		const words = plainName(span);
		const at = words ? text.indexOf(words, from) : -1;
		if (at < 0) continue;
		text = text.slice(0, at) + span + text.slice(at + words.length);
		from = at + span.length;
	}
	const has = extractLabels(text);
	return [text, ...extractLabels(task.titleRaw).filter((l) => !has.includes(l)).map((l) => `#${l}`)].join(" ");
}

export type Incoming = { patch: LinePatch; done?: boolean } | { skip: "conflict" | "noop" | "unlink" };

/**
 * The edit a change from the calendar asks for. `series` when it is of the occurrences to come: their hour, length and name are
 * the task's, their day is not.
 * What the change touches must still be as it was when the server last saw it; otherwise the vault wins and the next upload
 * puts the task back on the calendar.
 */
export function incomingPatch(task: CalTask, change: CalendarChange, opts: CalendarOptions, series = false): Incoming {
	const slot = slotOf(task);
	const [when, name] = calendarHash(task, opts).split(".");
	const [baseWhen, baseName] = change.baseHash.split(".");
	if (!slot) return { skip: "conflict" };
	const same = when === baseWhen;
	// the task keeps its date and time; only its event is gone
	if (change.kind === "delete") return { skip: same ? "unlink" : "conflict" };

	const patch: LinePatch = {};
	if (same && change.start) timePatch(task, slot, change, opts, series, patch);
	const cut = change.title?.endsWith("…") && plainName(task.title).length > TITLE_MAX;
	if (change.title && opts.titleMode === "task" && !cut && (baseName === undefined || baseName === name) && change.title !== plainName(task.title)) {
		const title = renamedTitle(task, change.title);
		if (title && title !== task.titleRaw) patch.title = title;
	}
	// A mark on a repeating task is for the date it had. A finished occurrence already has its next one: reopening it would leave two.
	const may = !repeats(task) || (same && change.done === true);
	const done = change.done !== null && change.done !== task.done && may ? change.done : undefined;
	if (Object.keys(patch).length || done !== undefined) return { patch, ...(done === undefined ? {} : { done }) };
	return { skip: same ? "noop" : "conflict" };
}

function timePatch(task: CalTask, slot: Slot, change: CalendarChange, opts: CalendarOptions, series: boolean, patch: LinePatch): void {
	const [date, time] = (change.start ?? "").split("T");
	const clock = normalizeClock(time);
	if (!date || !clock || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
	if (!series && date !== slot.date) {
		if (task.scheduled) patch.scheduled = date;
		else patch.due = date;
	}
	if (change.allDay) {
		if (slot.time) patch.time = null;
		if (slot.time && task.duration !== undefined) patch.duration = null;
		return;
	}
	if (clock !== slot.time) patch.time = clock;
	const now = effectiveDuration(task, opts);
	if (change.durationMin !== null && Number.isInteger(change.durationMin) && change.durationMin >= 1 && change.durationMin <= 1440 && change.durationMin !== now) {
		patch.duration = change.durationMin;
	}
	// The calendar's own list only counts when the reminders were meant for it. An all-day or finished event had none of them.
	if (slot.time && !task.done && opts.reminderMode !== "obdoist" && change.reminders) {
		const next = mergeReminders(task.reminders, change.reminders, change.provider);
		if (!remindersEqual(next, normalizeReminders(task.reminders))) patch.reminders = next;
	}
}

/**
 * Tasks the calendar already covers, so the local watch and the email may leave their bell alone (calendar-only mode).
 * An all-day event carries no reminders, and neither does one that was deleted there: those stay with Obdoist.
 */
export function coveredIdentities<T extends CalTask>(tasks: readonly T[], todayS: string, match: (task: T) => boolean, isSkipped: (task: T) => boolean = () => false): Set<string> {
	const { from } = windowOf(todayS);
	return new Set(
		selectForCalendar(tasks, todayS, match)
			.filter((task) => !task.done && normalizeClock(task.time) && (taskDate(task) ?? "") >= from && !isSkipped(task))
			.map((task) => taskReminderIdentity(task)),
	);
}
