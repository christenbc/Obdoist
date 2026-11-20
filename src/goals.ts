/**
 * Goals are notes, not projects. A task points at one with `🎯 [[Note]]`.
 * The note counts when its frontmatter says `tipo: objetivo`, or it carries the `objetivo` tag.
 * `progreso` stays a judgment the user writes; this module never derives it from tasks.
 */
import { linkName, parseLine, patchLine } from "./codec";
import { addDays, startOfWeek } from "./dates";
import type { Task } from "./model";
import { norm } from "./query";
import { taskDate } from "./taskdates";

export const GOAL_STATUSES = ["activo", "pausado", "completado", "abandonado"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export interface Goal {
	/** normalized note name: what a task's `🎯 [[…]]` is matched on */
	key: string;
	/** note name, as written inside `[[ ]]` */
	note: string;
	path: string;
	status: GoalStatus;
	/** 0–100, copied from `progreso`. Not a count of tasks. */
	progress: number;
	/** `area-de-vida`; empty when the note leaves it blank */
	area: string;
	/** `por-que` */
	why: string;
	horizon?: string;
	start?: string;
	end?: string;
	parent?: string;
	/** raw `cover`: a wikilink, a vault path, or an https URL */
	cover?: string;
}

/** What the goal dialog writes. Empty strings clear the optional fields. */
export interface GoalFields {
	name: string;
	status: GoalStatus;
	progress: number;
	area: string;
	why: string;
	horizon: string;
	start: string;
	end: string;
	/** note name, or a wikilink; stored as `[[…]]` */
	parent: string;
	cover: string;
}

export const goalKey = (name: string): string => norm(linkName(name));

const unquote = (v: string): string => {
	const s = v.trim();
	if (s.startsWith('"')) {
		try {
			return JSON.parse(s) as string;
		} catch {
			return s.replace(/^"|"$/g, "");
		}
	}
	if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
	return s;
};

type FmValue = string | string[];

/** Flat frontmatter: one `key: value` per line, plus a following `- item` list. No nested maps. */
function readFrontmatter(content: string): Record<string, FmValue> | null {
	const lines = content.split(/\r?\n/);
	if (lines[0]?.trim() !== "---") return null;
	const map: Record<string, FmValue> = {};
	let listKey: string | null = null;
	for (let i = 1; i < lines.length; i++) {
		const line = lines[i];
		if (line.trim() === "---" || line.trim() === "...") break;
		const item = /^\s*-\s+(.*)$/.exec(line);
		if (listKey && item) {
			const cur = map[listKey];
			const list = Array.isArray(cur) ? cur : [];
			list.push(unquote(item[1]));
			map[listKey] = list;
			continue;
		}
		const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
		listKey = null;
		if (!kv) continue;
		const raw = kv[2].trim();
		if (!raw) {
			listKey = kv[1];
			map[kv[1]] = [];
			continue;
		}
		if (raw.startsWith("[")) {
			map[kv[1]] = raw
				.replace(/^\[/, "")
				.replace(/\]$/, "")
				.split(",")
				.map((s) => unquote(s.trim()))
				.filter(Boolean);
			continue;
		}
		map[kv[1]] = unquote(raw);
	}
	return map;
}

const asText = (v: FmValue | undefined): string => (typeof v === "string" ? v.trim() : "");

function tagList(v: FmValue | undefined): string[] {
	if (!v) return [];
	const parts = Array.isArray(v) ? v : v.split(/[,\s]+/);
	return parts.map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function linkish(v: string): string {
	const link = /\[\[([^\]|#]+)/.exec(v);
	return linkName(link ? link[1] : v);
}

/** A goal note, or null when the file is some other note in the same folder. */
export function parseGoalNote(path: string, note: string, content: string): Goal | null {
	const fm = readFrontmatter(content);
	if (!fm) return null;
	const tipo = asText(fm.tipo).toLowerCase();
	if (tipo !== "objetivo" && !tagList(fm.tags).includes("objetivo")) return null;
	const rawStatus = asText(fm.estado).toLowerCase();
	const status: GoalStatus = (GOAL_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as GoalStatus) : "activo";
	const n = Number(asText(fm.progreso));
	const progress = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
	const parent = asText(fm.padre);
	const horizon = asText(fm.horizonte);
	const start = asText(fm.inicio);
	const end = asText(fm.fin);
	const cover = asText(fm.cover);
	return {
		key: goalKey(note),
		note,
		path,
		status,
		progress,
		area: asText(fm["area-de-vida"]),
		why: asText(fm["por-que"]),
		...(horizon ? { horizon } : {}),
		...(start ? { start } : {}),
		...(end ? { end } : {}),
		...(parent ? { parent: linkish(parent) } : {}),
		...(cover ? { cover } : {}),
	};
}

const ymd = (v: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");

/** `[[Note]]` as stored in `padre`. A bare name gets the brackets. */
export function parentLink(raw: string): string {
	const v = raw.trim();
	if (!v) return "";
	return v.startsWith("[[") ? v : `[[${v}]]`;
}

/** Write the dialog's fields onto frontmatter. Other keys stay. `objetivo` is added to `tags` when missing. */
export function applyGoalFrontmatter(fm: Record<string, unknown>, fields: GoalFields): void {
	fm.tipo = "objetivo";
	fm.estado = fields.status;
	fm.progreso = Math.max(0, Math.min(100, Math.round(fields.progress)));
	fm["area-de-vida"] = fields.area.trim();
	fm["por-que"] = fields.why.trim();
	const horizon = fields.horizon.trim();
	if (horizon) fm.horizonte = horizon;
	else delete fm.horizonte;
	const start = ymd(fields.start);
	if (start) fm.inicio = start;
	else delete fm.inicio;
	const end = ymd(fields.end);
	if (end) fm.fin = end;
	else delete fm.fin;
	const parent = parentLink(fields.parent);
	if (parent) fm.padre = parent;
	else delete fm.padre;
	const cover = fields.cover.trim();
	if (cover) fm.cover = cover;
	else delete fm.cover;
	const tags = fm.tags;
	const list = Array.isArray(tags) ? tags.map((x) => String(x)) : typeof tags === "string" && tags.trim() ? [tags] : [];
	if (!list.some((tag) => tag.replace(/^#/, "").trim().toLowerCase() === "objetivo")) fm.tags = [...list, "objetivo"];
}

const yaml = (v: string): string => JSON.stringify(v);

/** A new goal note: the frontmatter the page reads, plus an empty body to keep writing in. */
export function renderNewGoal(fields: GoalFields): string {
	const name = fields.name.trim();
	const fm: string[] = [
		"---",
		"tipo: objetivo",
		`estado: ${fields.status}`,
		`progreso: ${Math.max(0, Math.min(100, Math.round(fields.progress)))}`,
		`area-de-vida: ${yaml(fields.area.trim())}`,
		`por-que: ${yaml(fields.why.trim())}`,
	];
	if (fields.horizon.trim()) fm.push(`horizonte: ${yaml(fields.horizon.trim())}`);
	const start = ymd(fields.start);
	const end = ymd(fields.end);
	if (start) fm.push(`inicio: ${start}`);
	if (end) fm.push(`fin: ${end}`);
	const parent = parentLink(fields.parent);
	if (parent) fm.push(`padre: ${yaml(parent)}`);
	if (fields.cover.trim()) fm.push(`cover: ${yaml(fields.cover.trim())}`);
	fm.push("tags:", "  - objetivo", "---", "", `# ${name}`, "", "## Por qué", "", fields.why.trim(), "", "## Resultados clave / Hitos", "", "- [ ] ", "");
	return fm.join("\n");
}

/** Point task lines that cite `from` at `to`. Other lines stay. */
export function renameGoalInText(content: string, from: string, to: string): string {
	const key = goalKey(from);
	if (!key || from === to) return content;
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	let changed = false;
	for (let i = 0; i < lines.length; i++) {
		const parsed = parseLine(lines[i]);
		if (!parsed?.goal || goalKey(parsed.goal) !== key) continue;
		lines[i] = patchLine(lines[i], { goal: to });
		changed = true;
	}
	return changed ? lines.join(eol) : content;
}

/** The note's own `# title`, when it is the old name, follows a rename. */
export function renameGoalHeading(content: string, from: string, to: string): string {
	if (!from || from === to) return content;
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	const at = lines.findIndex((line) => line === `# ${from}`);
	if (at < 0) return content;
	lines[at] = `# ${to}`;
	return lines.join(eol);
}

/**
 * Exact note name, or a prefix once spaces are ignored (`obj-03` → "OBJ-03 - …").
 * A word of the name matches too (`salud` → "… salud sostenible"), after exact and prefix.
 */
export function matchGoalName(notes: string[], name: string): string | undefined {
	const q = name.trim().toLowerCase();
	if (!q) return undefined;
	const compact = q.replace(/\s+/g, "");
	const exact = notes.find((n) => n.toLowerCase() === q);
	if (exact) return exact;
	const prefix = notes.find((n) => n.toLowerCase().replace(/\s+/g, "").startsWith(compact));
	if (prefix) return prefix;
	return notes.find((n) => n.toLowerCase().split(/[\s-]+/).some((w) => w.startsWith(q)));
}

export const alignsTo = (task: Task, goal: Goal): boolean => !!task.goal && goalKey(task.goal) === goal.key;

export interface WeekGoal {
	goal: Goal;
	/** open tasks dated this week that are not habits */
	tasks: Task[];
	/** open recurring tasks dated this week */
	habits: Task[];
}

export interface WeekAlignment {
	start: string;
	end: string;
	goals: WeekGoal[];
	/** open tasks dated this week with no goal at all */
	unaligned: Task[];
}

/** Active goals, and the open work dated inside the current week that points at each one. */
export function weekAlignment(goals: Goal[], tasks: Task[], todayS: string, weekStart: number): WeekAlignment {
	const start = startOfWeek(todayS, weekStart);
	const end = addDays(start, 6);
	const dated = tasks.filter((t) => {
		if (t.done || t.cancelled) return false;
		const d = taskDate(t);
		return !!d && d >= start && d <= end;
	});
	const active = goals.filter((g) => g.status === "activo");
	return {
		start,
		end,
		goals: active.map((goal) => {
			const mine = dated.filter((t) => alignsTo(t, goal));
			return { goal, tasks: mine.filter((t) => !t.recurrence), habits: mine.filter((t) => !!t.recurrence) };
		}),
		unaligned: dated.filter((t) => !t.goal),
	};
}
