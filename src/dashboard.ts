/**
 * Dashboard figures, read from the task index. Nothing here writes the vault: the page does, through the editor.
 *
 * Counting:
 * - Cancelled tasks are left out of progress, pace and load.
 * - Progress uses leaf tasks, so a parent and its subtasks are not the same piece of work twice.
 * - Minutes on a parent are skipped when an open descendant already carries a duration.
 * - A date is only the current one. Reschedules are not visible.
 * - "Unassigned" is a health problem only when there is a team who could own the task.
 */
import { addDays, diffDays, startOfWeek } from "./dates";
import type { Goal } from "./goals";
import { memberColor, memberKey, type Member } from "./members";
import type { Task } from "./model";
import { taskDate, taskDeadline } from "./taskdates";

/** Blocks of the page the user can hide, in the order the menu lists them. */
export const DASH_BLOCKS = ["focus", "open", "week", "goals", "people", "projects", "rhythm", "hygiene", "graph"] as const;
export type DashBlock = (typeof DASH_BLOCKS)[number];

export const hiddenBlocks = (value: unknown): DashBlock[] => (Array.isArray(value) ? DASH_BLOCKS.filter((b) => value.includes(b)) : []);

/** Hours a day the user has for tasks, to the half hour. 0 means they have not said. */
export function dayHoursSetting(value: unknown): number {
	const n = typeof value === "string" ? Number(value.trim().replace(",", ".")) : typeof value === "number" ? value : NaN;
	return Number.isFinite(n) && n > 0 && n <= 24 ? Math.max(0.5, Math.round(n * 2) / 2) : 0;
}

/** Days without a completion or a comment before a project with open work turns red. */
export const STALE_DAYS = 14;

export type Health = "green" | "amber" | "red";
export type HealthReason = "deadline" | "blocked" | "stale" | "overdue" | "nodate" | "unassigned";

export interface DashInput {
	tasks: Task[];
	today: string;
	weekStart: number;
	/** member key of "me", or "" */
	me: string;
	members: Member[];
	/** active project names, including notes that have no tasks yet */
	projects: string[];
	isInbox: (task: Task) => boolean;
	/** goal notes; the week strip is omitted when there is no active goal */
	goals?: Goal[];
	/** project -> parent project, for the graph; absent means a flat list */
	parentOf?: (name: string) => string | undefined;
	/** events of the subscribed calendars, one per day they touch */
	events?: DayEvent[];
	/** minutes a day the user has for tasks; absent or 0 means no limit */
	capacity?: number;
}

/** What the week needs of a calendar event. Minutes from midnight. */
export interface DayEvent {
	date: string;
	allDay: boolean;
	start: number;
	end: number;
}

/** Why a task is among the ones to do now. The order here is the order on the page. */
export const FOCUS_REASONS = ["late", "due", "blocking", "overdue", "p1", "today"] as const;
export type FocusReason = (typeof FOCUS_REASONS)[number];

export interface FocusItem {
	task: Task;
	reason: FocusReason;
}

export interface NowStats {
	today: number;
	todayTimed: number;
	overdue: number;
	oldestOverdueDays: number | null;
	next7: number;
	next7Minutes: number;
	p1: number;
	noDate: number;
	inbox: number;
	oldestInboxDays: number | null;
	shouldHaveStarted: number;
	blockingPath: number;
}

export interface SectionHealth {
	name: string;
	health: Health;
	progress: number | null;
	overdue: number;
}

export interface ProjectHealth {
	name: string;
	health: Health;
	reasons: HealthReason[];
	progress: number | null;
	leafDone: number;
	leafOpen: number;
	overdue: number;
	oldestOverdueDays: number | null;
	nearestDeadline: string | null;
	deadlinesSoon: number;
	blocked: number;
	brokenDeps: number;
	noDate: number;
	unassigned: number;
	inactiveDays: number | null;
	remainingMinutes: number;
	sections: SectionHealth[];
}

export interface PersonLoad {
	key: string;
	name: string;
	color?: string;
	open: number;
	overdue: number;
	p1: number;
	weekMinutes: number;
	done7: number;
	done30: number;
	blockingOthers: number;
	comments7: number;
}

export interface Imbalance {
	kind: "minutes" | "p1";
	heavyKey: string;
	lightKey: string;
}

export interface RhythmDay {
	date: string;
	completed: number;
}

export interface Rhythm {
	days: RhythmDay[];
	created: number;
	completed: number;
	streak: number;
	medianOpenAge: number | null;
	medianCycle: number | null;
	onTime: number;
	onTimeSample: number;
	thisWeekDone: number;
	lastWeekDone: number;
	thisWeekMinutes: number;
	lastWeekMinutes: number;
}

export interface DayLoad {
	date: string;
	minutes: number;
	tasks: number;
	clashes: number;
	/** the open tasks of the day, by time */
	list: Task[];
	/** tasks whose time is not in `minutes`, because nobody wrote how long they take */
	unsized: number;
	/** minutes taken by calendar events. Events at the same time count once; all-day ones do not count. */
	events: number;
	/** minutes past the daily limit, 0 when it fits or there is no limit */
	over: number;
}

export interface Clash {
	date: string;
	a: string;
	b: string;
	/** file each title was written in, so a wikilink inside it can open */
	pathA: string;
	pathB: string;
}

export interface Hygiene {
	p1: number;
	open: number;
	p1Inflated: boolean;
	outside: number;
	overdueLabels: { label: string; count: number }[];
	mixedParents: number;
	recurringOverdue: number;
}

export interface Review {
	done: number;
	created: number;
	slipped: number;
	advancedProjects: string[];
	comments: number;
}

export interface Dashboard {
	empty: boolean;
	team: boolean;
	now: NowStats;
	projects: ProjectHealth[];
	people: PersonLoad[];
	unassignedDeadlines: number;
	imbalance: Imbalance | null;
	rhythm: Rhythm;
	week: DayLoad[];
	clashes: Clash[];
	deadlinesThisWeek: number;
	hygiene: Hygiene;
	review: Review;
	/** what to do now, most pressing first */
	focus: FocusItem[];
	lists: DashLists;
}

/** Tasks behind a figure that has no view of its own. */
export interface DashLists {
	later: Task[];
	outside: Task[];
	mixed: Task[];
	recurring: Task[];
}

const isOpen = (t: Task) => !t.done && !t.cancelled;
const isFinished = (t: Task) => t.done && !t.cancelled;
const who = (t: Task): string => (t.assignee ? memberKey(t.assignee) : "");

const inRange = (d: string | undefined, from: string, to: string): boolean => !!d && d >= from && d <= to;

const commentDay = (ts?: string): string | undefined => (ts && /^\d{4}-\d{2}-\d{2}/.test(ts) ? ts.slice(0, 10) : undefined);

function median(xs: number[]): number | null {
	if (!xs.length) return null;
	const s = [...xs].sort((a, b) => a - b);
	const mid = Math.floor(s.length / 2);
	if (s.length % 2) return s[mid];
	return Math.round((s[mid - 1] + s[mid]) / 2);
}

function subtreeHasDuration(t: Task): boolean {
	return t.subtasks.some((s) => !!s.duration || subtreeHasDuration(s));
}

/** Duration written on this task, unless a descendant already has its own. */
function countMinutes(t: Task): number {
	if (!t.duration || subtreeHasDuration(t)) return 0;
	return t.duration;
}

function openDescendantHasDuration(t: Task): boolean {
	return t.subtasks.some((s) => (isOpen(s) && !!s.duration) || openDescendantHasDuration(s));
}

function openMinutes(t: Task): number {
	if (!isOpen(t) || !t.duration || openDescendantHasDuration(t)) return 0;
	return t.duration;
}

function timeMinutes(time: string | undefined): number | null {
	if (!time) return null;
	const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	if (h > 23 || min > 59) return null;
	return h * 60 + min;
}

/** Overlap of the two timed tasks. A missing duration is a one-minute point, so equal times clash. */
function overlaps(a: Task, b: Task): boolean {
	const as = timeMinutes(a.time);
	const bs = timeMinutes(b.time);
	if (as === null || bs === null) return false;
	const ad = a.duration && a.duration > 0 ? a.duration : 1;
	const bd = b.duration && b.duration > 0 ? b.duration : 1;
	return as < bs + bd && bs < as + ad;
}

function lastActivity(tasks: Task[]): string | null {
	let best: string | null = null;
	const consider = (d?: string) => {
		if (d && (!best || d > best)) best = d;
	};
	for (const t of tasks) {
		if (isFinished(t)) consider(t.doneDate);
		for (const c of t.comments) consider(commentDay(c.ts));
	}
	return best;
}

function leavesOf(t: Task): Task[] {
	if (!t.subtasks.length) return [t];
	return t.subtasks.flatMap(leavesOf);
}

/** An open task that blocks something whose deadline is due this week or already past, directly or further down the chain. */
export function blocksSoon(t: Task, horizon: string): boolean {
	const seen = new Set<Task>();
	const stack = [...t.blocks];
	while (stack.length) {
		const b = stack.pop()!;
		if (seen.has(b)) continue;
		seen.add(b);
		if (!isOpen(b)) continue;
		const dl = taskDeadline(b);
		if (dl && dl <= horizon) return true;
		stack.push(...b.blocks);
	}
	return false;
}

interface HealthRead {
	health: Health;
	reasons: HealthReason[];
	inactiveDays: number | null;
}

function healthOf(tasks: Task[], today: string, assignMatters: boolean): HealthRead {
	const open = tasks.filter(isOpen);
	const last = lastActivity(tasks);
	const inactiveDays = last ? diffDays(today, last) : null;
	const reasons: HealthReason[] = [];
	if (open.some((t) => { const d = taskDeadline(t); return !!d && d < today; })) reasons.push("deadline");
	if (open.some((t) => t.isBlocked)) reasons.push("blocked");
	const stale = open.length > 0 && (inactiveDays !== null ? inactiveDays >= STALE_DAYS : open.some((t) => !!t.created && diffDays(today, t.created) >= STALE_DAYS));
	if (stale) reasons.push("stale");
	if (open.some((t) => { const d = taskDate(t); return !!d && d < today; })) reasons.push("overdue");
	if (open.some((t) => !taskDate(t))) reasons.push("nodate");
	if (assignMatters && open.some((t) => !t.assignee)) reasons.push("unassigned");
	const red = reasons.some((r) => r === "deadline" || r === "blocked" || r === "stale");
	return { health: red ? "red" : reasons.length ? "amber" : "green", reasons, inactiveDays };
}

function progressOf(tasks: Task[]): { progress: number | null; leafDone: number; leafOpen: number } {
	const leaves = tasks.filter((t) => t.subtasks.length === 0 && !t.cancelled);
	const leafDone = leaves.filter((t) => t.done).length;
	const leafOpen = leaves.filter((t) => !t.done).length;
	const total = leafDone + leafOpen;
	return { progress: total ? leafDone / total : null, leafDone, leafOpen };
}

function oldestOverdue(tasks: Task[], today: string): number | null {
	let oldest: number | null = null;
	for (const t of tasks) {
		if (!isOpen(t)) continue;
		const d = taskDate(t);
		if (!d || d >= today) continue;
		const n = diffDays(today, d);
		if (oldest === null || n > oldest) oldest = n;
	}
	return oldest;
}

function nearestDeadline(tasks: Task[]): string | null {
	let nearest: string | null = null;
	for (const t of tasks) {
		if (!isOpen(t)) continue;
		const d = taskDeadline(t);
		if (d && (!nearest || d < nearest)) nearest = d;
	}
	return nearest;
}

function countComments(tasks: Task[], mode: "member" | "all" | "none", key: string, from: string, to: string): number {
	if (mode === "none") return 0;
	let n = 0;
	for (const t of tasks) {
		for (const c of t.comments) {
			if (!inRange(commentDay(c.ts), from, to)) continue;
			if (mode === "all" || (c.author && memberKey(c.author) === key)) n++;
		}
	}
	return n;
}

interface PersonDraft {
	key: string;
	name: string;
	color?: string;
	assigned: Task[];
	comments: "member" | "all" | "none";
}

function personLoad(all: Task[], draft: PersonDraft, today: string, horizon: string, ago6: string, ago29: string): PersonLoad {
	const open = draft.assigned.filter(isOpen);
	return {
		key: draft.key,
		name: draft.name,
		color: draft.color,
		open: open.length,
		overdue: open.filter((t) => { const d = taskDate(t); return !!d && d < today; }).length,
		p1: open.filter((t) => t.priority === 1).length,
		weekMinutes: open.filter((t) => inRange(taskDate(t), today, horizon)).reduce((n, t) => n + openMinutes(t), 0),
		done7: draft.assigned.filter((t) => isFinished(t) && inRange(t.doneDate, ago6, today)).length,
		done30: draft.assigned.filter((t) => isFinished(t) && inRange(t.doneDate, ago29, today)).length,
		blockingOthers: open.filter((t) => t.blocks.some((b) => isOpen(b) && who(b) !== draft.key)).length,
		comments7: countComments(all, draft.comments, draft.key, ago6, today),
	};
}

function imbalanceOf(rows: PersonLoad[]): Imbalance | null {
	const people = rows.filter((r) => r.key);
	if (people.length < 2) return null;
	const byMinutes = [...people].sort((a, b) => b.weekMinutes - a.weekMinutes);
	const heavy = byMinutes[0];
	const next = byMinutes[1];
	const light = people.find((p) => p.key !== heavy.key && p.open > 0 && p.weekMinutes === 0);
	if (heavy.weekMinutes >= 120 && light && heavy.weekMinutes >= next.weekMinutes * 2) {
		return { kind: "minutes", heavyKey: heavy.key, lightKey: light.key };
	}
	const p1heavy = [...people].sort((a, b) => b.p1 - a.p1)[0];
	const p1light = people.find((p) => p.open > 0 && p.p1 === 0);
	const totalP1 = people.reduce((n, p) => n + p.p1, 0);
	if (p1heavy && p1heavy.p1 >= 2 && p1heavy.p1 === totalP1 && p1light) {
		return { kind: "p1", heavyKey: p1heavy.key, lightKey: p1light.key };
	}
	return null;
}

function finishedMinutes(tasks: Task[], from: string, to: string): { count: number; minutes: number } {
	let count = 0;
	let minutes = 0;
	for (const t of tasks) {
		if (!isFinished(t) || !inRange(t.doneDate, from, to)) continue;
		count++;
		minutes += countMinutes(t);
	}
	return { count, minutes };
}

function isMixed(t: Task): boolean {
	if (!t.subtasks.length || t.cancelled) return false;
	const leaves = leavesOf(t).filter((s) => !s.cancelled);
	return leaves.some((s) => s.done) && leaves.some(isOpen);
}

export function buildDashboard(input: DashInput): Dashboard {
	const today = input.today;
	const horizon = addDays(today, 6);
	const ago6 = addDays(today, -6);
	const ago29 = addDays(today, -29);
	const tasks = input.tasks;
	const open = tasks.filter(isOpen);

	const keys = new Set(input.members.map((m) => m.key));
	if (input.me) keys.add(input.me);
	for (const t of tasks) {
		const k = who(t);
		if (k) keys.add(k);
	}
	const team = keys.size >= 2;

	const now = buildNow(tasks, open, today, horizon, input.isInbox);
	const projects = buildProjects(tasks, input.projects, today, horizon, team);
	const people = buildPeople(tasks, input.members, input.me, team, today, horizon, ago6, ago29);
	const rhythm = buildRhythm(tasks, today, ago6, ago29, input.weekStart);
	const { week, clashes } = buildWeek(open, today, input.events ?? [], input.capacity ?? 0);
	const hygiene = buildHygiene(tasks, open, today, input.isInbox);
	const review = buildReview(tasks, today, ago6, now.overdue);

	const names = new Set(input.projects);
	for (const t of tasks) if (t.project) names.add(t.project);

	return {
		empty: names.size === 0 && !tasks.some((t) => !t.cancelled),
		team,
		now,
		projects,
		people: people.rows,
		unassignedDeadlines: people.unassignedDeadlines,
		imbalance: people.imbalance,
		rhythm,
		week,
		clashes,
		deadlinesThisWeek: open.filter((t) => { const d = taskDeadline(t); return !!d && inRange(d, today, horizon); }).length,
		hygiene,
		review,
		focus: focusTasks(open, today, input.me),
		lists: {
			later: byDate(open.filter((t) => { const d = taskDate(t); return !!d && d > horizon; })),
			outside: open.filter((t) => isOutside(t, input.isInbox)),
			mixed: tasks.filter(isMixed),
			recurring: byDate(open.filter((t) => isRecurringOverdue(t, today))),
		},
	};
}

const byDate = (tasks: Task[]): Task[] => [...tasks].sort((a, b) => taskDate(a)!.localeCompare(taskDate(b)!) || byTime(a, b));
/** Tasks without a time go last. */
const byTime = (a: Task, b: Task): number => (timeMinutes(a.time) ?? 1440) - (timeMinutes(b.time) ?? 1440);
const isOutside = (t: Task, isInbox: (t: Task) => boolean): boolean => !t.project && !isInbox(t);
const isRecurringOverdue = (t: Task, today: string): boolean => !!t.recurrence && !!taskDate(t) && taskDate(t)! < today;

/** Assigned to another person. Without a "me" there is no telling, so nothing is. */
export const isSomeoneElses = (t: Task, me: string): boolean => !!me && !!who(t) && who(t) !== me;

/**
 * Open tasks that call for attention today, most pressing first, each with the strongest reason it has.
 * Left out: blocked ones, ones that start later, and ones someone else has (when we know who "me" is).
 */
export function focusTasks(open: Task[], today: string, me: string): FocusItem[] {
	const horizon = addDays(today, 6);
	const reasonOf = (t: Task): FocusReason | null => {
		const deadline = taskDeadline(t);
		if (deadline && deadline < today) return "late";
		if (deadline === today) return "due";
		const date = taskDate(t);
		// planned for a later day: that plan stands
		if (date && date > today) return null;
		if (blocksSoon(t, horizon)) return "blocking";
		if (!date) return null;
		if (date < today) return "overdue";
		return t.priority === 1 ? "p1" : "today";
	};
	const items: FocusItem[] = [];
	for (const task of open) {
		if (task.isBlocked || (task.start && task.start > today)) continue;
		if (isSomeoneElses(task, me)) continue;
		const reason = reasonOf(task);
		if (reason) items.push({ task, reason });
	}
	const day = (t: Task) => taskDate(t) ?? "9999-99-99";
	return items.sort((a, b) => {
		const rank = FOCUS_REASONS.indexOf(a.reason) - FOCUS_REASONS.indexOf(b.reason);
		if (rank) return rank;
		const x = a.task;
		const y = b.task;
		if (a.reason === "late") return taskDeadline(x)!.localeCompare(taskDeadline(y)!) || x.priority - y.priority;
		if (a.reason === "p1" || a.reason === "today") return byTime(x, y) || x.priority - y.priority;
		return x.priority - y.priority || day(x).localeCompare(day(y)) || byTime(x, y);
	});
}

function buildNow(tasks: Task[], open: Task[], today: string, horizon: string, isInbox: (t: Task) => boolean): NowStats {
	const todayTasks = open.filter((t) => taskDate(t) === today);
	const inbox = open.filter((t) => !t.parent && isInbox(t));
	let oldestInbox: number | null = null;
	for (const t of inbox) {
		if (!t.created) continue;
		const n = diffDays(today, t.created);
		if (oldestInbox === null || n > oldestInbox) oldestInbox = n;
	}
	const next = open.filter((t) => inRange(taskDate(t), today, horizon));
	return {
		today: todayTasks.length,
		todayTimed: todayTasks.filter((t) => !!t.time).length,
		overdue: open.filter((t) => { const d = taskDate(t); return !!d && d < today; }).length,
		oldestOverdueDays: oldestOverdue(open, today),
		next7: next.length,
		next7Minutes: next.reduce((n, t) => n + openMinutes(t), 0),
		p1: open.filter((t) => t.priority === 1).length,
		noDate: open.filter((t) => !taskDate(t)).length,
		inbox: inbox.length,
		oldestInboxDays: oldestInbox,
		shouldHaveStarted: open.filter((t) => !!t.start && t.start < today).length,
		blockingPath: open.filter((t) => blocksSoon(t, horizon)).length,
	};
}

function buildProjects(tasks: Task[], names: string[], today: string, horizon: string, team: boolean): ProjectHealth[] {
	const byName = new Map<string, Task[]>();
	for (const name of names) byName.set(name, []);
	for (const t of tasks) {
		if (!t.project) continue;
		const list = byName.get(t.project);
		if (list) list.push(t);
		else byName.set(t.project, [t]);
	}
	const projects: ProjectHealth[] = [];
	for (const [name, list] of byName) {
		const open = list.filter(isOpen);
		const read = healthOf(list, today, team);
		const progress = progressOf(list);
		const sections = new Map<string, { line: number; tasks: Task[] }>();
		for (const t of list) {
			if (!t.section) continue;
			let g = sections.get(t.section);
			if (!g) sections.set(t.section, (g = { line: t.sectionLine ?? 0, tasks: [] }));
			g.tasks.push(t);
			if (t.sectionLine !== undefined && t.sectionLine < g.line) g.line = t.sectionLine;
		}
		projects.push({
			name,
			health: read.health,
			reasons: read.reasons,
			progress: progress.progress,
			leafDone: progress.leafDone,
			leafOpen: progress.leafOpen,
			overdue: open.filter((t) => { const d = taskDate(t); return !!d && d < today; }).length,
			oldestOverdueDays: oldestOverdue(list, today),
			nearestDeadline: nearestDeadline(list),
			deadlinesSoon: open.filter((t) => { const d = taskDeadline(t); return !!d && d <= horizon; }).length,
			blocked: open.filter((t) => t.isBlocked).length,
			brokenDeps: open.filter((t) => t.missingDeps.length > 0).length,
			noDate: open.filter((t) => !taskDate(t)).length,
			unassigned: open.filter((t) => !t.assignee).length,
			inactiveDays: read.inactiveDays,
			remainingMinutes: open.reduce((n, t) => n + openMinutes(t), 0),
			sections: [...sections.values()]
				.sort((a, b) => a.line - b.line || a.tasks[0].section!.localeCompare(b.tasks[0].section!))
				.map((g) => {
					const s = healthOf(g.tasks, today, team);
					const p = progressOf(g.tasks);
					return {
						name: g.tasks[0].section!,
						health: s.health,
						progress: p.progress,
						overdue: g.tasks.filter((t) => isOpen(t) && !!taskDate(t) && taskDate(t)! < today).length,
					};
				}),
		});
	}
	const rank: Record<Health, number> = { red: 0, amber: 1, green: 2 };
	projects.sort(
		(a, b) =>
			rank[a.health] - rank[b.health] ||
			b.overdue - a.overdue ||
			(a.nearestDeadline ?? "9999-99-99").localeCompare(b.nearestDeadline ?? "9999-99-99") ||
			a.name.localeCompare(b.name),
	);
	return projects;
}

function buildPeople(
	tasks: Task[],
	members: Member[],
	me: string,
	team: boolean,
	today: string,
	horizon: string,
	ago6: string,
	ago29: string,
): { rows: PersonLoad[]; unassignedDeadlines: number; imbalance: Imbalance | null } {
	const unassignedDeadlines = team ? tasks.filter((t) => isOpen(t) && !who(t) && !!taskDeadline(t)).length : 0;
	if (!team) {
		const mine = members.find((m) => m.key === me);
		const row = personLoad(tasks, {
			key: me,
			name: mine?.name ?? "",
			color: mine ? memberColor(mine) : undefined,
			assigned: tasks,
			comments: me ? "member" : "all",
		}, today, horizon, ago6, ago29);
		return { rows: [row], unassignedDeadlines, imbalance: null };
	}
	const known = new Set<string>();
	const drafts: PersonDraft[] = [];
	const ordered = [...members].sort((a, b) => a.name.localeCompare(b.name));
	for (const m of ordered) {
		known.add(m.key);
		drafts.push({
			key: m.key,
			name: m.name,
			color: memberColor(m),
			assigned: tasks.filter((t) => who(t) === m.key),
			comments: "member",
		});
	}
	if (me && !known.has(me)) {
		known.add(me);
		drafts.unshift({
			key: me,
			name: me,
			color: memberColor({ key: me }),
			assigned: tasks.filter((t) => who(t) === me),
			comments: "member",
		});
	}
	const ghosts = new Map<string, string>();
	for (const t of tasks) {
		const k = who(t);
		if (!k || known.has(k) || ghosts.has(k)) continue;
		ghosts.set(k, t.assignee ?? k);
	}
	for (const [key, name] of [...ghosts.entries()].sort((a, b) => a[1].localeCompare(b[1]))) {
		drafts.push({
			key,
			name,
			color: memberColor({ key }),
			assigned: tasks.filter((t) => who(t) === key),
			comments: "member",
		});
	}
	drafts.push({
		key: "",
		name: "",
		assigned: tasks.filter((t) => !who(t)),
		comments: "none",
	});
	const rows = drafts.map((d) => personLoad(tasks, d, today, horizon, ago6, ago29));
	return { rows, unassignedDeadlines, imbalance: imbalanceOf(rows) };
}

function buildRhythm(tasks: Task[], today: string, ago6: string, ago29: string, weekStart: number): Rhythm {
	const doneOn = new Map<string, number>();
	const doneDays = new Set<string>();
	for (const t of tasks) {
		if (!isFinished(t) || !t.doneDate) continue;
		doneDays.add(t.doneDate);
		doneOn.set(t.doneDate, (doneOn.get(t.doneDate) ?? 0) + 1);
	}
	const days: RhythmDay[] = [];
	for (let i = 29; i >= 0; i--) {
		const date = addDays(today, -i);
		days.push({ date, completed: doneOn.get(date) ?? 0 });
	}
	let streak = 0;
	let cursor = doneDays.has(today) ? today : addDays(today, -1);
	if (doneDays.has(cursor)) {
		while (doneDays.has(cursor) && streak < 3660) {
			streak++;
			cursor = addDays(cursor, -1);
		}
	}
	const ages: number[] = [];
	const cycles: number[] = [];
	let onTime = 0;
	let onTimeSample = 0;
	for (const t of tasks) {
		if (isOpen(t) && t.created) ages.push(diffDays(today, t.created));
		if (!isFinished(t) || !inRange(t.doneDate, ago29, today) || !t.doneDate) continue;
		if (t.created) {
			const cycle = diffDays(t.doneDate, t.created);
			if (cycle >= 0) cycles.push(cycle);
		}
		const plan = taskDeadline(t) ?? taskDate(t);
		if (!plan) continue;
		onTimeSample++;
		if (t.doneDate <= plan) onTime++;
	}
	const start = startOfWeek(today, weekStart);
	const thisWeek = finishedMinutes(tasks, start, today);
	const lastWeek = finishedMinutes(tasks, addDays(start, -7), addDays(today, -7));
	return {
		days,
		created: tasks.filter((t) => !t.cancelled && inRange(t.created, ago29, today)).length,
		completed: tasks.filter((t) => isFinished(t) && inRange(t.doneDate, ago29, today)).length,
		streak,
		medianOpenAge: median(ages),
		medianCycle: median(cycles),
		onTime,
		onTimeSample,
		thisWeekDone: thisWeek.count,
		lastWeekDone: lastWeek.count,
		thisWeekMinutes: thisWeek.minutes,
		lastWeekMinutes: lastWeek.minutes,
	};
}

/** Minutes covered by the timed events: two at the same time take the time once. */
function eventMinutes(events: DayEvent[]): number {
	const spans = events.filter((e) => !e.allDay && e.end > e.start).sort((a, b) => a.start - b.start);
	let total = 0;
	let until = 0;
	for (const e of spans) {
		total += Math.max(0, e.end - Math.max(e.start, until));
		until = Math.max(until, e.end);
	}
	return total;
}

/** No duration on it, nor on the parent or the open sub-tasks that would already account for its time. */
function isUnsized(t: Task): boolean {
	if (t.duration || openDescendantHasDuration(t)) return false;
	for (let p = t.parent; p; p = p.parent) if (isOpen(p) && p.duration) return false;
	return true;
}

function buildWeek(open: Task[], today: string, events: DayEvent[], capacity: number): { week: DayLoad[]; clashes: Clash[] } {
	const week: DayLoad[] = [];
	const clashes: Clash[] = [];
	for (let i = 0; i < 7; i++) {
		const date = addDays(today, i);
		const list = open.filter((t) => taskDate(t) === date).sort(byTime);
		const timed = list.filter((t) => timeMinutes(t.time) !== null);
		let n = 0;
		for (let a = 0; a < timed.length; a++) {
			for (let b = a + 1; b < timed.length; b++) {
				if (!overlaps(timed[a], timed[b])) continue;
				n++;
				clashes.push({ date, a: timed[a].title, b: timed[b].title, pathA: timed[a].path, pathB: timed[b].path });
			}
		}
		const minutes = list.reduce((sum, t) => sum + openMinutes(t), 0);
		const busy = eventMinutes(events.filter((e) => e.date === date));
		week.push({
			date,
			minutes,
			tasks: list.length,
			clashes: n,
			list,
			unsized: list.filter(isUnsized).length,
			events: busy,
			over: capacity > 0 ? Math.max(0, minutes + busy - capacity) : 0,
		});
	}
	return { week, clashes };
}

function buildHygiene(tasks: Task[], open: Task[], today: string, isInbox: (t: Task) => boolean): Hygiene {
	const p1 = open.filter((t) => t.priority === 1).length;
	const labels = new Map<string, number>();
	for (const t of open) {
		const d = taskDate(t);
		if (!d || d >= today) continue;
		for (const label of t.labels) labels.set(label, (labels.get(label) ?? 0) + 1);
	}
	return {
		p1,
		open: open.length,
		p1Inflated: open.length >= 4 && p1 / open.length >= 0.5,
		outside: open.filter((t) => isOutside(t, isInbox)).length,
		overdueLabels: [...labels.entries()]
			.map(([label, count]) => ({ label, count }))
			.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
		mixedParents: tasks.filter(isMixed).length,
		recurringOverdue: open.filter((t) => isRecurringOverdue(t, today)).length,
	};
}

function buildReview(tasks: Task[], today: string, ago6: string, slipped: number): Review {
	const advanced = new Set<string>();
	let comments = 0;
	for (const t of tasks) {
		if (isFinished(t) && inRange(t.doneDate, ago6, today) && t.project) advanced.add(t.project);
		for (const c of t.comments) if (inRange(commentDay(c.ts), ago6, today)) comments++;
	}
	return {
		done: tasks.filter((t) => isFinished(t) && inRange(t.doneDate, ago6, today)).length,
		created: tasks.filter((t) => !t.cancelled && inRange(t.created, ago6, today)).length,
		slipped,
		advancedProjects: [...advanced].sort((a, b) => a.localeCompare(b)),
		comments,
	};
}
