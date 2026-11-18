/**
 * Relative reminders (`🔔 1d,30m`).
 * Minutes and hours are a duration. Days and weeks are calendar steps that keep the clock time.
 * A piece this version does not understand (a future absolute time) is kept and written back.
 */
import { addDays, parseYmd, ymd } from "./dates";
import { t } from "./i18n";
import type { ReminderOffset, ReminderUnit } from "./model";

export const REMINDER_PRESETS: readonly ReminderOffset[] = [
	{ n: 0, unit: "m" },
	{ n: 5, unit: "m" },
	{ n: 15, unit: "m" },
	{ n: 30, unit: "m" },
	{ n: 1, unit: "h" },
	{ n: 2, unit: "h" },
	{ n: 1, unit: "d" },
	{ n: 2, unit: "d" },
	{ n: 1, unit: "w" },
];

export const MAX_REMINDERS = 8;
/** A missed reminder still fires if Obsidian was closed, but not after this long. */
export const REMINDER_CATCHUP_MS = 12 * 60 * 60 * 1000;
/** Ledger entries older than this are dropped. Longer than the catch-up window, so a live one is never forgotten. */
export const REMINDED_KEEP_MS = 2 * 24 * 60 * 60 * 1000;

const UNIT_MINUTES: Record<ReminderUnit, number> = { m: 1, h: 60, d: 1440, w: 10080 };
const PART_RE = /^(\d+)([mhdw])$/;

export interface ReminderValue {
	known: ReminderOffset[];
	unknown: string[];
}

export function isReminderUnit(value: string): value is ReminderUnit {
	return value === "m" || value === "h" || value === "d" || value === "w";
}

/** `0` of any unit is "at the time", written `0m`. */
export function canonicalize(offset: ReminderOffset): ReminderOffset | null {
	if (!Number.isInteger(offset.n) || offset.n < 0 || !isReminderUnit(offset.unit)) return null;
	return offset.n === 0 ? { n: 0, unit: "m" } : { n: offset.n, unit: offset.unit };
}

export function sameReminder(a: ReminderOffset, b: ReminderOffset): boolean {
	const left = canonicalize(a);
	const right = canonicalize(b);
	return !!left && !!right && left.n === right.n && left.unit === right.unit;
}

/** Longest first, duplicates dropped. Does not cap: a hand-written line keeps every offset. */
export function normalizeReminders(list: readonly ReminderOffset[]): ReminderOffset[] {
	const out: ReminderOffset[] = [];
	for (const item of list) {
		const offset = canonicalize(item);
		if (!offset || out.some((x) => sameReminder(x, offset))) continue;
		out.push(offset);
	}
	out.sort((a, b) => b.n * UNIT_MINUTES[b.unit] - a.n * UNIT_MINUTES[a.unit] || b.n - a.n);
	return out;
}

/** Label for a chip or a notification. `0m` is "at the time". */
export function reminderLabel(offset: ReminderOffset): string {
	const item = canonicalize(offset);
	if (!item || item.n === 0) return t("reminder.atTime");
	return t(item.n === 1 ? `reminder.before1.${item.unit}` : `reminder.before.${item.unit}`, item.n);
}

export function remindersText(list: readonly ReminderOffset[]): string {
	return normalizeReminders(list).map(reminderLabel).join(" · ");
}

export function formatOffset(offset: ReminderOffset): string {
	const item = canonicalize(offset) ?? { n: 0, unit: "m" as const };
	return `${item.n}${item.unit}`;
}

export function formatReminderList(list: readonly ReminderOffset[]): string {
	return normalizeReminders(list).map(formatOffset).join(",");
}

export function remindersEqual(a: readonly ReminderOffset[], b: readonly ReminderOffset[]): boolean {
	return formatReminderList(a) === formatReminderList(b);
}

export function parseReminderValue(raw: string | undefined): ReminderValue {
	if (!raw) return { known: [], unknown: [] };
	const known: ReminderOffset[] = [];
	const unknown: string[] = [];
	for (const part of raw.split(",")) {
		const s = part.trim();
		if (!s) continue;
		const m = PART_RE.exec(s);
		const offset = m && isReminderUnit(m[2]) ? canonicalize({ n: Number(m[1]), unit: m[2] }) : null;
		if (offset) known.push(offset);
		else unknown.push(s);
	}
	return { known: normalizeReminders(known), unknown };
}

/** Known offsets, then the pieces this version left alone. Null when the token should disappear. */
export function formatReminderToken(known: readonly ReminderOffset[], unknown: readonly string[]): string | null {
	const parts = normalizeReminders(known).map(formatOffset);
	const seen = new Set(parts);
	for (const piece of unknown) {
		const s = piece.trim();
		if (!s || seen.has(s)) continue;
		seen.add(s);
		parts.push(s);
	}
	return parts.length ? parts.join(",") : null;
}

/** Replace the known offsets and keep unrecognized pieces from the current token value. */
export function mergeReminderValue(existing: string | undefined, known: readonly ReminderOffset[] | null): string | null {
	const prev = parseReminderValue(existing);
	return formatReminderToken(known ?? [], prev.unknown);
}

/** Add one offset unless it is already there or the list is full. */
export function addReminder(list: readonly ReminderOffset[], item: ReminderOffset): ReminderOffset[] {
	const cur = normalizeReminders(list);
	const offset = canonicalize(item);
	if (!offset || offset.n > 999 || cur.some((x) => sameReminder(x, offset)) || cur.length >= MAX_REMINDERS) return cur;
	return normalizeReminders([...cur, offset]);
}

/** Turn a preset on or off. Adding stops at {@link MAX_REMINDERS}. */
export function toggleReminder(list: readonly ReminderOffset[], item: ReminderOffset): ReminderOffset[] {
	const cur = normalizeReminders(list);
	const offset = canonicalize(item);
	if (!offset) return cur;
	if (cur.some((x) => sameReminder(x, offset))) return cur.filter((x) => !sameReminder(x, offset));
	if (cur.length >= MAX_REMINDERS) return cur;
	return normalizeReminders([...cur, offset]);
}

/** `H:mm` or `HH:mm`, or null. */
export function normalizeClock(time: string | undefined): string | null {
	const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time?.trim() ?? "");
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	if (h > 23 || min > 59) return null;
	return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** When the reminder fires. Null when the date or the clock is not usable. */
export function fireAt(date: string, time: string, offset: ReminderOffset): Date | null {
	const clock = normalizeClock(time);
	if (!clock || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
	const [hh, mm] = clock.split(":").map(Number);
	const item = canonicalize(offset);
	if (!item) return null;
	if (item.unit === "m" || item.unit === "h") {
		const anchor = parseYmd(date);
		anchor.setHours(hh, mm, 0, 0);
		const minutes = item.unit === "h" ? item.n * 60 : item.n;
		return new Date(anchor.getTime() - minutes * 60_000);
	}
	const days = item.unit === "w" ? item.n * 7 : item.n;
	const shifted = parseYmd(addDays(date, -days));
	shifted.setHours(hh, mm, 0, 0);
	return shifted;
}

export function shouldNotify(now: number, fire: number, catchupMs = REMINDER_CATCHUP_MS): boolean {
	const delta = now - fire;
	return delta >= 0 && delta <= catchupMs;
}

/** Stable across a line moving. The fire instant makes the next occurrence of a repeat a new reminder. */
export function taskReminderIdentity(task: { id?: string; habitId?: string; path: string; titleRaw: string }): string {
	if (task.id) return `id:${task.id}`;
	if (task.habitId) return `habit:${task.habitId}`;
	return `line:${task.path}\u0000${task.titleRaw}`;
}

export function reminderKey(identity: string, fire: Date): string {
	return `${identity}|${fire.getTime()}`;
}

export function pruneReminded(keys: readonly string[], now: Date, keepMs = REMINDED_KEEP_MS): string[] {
	const cutoff = now.getTime() - keepMs;
	return keys.filter((key) => {
		const ms = Number(key.slice(key.lastIndexOf("|") + 1));
		return Number.isFinite(ms) && ms >= cutoff;
	});
}

export interface ReminderHit {
	offset: ReminderOffset;
	key: string;
	fire: Date;
}

/** Reminders that should fire now and have not been recorded yet. */
export function dueReminders(
	task: { done: boolean; cancelled: boolean; reminders: readonly ReminderOffset[]; time?: string; id?: string; habitId?: string; path: string; titleRaw: string },
	date: string | undefined,
	now: Date,
	reminderTime: string,
	ledger: ReadonlySet<string>,
): ReminderHit[] {
	if (task.done || task.cancelled || !date || !task.reminders.length) return [];
	const time = normalizeClock(task.time) ?? normalizeClock(reminderTime);
	if (!time) return [];
	const identity = taskReminderIdentity(task);
	const hits: ReminderHit[] = [];
	for (const offset of normalizeReminders(task.reminders)) {
		const fire = fireAt(date, time, offset);
		if (!fire || !shouldNotify(now.getTime(), fire.getTime())) continue;
		const key = reminderKey(identity, fire);
		if (ledger.has(key)) continue;
		hits.push({ offset, key, fire });
	}
	return hits;
}

/** Saved settings value. Anything malformed is dropped. At most {@link MAX_REMINDERS}. */
export function reminderSetting(value: unknown): ReminderOffset[] {
	if (!Array.isArray(value)) return [];
	const out: ReminderOffset[] = [];
	for (const item of value) {
		if (!item || typeof item !== "object") continue;
		const n = (item as { n?: unknown }).n;
		const unit = (item as { unit?: unknown }).unit;
		if (typeof n !== "number" || typeof unit !== "string" || !isReminderUnit(unit)) continue;
		const offset = canonicalize({ n, unit });
		if (offset && offset.n <= 999) out.push(offset);
	}
	return normalizeReminders(out).slice(0, MAX_REMINDERS);
}

export function clockSetting(value: unknown, fallback = "09:00"): string {
	return (typeof value === "string" && normalizeClock(value)) || fallback;
}

/** For tests and the row chip: the calendar day of a fire instant. */
export function fireDay(fire: Date): string {
	return ymd(fire);
}
