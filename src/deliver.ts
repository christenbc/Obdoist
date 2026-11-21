/**
 * What may leave the vault for the paid delivery server: titles, times, projects, and a reminder key.
 * Paths, note bodies, comments, and member emails stay here. The local reminder watch does not use this.
 */
import { habitUnits } from "./habits";
import type { HabitLog } from "./habitlog";
import { memberKey } from "./members";
import { fireAt, normalizeClock, normalizeReminders, reminderKey, taskReminderIdentity } from "./reminders";
import { taskDate } from "./taskdates";

export const DELIVER_HORIZON_MS = 48 * 60 * 60 * 1000;
export const DELIVER_MAX_BELLS = 100;
export const DELIVER_MAX_LINES = 40;
const TITLE_MAX = 140;

export interface DeliverItem {
	title: string;
	project?: string;
	/** Assignee as a name, never an address. */
	who?: string;
}

export interface DeliverBell {
	key: string;
	fireAt: string;
	title: string;
	project?: string;
}

export interface DeliverAssignment {
	key: string;
	memberKey: string;
	title: string;
	project?: string;
	when?: string;
}

export interface DeliverSchedule {
	timezone: string;
	digestHour: string;
	vaultId?: string;
	/** Which vault this upload belongs to. The server replaces only that vault's rows. */
	vaultKey?: string;
	vaultName?: string;
	digest: { overdue: DeliverItem[]; today: DeliverItem[]; habits: DeliverItem[] };
	bells: DeliverBell[];
	seen: string[];
	assignments: DeliverAssignment[];
}

export interface DeliverTask {
	done: boolean;
	cancelled: boolean;
	reminders: readonly { n: number; unit: "m" | "h" | "d" | "w" }[];
	time?: string;
	id?: string;
	habitId?: string;
	path: string;
	titleRaw: string;
	title: string;
	scheduled?: string;
	due?: string;
	project?: string;
	assignee?: string;
}

function clip(text: string): string {
	const s = text.replace(/\s+/g, " ").trim();
	return s.length > TITLE_MAX ? `${s.slice(0, TITLE_MAX - 1)}…` : s;
}

function item(task: DeliverTask): DeliverItem {
	const title = clip(task.title || task.titleRaw || "—");
	const project = task.project ? clip(task.project) : undefined;
	const who = task.assignee && !task.assignee.includes("@") ? clip(task.assignee) : undefined;
	return { title, ...(project ? { project } : {}), ...(who ? { who } : {}) };
}

/** Habits still pending for today, using the same unit the habit view judges. */
export function habitsForDigest(logs: Iterable<HabitLog>, todayS: string, weekStart: number): DeliverItem[] {
	const out: DeliverItem[] = [];
	for (const log of logs) {
		const units = habitUnits(log, todayS, weekStart);
		const last = units[units.length - 1];
		if (!last || last.result !== "pending" || todayS < last.start || todayS > last.end) continue;
		const title = clip(log.title);
		if (!title) continue;
		out.push({ title, ...(log.project ? { project: clip(log.project) } : {}) });
		if (out.length >= DELIVER_MAX_LINES) break;
	}
	return out;
}

/**
 * Reminders whose fire time is inside the past or next 48 hours.
 * The key is the same one the local watch records, so `seen` suppresses a second send.
 */
export function bellsForSchedule(
	tasks: readonly DeliverTask[],
	now: Date,
	reminderTime: string,
	seen: ReadonlySet<string>,
): DeliverBell[] {
	const from = now.getTime() - DELIVER_HORIZON_MS;
	const to = now.getTime() + DELIVER_HORIZON_MS;
	const out: DeliverBell[] = [];
	for (const task of tasks) {
		if (task.done || task.cancelled || !task.reminders.length) continue;
		const date = taskDate(task);
		const time = normalizeClock(task.time) ?? normalizeClock(reminderTime);
		if (!date || !time) continue;
		const identity = taskReminderIdentity(task);
		for (const offset of normalizeReminders(task.reminders)) {
			const fire = fireAt(date, time, offset);
			if (!fire) continue;
			const ms = fire.getTime();
			if (ms < from || ms > to) continue;
			const key = reminderKey(identity, fire);
			if (seen.has(key)) continue;
			out.push({
				key,
				fireAt: fire.toISOString(),
				title: clip(task.title || task.titleRaw || "—"),
				...(task.project ? { project: clip(task.project) } : {}),
			});
		}
	}
	out.sort((a, b) => a.fireAt.localeCompare(b.fireAt) || a.key.localeCompare(b.key));
	return out.slice(0, DELIVER_MAX_BELLS);
}

function assignmentsFor(tasks: readonly DeliverTask[], me: string): DeliverAssignment[] {
	const out: DeliverAssignment[] = [];
	const seen = new Set<string>();
	for (const task of tasks) {
		if (task.done || task.cancelled || !task.assignee || task.assignee.includes("@")) continue;
		const who = memberKey(task.assignee);
		if (!who || who.includes("@") || (me && who === me)) continue;
		const key = taskReminderIdentity(task);
		if (seen.has(key)) continue;
		seen.add(key);
		const when = taskDate(task);
		out.push({
			key,
			memberKey: who,
			title: clip(task.title || task.titleRaw || "—"),
			...(task.project ? { project: clip(task.project) } : {}),
			...(when ? { when } : {}),
		});
		if (out.length >= DELIVER_MAX_LINES) break;
	}
	return out;
}

export function buildSchedule(input: {
	tasks: readonly DeliverTask[];
	habits: Iterable<HabitLog>;
	todayS: string;
	now: Date;
	reminderTime: string;
	digestHour: string;
	weekStart: number;
	me: string;
	seen: readonly string[];
	timezone: string;
	vaultId?: string;
	vaultKey?: string;
	vaultName?: string;
}): DeliverSchedule {
	const seen = new Set(input.seen);
	const open = input.tasks.filter((task) => !task.done && !task.cancelled);
	const overdue: DeliverItem[] = [];
	const today: DeliverItem[] = [];
	for (const task of open) {
		const date = taskDate(task);
		if (!date) continue;
		if (date < input.todayS && overdue.length < DELIVER_MAX_LINES) overdue.push(item(task));
		else if (date === input.todayS && today.length < DELIVER_MAX_LINES) today.push(item(task));
	}
	const hour = normalizeClock(input.digestHour) ?? "09:00";
	return {
		timezone: input.timezone,
		digestHour: hour,
		...(input.vaultId ? { vaultId: input.vaultId } : {}),
		...(input.vaultKey ? { vaultKey: input.vaultKey } : {}),
		...(input.vaultName ? { vaultName: input.vaultName } : {}),
		digest: {
			overdue,
			today,
			habits: habitsForDigest(input.habits, input.todayS, input.weekStart),
		},
		bells: bellsForSchedule(input.tasks, input.now, input.reminderTime, seen),
		seen: input.seen.filter((key) => key.includes("|")).slice(0, 500),
		assignments: input.vaultId ? assignmentsFor(open, input.me) : [],
	};
}
