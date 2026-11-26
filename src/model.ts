export type Priority = 1 | 2 | 3 | 4;

/** How long before the task's date and time a reminder fires. `0m` is at that time. */
export type ReminderUnit = "m" | "h" | "d" | "w";

export interface ReminderOffset {
	n: number;
	unit: ReminderUnit;
}

/** A project section = a markdown heading (level 2+) inside the project note. */
export interface Section {
	name: string;
	/** 0-based line of the heading */
	line: number;
	level: number;
	/** plain paragraph lines right under the heading (shown as the section description) */
	description?: string[];
}

export type ChildKind = "desc" | "comment" | "task" | "opaque";

export interface ChildLine {
	line: number;
	kind: ChildKind;
	raw: string;
	/** description text / comment text (without prefix) */
	text: string;
	/** comment timestamp (raw) */
	ts?: string;
	/** comment author: the member note name (from `👤 [[Name]]` at the start of the comment) */
	author?: string;
	/** the author link target exactly as written, to rewrite it unchanged */
	authorRaw?: string;
}

export interface Task {
	key: string;
	path: string;
	/** 0-based line number in the file */
	line: number;
	/** last line (inclusive) of the task block (task + indented children) */
	endLine: number;
	indent: string;
	raw: string;
	status: string;
	done: boolean;
	cancelled: boolean;
	/** `- [/]`: started, not finished (Obsidian Tasks' "In progress") */
	inProgress: boolean;
	/** text before the first emoji token, tags included */
	titleRaw: string;
	/** display title (tags removed) */
	title: string;
	due?: string;
	scheduled?: string;
	start?: string;
	doneDate?: string;
	/** ❌ date, when the task was cancelled */
	cancelledDate?: string;
	created?: string;
	time?: string;
	/** planned duration in minutes (⏱️ 1h30m) */
	duration?: number;
	/** `🔔 1d,30m`: how long before the date and time to notify. Unrecognized pieces stay on the line. */
	reminders: ReminderOffset[];
	priority: Priority;
	recurrence?: string;
	/** `🎯 N`: times per period for a flexible habit */
	target?: number;
	/** `🧭 [[Note]]`: the goal this task is aligned to (the note name) */
	goal?: string;
	/** `^hb-xxxxxx`: the habit log this recurring task writes to */
	habitId?: string;
	id?: string;
	blockedBy: string[];
	/** member the task is assigned to: the note name from `👤 [[Name]]` */
	assignee?: string;
	labels: string[];
	project?: string;
	heading?: string;
	/** section (heading level 2+) the task sits under, if any */
	section?: string;
	sectionLine?: number;

	parent?: Task;
	subtasks: Task[];
	children: ChildLine[];
	description: string[];
	comments: ChildLine[];

	blockers: Task[];
	blocks: Task[];
	isBlocked: boolean;
	missingDeps: string[];
}

/**
 * An open task uses the half-filled circle when it is started (`[/]`), or when any
 * sub-task under it is done. Done and cancelled tasks do not. `isDone` overrides a
 * sub-task's saved state (the task dialog toggles children before writing them).
 */
export function showsAsInProgress(task: Task, isDone: (s: Task) => boolean = (s) => s.done): boolean {
	if (task.done || task.cancelled) return false;
	if (task.inProgress) return true;
	return hasDoneDescendant(task, isDone);
}

function hasDoneDescendant(task: Task, isDone: (s: Task) => boolean): boolean {
	for (const s of task.subtasks) {
		if (s.cancelled) continue;
		if (isDone(s) || hasDoneDescendant(s, isDone)) return true;
	}
	return false;
}

/** A user-defined filter: a note in the filters folder, with a name plus a query (see query.ts and filternotes.ts). */
export interface CustomFilter {
	id: string;
	name: string;
	query: string;
	/** "" = vault accent, a palette name, or a custom `#rrggbb` */
	color?: string;
	/** vault path of the note that holds it */
	path?: string;
}

export type ViewMode = "list" | "board" | "calendar" | "gantt";
export type GanttZoom = "day" | "week" | "month";
export type CalRange = "year" | "month" | "week" | "3days" | "day";
export type GroupBy = "none" | "date" | "project" | "priority" | "label" | "assignee" | "goal";
export type SortBy = "priority" | "date" | "created" | "name" | "manual";

export interface ViewState {
	mode: ViewMode;
	calRange: CalRange;
	ganttZoom: GanttZoom;
	groupBy: GroupBy;
	sortBy: SortBy;
	descending: boolean;
	priority: Priority | 0;
	label: string;
	/** "" all | "me" | "me+none" | "none" | a member key */
	assignee: string;
	hideBlocked: boolean;
	/** only tasks marked `[/]` */
	onlyInProgress: boolean;
	showCompleted: boolean;
	showCancelled: boolean;
}

/** Built-in filters on the Filters & Labels page, in display order. */
export const BUILTIN_FILTER_IDS = ["p1", "p2", "p3", "p4", "overdue", "deadline", "mine", "blocked", "inprogress", "nodate", "started", "blocking", "cancelled"] as const;

export type BuiltinFilterId = (typeof BUILTIN_FILTER_IDS)[number];

export function isBuiltinFilterId(id: string): id is BuiltinFilterId {
	return (BUILTIN_FILTER_IDS as readonly string[]).includes(id);
}

export type NavTarget =
	| { type: "inbox" }
	| { type: "today" }
	| { type: "upcoming" }
	| { type: "dashboard" }
	| { type: "habits" }
	/** one habit in detail (its id is the `hb-…` of the log) */
	| { type: "habit"; id: string }
	| { type: "goals" }
	/** one goal: the note name, as written in `🧭 [[Note]]` */
	| { type: "goal"; name: string }
	| { type: "filters" }
	| { type: "members" }
	| { type: "completed" }
	| { type: "project"; name: string }
	| { type: "label"; name: string }
	| { type: "filter"; id: BuiltinFilterId }
	| { type: "custom"; id: string }
	| { type: "search"; query: string };

export function navKey(n: NavTarget): string {
	switch (n.type) {
		case "project":
		case "label":
			return `${n.type}:${n.name}`;
		case "filter":
			return `filter:${n.id}`;
		case "custom":
			return `custom:${n.id}`;
		case "habit":
			return `habit:${n.id}`;
		case "goal":
			return `goal:${n.name}`;
		case "search":
			return "search";
		default:
			return n.type;
	}
}
