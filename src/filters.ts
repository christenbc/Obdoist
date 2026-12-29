import { addDays, formatDateLabel } from "./dates";
import { blocksSoon } from "./dashboard";
import { locale, t } from "./i18n";
import { compileFilter, norm, searchWords } from "./query";
import { goalKey, type Goal } from "./goals";
import { memberKey, type Member } from "./members";
import { compareTitles } from "./parentmatch";
import type { CustomFilter, NavTarget, Section, Task, ViewState } from "./model";
import type { Settings } from "./settings";

export interface Group {
	id: string;
	label: string;
	date?: string;
	overdue?: boolean;
	/** set for project sections (heading groups) */
	section?: Section;
	tasks: Task[];
}

/**
 * Tasks completed during this session stay in place (struck through) until
 * the user navigates elsewhere, like Todoist, instead of vanishing instantly.
 */
const recentDone = new Set<string>();
const rkey = (x: Task) => `${x.path}\u0000${x.titleRaw}`;
export const markRecentlyDone = (x: Task) => void recentDone.add(rkey(x));
export const unmarkRecentlyDone = (x: Task) => void recentDone.delete(rkey(x));

function containsTask(task: Task, ancestor: Task): boolean {
	for (let p = task.parent; p; p = p.parent) if (p === ancestor) return true;
	return false;
}

/**
 * Keep completed tasks on screen, including a parent that this completion finishes
 * (every sub-task done) and the parents above it.
 */
export function markCompletedWithAncestors(tasks: Task | Task[]): void {
	const list = Array.isArray(tasks) ? tasks : [tasks];
	const extra = new Set<Task>();
	const add = (t: Task) => {
		extra.add(t);
		for (const s of t.subtasks ?? []) if (!s.done && !s.cancelled) add(s);
	};
	for (const t of list) add(t);
	for (const t of extra) if (!t.done) markRecentlyDone(t);
	for (const t of list) {
		let done: Task = t;
		for (let p = t.parent; p && !p.done && !p.cancelled; p = p.parent) {
			const active = (p.subtasks ?? []).filter((s) => !s.cancelled);
			const finishes = active.length > 0 && active.every((s) => s.done || s === done || extra.has(s) || containsTask(done, s));
			if (!finishes || p.isBlocked) break;
			markRecentlyDone(p);
			extra.add(p);
			done = p;
		}
	}
}
export const clearRecentlyDone = () => recentDone.clear();
/** Finished (completed or cancelled) and no longer kept on screen from this session. */
const isDone = (x: Task) => x.done && !recentDone.has(rkey(x));
/** A settled task stays hidden until its own switch is on. Just-finished ones stay put. */
function includeSettled(x: Task, view: ViewState): boolean {
	if (!isDone(x)) return true;
	return x.cancelled ? view.showCancelled : view.showCompleted;
}

import { taskDate, taskDeadline } from "./taskdates";
export { taskDate };

const isTop = (task: Task) => !task.parent;

export function selectTasks(
	nav: NavTarget,
	all: Task[],
	todayS: string,
	settings: Settings,
	view: ViewState,
	calendar = false,
	/** the custom filters (notes in the filters folder): `TaskIndex.filters` */
	filters: readonly CustomFilter[] = [],
): Task[] {
	let list: Task[];
	if (calendar && (nav.type === "today" || nav.type === "upcoming")) {
		list = all.filter((x) => !!taskDate(x) && includeSettled(x, view));
		return applyViewFilters(list, view, settings.me);
	}
	switch (nav.type) {
		case "today":
			list = all.filter((x) => {
				if (isDone(x)) {
					if (x.cancelled) return view.showCancelled && x.cancelledDate === todayS;
					return view.showCompleted && x.doneDate === todayS;
				}
				const d = taskDate(x);
				return !!d && d <= todayS;
			});
			break;
		case "upcoming":
			list = all.filter((x) => {
				const d = taskDate(x);
				return !isDone(x) && !!d && d >= todayS;
			});
			// overdue shown as a leading group like Todoist
			list = list.concat(all.filter((x) => !isDone(x) && !!taskDate(x) && taskDate(x)! < todayS));
			break;
		case "completed":
			list = all.filter((x) => x.done && !x.cancelled);
			break;
		case "inbox":
			list = all.filter((x) => !x.project && includeSettled(x, view));
			break;
		case "project":
			list = all.filter((x) => x.project === nav.name && includeSettled(x, view));
			break;
		case "label":
			list = all.filter((x) => x.labels.includes(nav.name) && includeSettled(x, view));
			break;
		case "goal": {
			const key = goalKey(nav.name);
			list = all.filter((x) => !!x.goal && goalKey(x.goal) === key && includeSettled(x, view));
			break;
		}
		case "filter":
			list = all.filter((x) => {
				// `[-]` is a done status, but this filter exists to show those tasks
				if (nav.id === "cancelled") return x.cancelled;
				if (isDone(x)) return false;
				switch (nav.id) {
					case "p1":
					case "p2":
					case "p3":
					case "p4":
						return x.priority === Number(nav.id.slice(1));
					case "overdue":
						return !!taskDate(x) && taskDate(x)! < todayS;
					case "deadline":
						return !!taskDeadline(x);
					case "mine":
						return !!settings.me && assigneeKey(x) === settings.me;
					case "blocked":
						return x.isBlocked;
					case "inprogress":
						return x.inProgress;
					case "nodate":
						return !taskDate(x);
					case "started":
						return !!x.start && x.start < todayS;
					case "blocking":
						return blocksSoon(x, addDays(todayS, 6));
				}
			});
			break;
		case "custom": {
			const f = filters.find((x) => x.id === nav.id);
			const c = f ? compileFilter(f.query, todayS, { me: settings.me }) : null;
			list = c && c.ok ? all.filter((x) => (c.includesDone || !isDone(x)) && c.test(x)) : [];
			break;
		}
		default:
			list = [];
	}
	return applyViewFilters(list, view, settings.me);
}

/**
 * The global search: every task that matches, finished ones and those of archived projects included.
 * Open ones come first, and within each half the ones whose title matches.
 */
export function searchTasks(all: Task[], query: string, view: ViewState): Task[] {
	const words = searchWords(query);
	if (!words.length) return [];
	// a `#label` is never in the title, so it does not count against it
	const inTitle = words.filter((w) => !w.startsWith("#"));
	const rank = (x: Task) => (x.done ? 2 : 0) + (inTitle.every((w) => norm(x.title).includes(w)) ? 0 : 1);
	return sortTasks(
		all.filter((x) => taskMatchesQuery(x, query)),
		view,
	).sort((a, b) => rank(a) - rank(b));
}

/** The open tasks of `tasks` whose date has passed, oldest first. A nested one counts on its own date. */
export function overdueTasks(tasks: Iterable<Task>, todayS: string): Task[] {
	const late = [...tasks].filter((x) => !isDone(x) && !!taskDate(x) && taskDate(x)! < todayS);
	return late.sort((a, b) => taskDate(a)!.localeCompare(taskDate(b)!));
}

/** Is the task assigned to the member `key`? ("" = unassigned) */
const assigneeKey = (x: Task): string => (x.assignee ? memberKey(x.assignee) : "");

function applyViewFilters(list: Task[], view: ViewState, me = ""): Task[] {
	if (view.assignee) {
		list = list.filter((x) => {
			const k = assigneeKey(x);
			switch (view.assignee) {
				case "me":
					return !!me && k === me;
				case "me+none":
					return !k || (!!me && k === me);
				case "none":
					return !k;
				default:
					return k === view.assignee;
			}
		});
	}
	if (view.priority) list = list.filter((x) => x.priority === view.priority);
	if (view.label) list = list.filter((x) => x.labels.includes(view.label));
	if (view.hideBlocked) list = list.filter((x) => !x.isBlocked);
	if (view.onlyInProgress) list = list.filter((x) => x.inProgress && !x.done);
	return list;
}

export function sortTasks(list: Task[], view: ViewState): Task[] {
	const dir = view.descending ? 1 : -1;
	if (view.sortBy === "manual") {
		// the order of the lines in the notes: what drag & drop reordering writes
		return [...list].sort((a, b) => (a.path === b.path ? a.line - b.line : a.path.localeCompare(b.path)));
	}
	const dateKey = (x: Task) => taskDate(x) ?? "9999-99-99";
	// a task with no ➕ sorts after one that has a creation date
	const createdKey = (x: Task) => x.created ?? "9999-99-99";
	const cmp = (a: Task, b: Task): number => {
		let r = 0;
		if (view.sortBy === "priority") r = (a.priority - b.priority) * dir;
		else if (view.sortBy === "date") r = dateKey(a).localeCompare(dateKey(b)) * -dir;
		else if (view.sortBy === "created") {
			// newest first when descending; a task with no ➕ goes last either way
			if (!a.created !== !b.created) return a.created ? -1 : 1;
			r = createdKey(a).localeCompare(createdKey(b)) * -dir;
		} else r = compareTitles(a.title, b.title) * -dir;
		if (r) return r;
		// same primary key: earlier date, then earlier time, then when the task was created.
		// A date sort follows its direction for that last step, so newest-first reverses it too.
		r = dateKey(a).localeCompare(dateKey(b)) || (a.time ?? "99:99").localeCompare(b.time ?? "99:99");
		if (r) return r;
		const created = createdKey(a).localeCompare(createdKey(b));
		r = view.sortBy === "date" ? created * -dir : created;
		if (r) return r;
		if (view.sortBy !== "priority") {
			r = a.priority - b.priority;
			if (r) return r;
		}
		return a.path === b.path ? a.line - b.line : a.path.localeCompare(b.path);
	};
	return [...list].sort(cmp);
}

/** Finished tasks sink to the bottom: completed in one group, cancelled in another. */
function splitSettled(list: Task[]): { open: Task[]; done: Task[]; cancelled: Task[] } {
	const open: Task[] = [];
	const done: Task[] = [];
	const cancelled: Task[] = [];
	for (const x of list) {
		if (!isDone(x)) open.push(x);
		else if (x.cancelled) cancelled.push(x);
		else done.push(x);
	}
	return { open, done, cancelled };
}

export interface GroupContext {
	/** members, so grouping by assignee can name groups and offer empty ones (board columns) */
	members?: Member[];
	/** goals, so grouping by goal can use the note name */
	goals?: Goal[];
}

export function groupTasks(nav: NavTarget, tasks: Task[], todayS: string, view: ViewState, gctx: GroupContext = {}): Group[] {
	if (nav.type === "completed") return groupCompleted(tasks, todayS);
	const sorted = sortTasks(tasks, view);
	// in the cancelled filter those tasks are the list, not a trailing "Cancelled" group
	const { open, done, cancelled } =
		nav.type === "filter" && nav.id === "cancelled" ? { open: sorted, done: [] as Task[], cancelled: [] as Task[] } : splitSettled(sorted);
	let groupBy = view.groupBy;
	if (groupBy === "none" && (nav.type === "today" || nav.type === "upcoming")) groupBy = "date";

	const groups: Group[] = [];
	const get = (id: string, label: string, extra: Partial<Group> = {}) => {
		let g = groups.find((x) => x.id === id);
		if (!g) groups.push((g = { id, label, tasks: [], ...extra }));
		return g;
	};
	const labels = { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") };

	// only top-level (relative to the selection) tasks start groups; the view nests the rest
	const set = new Set(open);
	const roots = open.filter((x) => !x.parent || !set.has(x.parent));

	switch (groupBy) {
		case "date": {
			const dated = [...roots];
			dated.sort((a, b) => (taskDate(a) ?? "9999").localeCompare(taskDate(b) ?? "9999"));
			// keep the user's in-day sort: stable sort preserves it
			for (const x of dated) {
				const d = taskDate(x);
				if (!d) get("nodate", t("noDate")).tasks.push(x);
				else if (d < todayS) get("overdue", t("overdue"), { overdue: true }).tasks.push(x);
				else get(d, formatDateLabel(d, todayS, labels, locale()), { date: d }).tasks.push(x);
			}
			// overdue first, undated last
			groups.sort((a, b) => rank(a, todayS) - rank(b, todayS) || (a.date ?? "").localeCompare(b.date ?? ""));
			break;
		}
		case "project":
			for (const x of roots) get(x.project ?? "·inbox", x.project ?? t("nav.inbox")).tasks.push(x);
			groups.sort((a, b) => (a.id === "·inbox" ? -1 : b.id === "·inbox" ? 1 : a.label.localeCompare(b.label)));
			break;
		case "priority":
			for (let p = 1; p <= 4; p++) get(`p${p}`, t(`p${p}`));
			for (const x of roots) get(`p${x.priority}`, t(`p${x.priority}`)).tasks.push(x);
			groups.splice(0, groups.length, ...groups.filter((g) => g.tasks.length));
			break;
		case "assignee": {
			const nameOf = (a: string) => gctx.members?.find((m) => m.key === memberKey(a))?.name ?? a;
			for (const m of gctx.members ?? []) get(m.key, m.name);
			for (const x of roots) {
				if (!x.assignee) get("·none", t("assignee.none")).tasks.push(x);
				else get(memberKey(x.assignee), nameOf(x.assignee)).tasks.push(x);
			}
			get("·none", t("assignee.none"));
			groups.sort((a, b) => (a.id === "·none" ? 1 : b.id === "·none" ? -1 : a.label.localeCompare(b.label)));
			break;
		}
		case "label":
			for (const x of roots) {
				if (!x.labels.length) get("·none", t("layout.none")).tasks.push(x);
				for (const l of x.labels) get(l, `#${l}`).tasks.push(x);
			}
			groups.sort((a, b) => (a.id === "·none" ? 1 : b.id === "·none" ? -1 : a.label.localeCompare(b.label)));
			break;
		case "goal": {
			const noteOf = (raw: string) => gctx.goals?.find((g) => g.key === goalKey(raw))?.note ?? raw;
			for (const x of roots) {
				if (!x.goal) get("·none", t("goal.none")).tasks.push(x);
				else get(noteOf(x.goal), noteOf(x.goal)).tasks.push(x);
			}
			groups.sort((a, b) => (a.id === "·none" ? 1 : b.id === "·none" ? -1 : a.label.localeCompare(b.label)));
			break;
		}
		default:
			get("all", "").tasks.push(...roots);
	}
	if (done.length) groups.push({ id: "done", label: t("completed"), tasks: done.filter((x) => !x.parent || !done.includes(x.parent)) });
	if (cancelled.length) groups.push({ id: "cancelled", label: t("cancelled"), tasks: cancelled.filter((x) => !x.parent || !cancelled.includes(x.parent)) });
	return groups;
}

function rank(g: Group, todayS: string): number {
	if (g.overdue) return 0;
	if (g.id === "nodate") return 2;
	return g.date && g.date >= todayS ? 1 : 1;
}

export function countOpen(all: Task[], pred: (t: Task) => boolean): number {
	let n = 0;
	for (const x of all) if (!x.done && pred(x)) n++;
	return n;
}

/**
 * Case- and diacritic-insensitive match on title, labels, description, project and goal.
 * Every word has to be found, each in any of them; `#name` also finds a label that starts with `name`.
 * An empty query matches every task.
 */
export function taskMatchesQuery(task: Task, query: string): boolean {
	const words = searchWords(query);
	if (!words.length) return true;
	const labels = task.labels.map(norm);
	const fields = [norm(task.title), ...labels, ...task.description.map(norm), norm(task.project ?? ""), norm(task.goal ?? "")];
	return words.every((w) => fields.some((f) => f.includes(w)) || (w.startsWith("#") && labels.some((l) => l.startsWith(w.slice(1)))));
}

export function nestedSubtasks(task: Task, visible: Set<Task>, view: ViewState, query = ""): Task[] {
	return task.subtasks.filter((s) => {
		if (query.trim() && !taskMatchesQuery(s, query)) return false;
		return visible.has(s) || (view.showCompleted && s.done && !s.cancelled) || (view.showCancelled && s.cancelled);
	});
}

/**
 * Sub-tasks drawn under a parent in the list. One that does not match the view
 * is still listed, dimmed, so unfolding the parent is not an empty gap.
 * A child already drawn on its own (it matches, and its parent does not) is skipped.
 * A text query still hides children that do not match it.
 */
export function listedSubtasks(task: Task, visible: Set<Task>, view: ViewState, query = ""): { task: Task; dimmed: boolean }[] {
	const out: { task: Task; dimmed: boolean }[] = [];
	for (const s of task.subtasks) {
		if (query.trim() && !taskMatchesQuery(s, query)) continue;
		if (visible.has(s) && s.parent && !visible.has(s.parent)) continue;
		if (visible.has(s)) {
			out.push({ task: s, dimmed: false });
			continue;
		}
		if (s.cancelled) {
			if (view.showCancelled) out.push({ task: s, dimmed: true });
			continue;
		}
		if (s.done) {
			if (view.showCompleted) out.push({ task: s, dimmed: true });
			continue;
		}
		out.push({ task: s, dimmed: true });
	}
	return out;
}

export { isTop };

/** Project view: tasks split by the note's headings, in file order (empty sections included). */
export function sectionGroups(nav: NavTarget, tasks: Task[], sections: Section[], todayS: string, view: ViewState): Group[] {
	const base = groupTasks(nav, tasks, todayS, { ...view, groupBy: "none" });
	const open = base.find((g) => g.id === "all")?.tasks ?? [];
	const done = base.find((g) => g.id === "done");
	const cancelled = base.find((g) => g.id === "cancelled");
	const known = new Set(sections.map((s) => s.line));
	const groups: Group[] = [
		{ id: "sec:none", label: "", tasks: open.filter((x) => x.sectionLine === undefined || !known.has(x.sectionLine)) },
	];
	for (const s of sections) {
		groups.push({ id: `sec:${s.line}`, label: s.name, section: s, tasks: open.filter((x) => x.sectionLine === s.line) });
	}
	if (done) groups.push(done);
	if (cancelled) groups.push(cancelled);
	return groups;
}

const COMPLETED_LIMIT = 300;

/** Completed tasks, newest first, grouped by completion day. */
function groupCompleted(tasks: Task[], todayS: string): Group[] {
	const set = new Set(tasks);
	const list = tasks
		.filter((x) => !x.parent || !set.has(x.parent))
		.sort(
			(a, b) =>
				(b.doneDate ?? "").localeCompare(a.doneDate ?? "") ||
				(a.path === b.path ? b.line - a.line : a.path.localeCompare(b.path)),
		)
		.slice(0, COMPLETED_LIMIT);
	const labels = { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") };
	const groups: Group[] = [];
	for (const x of list) {
		const d = x.doneDate;
		const id = d ?? "nodate";
		let g = groups.find((y) => y.id === id);
		if (!g) groups.push((g = { id, label: d ? formatDateLabel(d, todayS, labels, locale()) : t("noDate"), date: d, tasks: [] }));
		g.tasks.push(x);
	}
	return groups;
}
