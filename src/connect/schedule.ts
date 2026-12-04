/**
 * What may leave the vault for the paid Connect server: titles, times, projects, a priority, a reminder key, and a salted `ref` per task.
 * The reminder key of a task with no `🆔` is a salted hash, never the note's path or its line (see `wireIdentity`).
 * Paths, note bodies, comments, and a member's address unless the member note has one in its `email` property, stay here.
 * The local reminder watch does not use this.
 */
import { habitUnits } from "../habits";
import type { HabitLog } from "../habitlog";
import { isEmail, memberKey } from "../members";
import type { Priority } from "../model";
import { fireAt, normalizeClock, normalizeReminders, reminderKey, taskReminderIdentity } from "../reminders";
import { taskDate } from "../taskdates";

export const SCHEDULE_HORIZON_MS = 48 * 60 * 60 * 1000;
export const SCHEDULE_MAX_BELLS = 100;
export const SCHEDULE_MAX_LINES = 40;
const TITLE_MAX = 140;

export interface ScheduleItem {
	title: string;
	project?: string;
	/** Opaque handle the email link carries back to this vault. See `taskRef`. */
	ref?: string;
	/** Assignee as a name, never an address. */
	who?: string;
	/** 1 red, 2 orange, 3 blue. Omitted for 4, the default grey check. */
	priority?: 1 | 2 | 3;
}

export interface ScheduleBell {
	key: string;
	fireAt: string;
	title: string;
	project?: string;
	ref?: string;
	/** 1 red, 2 orange, 3 blue. Omitted for 4, the default grey check. */
	priority?: 1 | 2 | 3;
}

export interface ScheduleAssignment {
	key: string;
	memberKey: string;
	title: string;
	project?: string;
	when?: string;
	/** Opaque handle the email link carries back to this vault. Same salt as a morning-note row. */
	ref?: string;
	/** 1 red, 2 orange, 3 blue. Omitted for 4, the default grey check. */
	priority?: 1 | 2 | 3;
}

/** A member note, as the server's invite form needs it: the folded key and the note's `email` property. */
export interface ScheduleMember {
	memberKey: string;
	email?: string;
}

const SCHEDULE_MAX_MEMBERS = 200;
/** What the server accepts. A longer name or address would make it refuse the whole upload. */
const MEMBER_KEY_MAX = 120;
const EMAIL_MAX = 254;

export interface Schedule {
	timezone: string;
	digestHour: string;
	/** Every member note of the vault, so the invite form on the account page can offer them. Only with `vaultKey`. */
	members?: ScheduleMember[];
	/** Which vault this upload belongs to. The server replaces only that vault's rows. */
	vaultKey?: string;
	vaultName?: string;
	/** This plugin handles `obsidian://obdoist-open`, so the server may link rows back to it. */
	links?: boolean;
	digest: { overdue: ScheduleItem[]; today: ScheduleItem[]; habits: ScheduleItem[] };
	bells: ScheduleBell[];
	seen: string[];
	assignments: ScheduleAssignment[];
}

export interface ScheduleTask {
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
	priority?: Priority;
}

/** `[[Note]]` and `[[Note|shown]]` read as plain text in a mail, not as brackets. */
function plain(text: string): string {
	return text.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2");
}

function clip(text: string): string {
	const s = plain(text).replace(/\s+/g, " ").trim();
	return s.length > TITLE_MAX ? `${s.slice(0, TITLE_MAX - 1)}…` : s;
}

/** The title of a row. A title that is only spaces or brackets would be refused by the server, so it falls back to a dash. */
function titleOf(task: Pick<ScheduleTask, "title" | "titleRaw">): string {
	return clip(task.title || task.titleRaw || "") || "—";
}

/** A project only when it says something: an empty one would make the server refuse the whole upload. */
function projectField(project: string | undefined): { project?: string } {
	const text = project ? clip(project) : "";
	return text ? { project: text } : {};
}

/**
 * A short opaque handle for a task, salted with a value that never leaves the vault.
 * The server keeps it with the row and puts it in the email link. When the link comes back, the plugin hashes
 * its own tasks the same way and finds the match, so no path is sent. Not a security hash: it only has to
 * be stable, short, and useless to anyone who lacks the salt. 53 bits is far more than one vault needs.
 */
export function taskRef(salt: string, task: Pick<ScheduleTask, "id" | "habitId" | "path" | "titleRaw">): string {
	return hash53(`${salt}\u0000${taskReminderIdentity(task)}`);
}

/**
 * The reminder identity as the server sees it. A task with a `🆔` or a habit id keeps it. Any other task is known
 * locally by its path and its whole line, which would send the path and the raw text and can pass the server's length limit,
 * so it goes as a salted hash that stays the same for the same line in the same note.
 */
export function wireIdentity(salt: string, identity: string): string {
	return identity.startsWith("line:") ? `line:${hash53(`${salt}\u0001${identity}`)}` : identity;
}

/** A local reminder key (`identity|time`) in the form the server stores. */
export function wireReminderKey(salt: string, key: string): string {
	const cut = key.lastIndexOf("|");
	return cut < 0 ? key : `${wireIdentity(salt, key.slice(0, cut))}${key.slice(cut)}`;
}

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

/** Only a priority above the default travels. 4 is the grey check and needs no field. */
function priorityField(priority: Priority | undefined): { priority?: 1 | 2 | 3 } {
	if (priority === 1 || priority === 2 || priority === 3) return { priority };
	return {};
}

function item(task: ScheduleTask, refSalt?: string): ScheduleItem {
	const title = titleOf(task);
	const project = task.project ? clip(task.project) || undefined : undefined;
	const who = task.assignee && !task.assignee.includes("@") ? clip(task.assignee) : undefined;
	const ref = refSalt ? taskRef(refSalt, task) : undefined;
	return { title, ...(project ? { project } : {}), ...(who ? { who } : {}), ...(ref ? { ref } : {}), ...priorityField(task.priority) };
}

/** Habits still pending for today, using the same unit the habit view judges. */
export function habitsForDigest(logs: Iterable<HabitLog>, todayS: string, weekStart: number): ScheduleItem[] {
	const out: ScheduleItem[] = [];
	for (const log of logs) {
		const units = habitUnits(log, todayS, weekStart);
		const last = units[units.length - 1];
		if (!last || last.result !== "pending" || todayS < last.start || todayS > last.end) continue;
		const title = clip(log.title);
		if (!title) continue;
		out.push({ title, ...projectField(log.project) });
		if (out.length >= SCHEDULE_MAX_LINES) break;
	}
	return out;
}

/**
 * Reminders whose fire time is inside the past or next 48 hours.
 * The key is the same one the local watch records, so `seen` suppresses a second send.
 */
export function bellsForSchedule(
	tasks: readonly ScheduleTask[],
	now: Date,
	reminderTime: string,
	seen: ReadonlySet<string>,
	refSalt?: string,
	/** identities whose reminders a calendar carries ("calendar only"): no bell leaves for them */
	skip?: ReadonlySet<string>,
): ScheduleBell[] {
	const from = now.getTime() - SCHEDULE_HORIZON_MS;
	const to = now.getTime() + SCHEDULE_HORIZON_MS;
	const out: ScheduleBell[] = [];
	for (const task of tasks) {
		if (task.done || task.cancelled || !task.reminders.length) continue;
		if (skip?.size && skip.has(taskReminderIdentity(task))) continue;
		const date = taskDate(task);
		const time = normalizeClock(task.time) ?? normalizeClock(reminderTime);
		if (!date || !time) continue;
		const identity = taskReminderIdentity(task);
		for (const offset of normalizeReminders(task.reminders)) {
			const fire = fireAt(date, time, offset);
			if (!fire) continue;
			const ms = fire.getTime();
			if (ms < from || ms > to) continue;
			// what rang here is recorded under the local key; what leaves is under the wire key
			if (seen.has(reminderKey(identity, fire))) continue;
			out.push({
				key: reminderKey(wireIdentity(refSalt ?? "", identity), fire),
				fireAt: fire.toISOString(),
				title: titleOf(task),
				...projectField(task.project),
				...(refSalt ? { ref: taskRef(refSalt, task) } : {}),
				...priorityField(task.priority),
			});
		}
	}
	out.sort((a, b) => a.fireAt.localeCompare(b.fireAt) || a.key.localeCompare(b.key));
	return out.slice(0, SCHEDULE_MAX_BELLS);
}

/** Name and address of each member note. Nothing else of the note leaves the vault, and nobody is mailed from this: the owner presses Invite. */
function membersFor(members: readonly { key: string; email?: string }[]): ScheduleMember[] {
	const out: ScheduleMember[] = [];
	for (const member of members) {
		if (!member.key || member.key.includes("@") || member.key.length > MEMBER_KEY_MAX) continue;
		// an address that is not one, or is too long, is left out: the member still shows, without it
		const email = member.email?.trim();
		out.push({ memberKey: member.key, ...(email && email.length <= EMAIL_MAX && isEmail(email) ? { email } : {}) });
		if (out.length >= SCHEDULE_MAX_MEMBERS) break;
	}
	return out;
}

function assignmentsFor(tasks: readonly ScheduleTask[], me: string, salt: string): ScheduleAssignment[] {
	const out: ScheduleAssignment[] = [];
	const seen = new Set<string>();
	// The server knows who is uploading and never tells them about their own tasks. "Me" is in `data.json`, which two people
	// can share, so it only orders the rows: the tasks for "Me" go last and are the first to fall past the limit.
	const mine = (task: ScheduleTask) => (me && task.assignee && memberKey(task.assignee) === me ? 1 : 0);
	for (const task of [...tasks].sort((a, b) => mine(a) - mine(b))) {
		if (task.done || task.cancelled || !task.assignee || task.assignee.includes("@")) continue;
		const who = memberKey(task.assignee);
		if (!who || who.includes("@") || who.length > MEMBER_KEY_MAX) continue;
		const identity = taskReminderIdentity(task);
		if (seen.has(identity)) continue;
		seen.add(identity);
		const when = taskDate(task);
		out.push({
			key: wireIdentity(salt, identity),
			memberKey: who,
			title: titleOf(task),
			...projectField(task.project),
			...(when ? { when } : {}),
			...priorityField(task.priority),
			...(salt ? { ref: taskRef(salt, task) } : {}),
		});
		if (out.length >= SCHEDULE_MAX_LINES) break;
	}
	return out;
}

export function buildSchedule(input: {
	tasks: readonly ScheduleTask[];
	habits: Iterable<HabitLog>;
	todayS: string;
	now: Date;
	reminderTime: string;
	digestHour: string;
	weekStart: number;
	me: string;
	seen: readonly string[];
	timezone: string;
	/** The member notes of this vault. They go up only together with `vaultKey`, which is what the server's vault is made from. */
	members?: readonly { key: string; email?: string }[];
	vaultKey?: string;
	vaultName?: string;
	/** Salt for the link handle in each row. Without it rows carry no `ref`. */
	refSalt?: string;
	/** identities whose reminders a calendar carries; they get no bell */
	skipBells?: ReadonlySet<string>;
}): Schedule {
	const seen = new Set(input.seen);
	const open = input.tasks.filter((task) => !task.done && !task.cancelled);
	const overdue: ScheduleItem[] = [];
	const today: ScheduleItem[] = [];
	for (const task of open) {
		const date = taskDate(task);
		if (!date) continue;
		if (date < input.todayS && overdue.length < SCHEDULE_MAX_LINES) overdue.push(item(task, input.refSalt));
		else if (date === input.todayS && today.length < SCHEDULE_MAX_LINES) today.push(item(task, input.refSalt));
	}
	const hour = normalizeClock(input.digestHour) ?? "09:00";
	return {
		timezone: input.timezone,
		digestHour: hour,
		...(input.vaultKey && input.members ? { members: membersFor(input.members) } : {}),
		...(input.vaultKey ? { vaultKey: input.vaultKey } : {}),
		...(input.vaultName ? { vaultName: input.vaultName } : {}),
		...(input.refSalt ? { links: true } : {}),
		digest: {
			overdue,
			today,
			habits: habitsForDigest(input.habits, input.todayS, input.weekStart),
		},
		bells: bellsForSchedule(input.tasks, input.now, input.reminderTime, seen, input.refSalt, input.skipBells),
		seen: input.seen
			.filter((key) => key.includes("|"))
			.map((key) => wireReminderKey(input.refSalt ?? "", key))
			.slice(0, 500),
		assignments: input.vaultKey ? assignmentsFor(open, input.me, input.refSalt ?? "") : [],
	};
}
