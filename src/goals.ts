/**
 * Goals are notes, not projects. A task points at one with `🧭 [[Note]]`.
 * The note counts when its frontmatter says `type: goal`, or it carries the `goal` tag.
 *
 * Progress is the share of key results done (the checkboxes under "Key results"; a box that is
 * still open can carry `(3/5)` to count as three fifths). Tasks never move it.
 */
import { linkName, parseLine, patchLine } from "./codec";
import { addDays, addMonths, diffDays, startOfWeek } from "./dates";
import { matchesAssignee, memberKey } from "./members";
import type { GanttZoom, Task } from "./model";
import { sortByOrder } from "./order";
import { norm } from "./query";
import { taskDate } from "./taskdates";

export const GOAL_STATUSES = ["active", "paused", "completed", "abandoned"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export interface Goal {
	/** normalized note name: what a task's `🧭 [[…]]` is matched on */
	key: string;
	/** note name, as written inside `[[ ]]` */
	note: string;
	path: string;
	status: GoalStatus;
	/** 0–100: the share of key results done (0 with none). Not a count of tasks. */
	progress: number;
	/** key results done (an open one with `(a/b)` counts as that fraction) and how many there are */
	krDone?: number;
	krTotal?: number;
	/** the key results themselves, in note order, so the page can list and edit them */
	keyResults?: KeyResult[];
	/** one of the few goals to put first (`focus: true`) */
	focus?: boolean;
	/** newest date in the note's "Review log" (`2026-11` reads as the 1st) */
	lastReview?: string;
	/** `area`; empty when the note leaves it blank */
	area: string;
	/** `why` */
	why: string;
	/** `assignee`: the note name of the member who carries the goal */
	assignee?: string;
	horizon?: string;
	start?: string;
	end?: string;
	/** raw `cover`: a wikilink, a vault path, or an https URL */
	cover?: string;
	/** which part of the cover shows (`cover-position`); absent means the centre */
	coverPos?: CoverPosition;
}

/** Where the cover is anchored, in percent of the room it has to move: 0 is one edge, 100 the other. */
export interface CoverPosition {
	x: number;
	y: number;
}

export const COVER_CENTER: CoverPosition = { x: 50, y: 50 };

const clampPct = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));

/** `30% 70%` (or `30 70`) → a position; anything else is none. */
export function parseCoverPosition(raw: string): CoverPosition | undefined {
	const m = /^\s*(-?\d+(?:\.\d+)?)\s*%?\s+(-?\d+(?:\.\d+)?)\s*%?\s*$/.exec(raw);
	if (!m) return undefined;
	return { x: clampPct(Number(m[1])), y: clampPct(Number(m[2])) };
}

/** The CSS `object-position` and the frontmatter text for a position. */
export const formatCoverPosition = (p: CoverPosition): string => `${clampPct(p.x)}% ${clampPct(p.y)}%`;

export const isCenter = (p: CoverPosition | undefined): boolean => !p || (clampPct(p.x) === 50 && clampPct(p.y) === 50);

/** What the goal dialog writes. Empty strings clear the optional fields. */
export interface GoalFields {
	name: string;
	status: GoalStatus;
	focus: boolean;
	area: string;
	why: string;
	/** member note name; stored as `[[…]]` */
	assignee: string;
	horizon: string;
	start: string;
	end: string;
	/** note name, or a wikilink; stored as `[[…]]` */
	cover: string;
	/** which part of the cover shows; the centre when left out */
	coverPos?: CoverPosition;
}

export const goalKey = (name: string): string => norm(linkName(name));

/** At most this many goals count as the focus; the rest of the flagged ones fall back to their area. */
export const FOCUS_MAX = 3;

/** A note of `type: area` in the goals folder: one line of direction that outlives any single goal. */
export interface Area {
	/** normalized area name: what a goal's `area` is matched on */
	key: string;
	name: string;
	path: string;
	direction: string;
}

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

/** The member a property names: `"[[Ana]]"`, the same without quotes, a bare name, or the first of a list. */
function personName(v: FmValue | undefined): string {
	const raw = (Array.isArray(v) ? v[0] : v) ?? "";
	return linkName(raw.trim().replace(/^\[+|\]+$/g, "").split(/[|#]/)[0]);
}

function tagList(v: FmValue | undefined): string[] {
	if (!v) return [];
	const parts = Array.isArray(v) ? v : v.split(/[,\s]+/);
	return parts.map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/** The text after the frontmatter. */
function bodyOf(content: string): string {
	const lines = content.split(/\r?\n/);
	if (lines[0]?.trim() !== "---") return content;
	const end = lines.findIndex((l, i) => i > 0 && (l.trim() === "---" || l.trim() === "..."));
	return end < 0 ? "" : lines.slice(end + 1).join("\n");
}

const PARTIAL = /\((\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)\)/g;

/** One checkbox under the note's "Key results" heading. */
export interface KeyResult {
	/** 0-based line in the note, frontmatter included */
	line: number;
	text: string;
	/** `[ ]` open, `[x]` done, `[-]` dropped (not counted) */
	state: "open" | "done" | "dropped";
}

/** First line after the frontmatter (0 when the note has none). */
function bodyStart(lines: string[]): number {
	if (lines[0]?.trim() !== "---") return 0;
	const end = lines.findIndex((l, i) => i > 0 && (l.trim() === "---" || l.trim() === "..."));
	return end < 0 ? lines.length : end + 1;
}

const HEADING = /^#{1,6}\s+(.*)$/;
const BOX = /^(\s*[-*+]\s+\[)(.)(\]\s+)(.*)$/;
const isKeyResultsHeading = (line: string): boolean => {
	const head = HEADING.exec(line);
	return !!head && /^key results/i.test(head[1].trim());
};

/** The checkboxes under a "Key results" heading, in order. */
export function listKeyResults(content: string): KeyResult[] {
	const lines = content.split(/\r?\n/);
	const out: KeyResult[] = [];
	let inside = false;
	for (let i = bodyStart(lines); i < lines.length; i++) {
		if (HEADING.test(lines[i])) {
			inside = isKeyResultsHeading(lines[i]);
			continue;
		}
		if (!inside) continue;
		const box = BOX.exec(lines[i]);
		if (!box) continue;
		out.push({ line: i, text: box[4].trim(), state: box[2] === " " ? "open" : box[2] === "-" ? "dropped" : "done" });
	}
	return out;
}

/** How much of the list is done: a dropped one is left out, and an open one ending in `(3/5)` counts as 3/5. */
export function summarizeKeyResults(list: KeyResult[]): { done: number; total: number } {
	let done = 0;
	let total = 0;
	for (const kr of list) {
		if (kr.state === "dropped") continue;
		total++;
		if (kr.state === "done") {
			done++;
			continue;
		}
		const parts = [...kr.text.matchAll(PARTIAL)].pop();
		if (!parts) continue;
		const a = Number(parts[1].replace(",", "."));
		const b = Number(parts[2].replace(",", "."));
		if (b > 0) done += Math.min(1, a / b);
	}
	return { done: Math.round(done * 100) / 100, total };
}

/** Same as `summarizeKeyResults(listKeyResults(content))`. */
export function keyResults(content: string): { done: number; total: number } {
	return summarizeKeyResults(listKeyResults(content));
}

const eolOf = (content: string): string => (content.includes("\r\n") ? "\r\n" : "\n");

/** The line is still the key result the page showed; false when the note changed underneath it. */
function lineIs(lines: string[], kr: KeyResult): boolean {
	const box = BOX.exec(lines[kr.line] ?? "");
	return !!box && box[4].trim() === kr.text;
}

/** `[ ]` ↔ `[x]`; a dropped one comes back open. Unchanged when the line is no longer that key result. */
export function toggleKeyResultText(content: string, kr: KeyResult): string {
	const lines = content.split(/\r?\n/);
	if (!lineIs(lines, kr)) return content;
	const box = BOX.exec(lines[kr.line])!;
	lines[kr.line] = `${box[1]}${box[2] === " " ? "x" : " "}${box[3]}${box[4]}`;
	return lines.join(eolOf(content));
}

/** New wording, same box. Unchanged when the line is no longer that key result or the text is empty. */
export function editKeyResultText(content: string, kr: KeyResult, text: string): string {
	const next = text.replace(/\s+/g, " ").trim();
	const lines = content.split(/\r?\n/);
	if (!next || !lineIs(lines, kr)) return content;
	const box = BOX.exec(lines[kr.line])!;
	lines[kr.line] = `${box[1]}${box[2]}${box[3]}${next}`;
	return lines.join(eolOf(content));
}

/**
 * Put a key result at position `to` (0-based, among the key results) and shift the others.
 * The lines trade places among the slots the key results already occupy, so any text between
 * them stays where it was. Unchanged when `to` is where it already is, out of range, or the note
 * moved on and the line is no longer that key result.
 */
export function moveKeyResultText(content: string, kr: KeyResult, to: number): string {
	const list = listKeyResults(content);
	const from = list.findIndex((k) => k.line === kr.line && k.text === kr.text);
	if (from < 0 || !Number.isInteger(to) || to < 0 || to >= list.length || to === from) return content;
	const lines = content.split(/\r?\n/);
	const moved = list.map((k) => lines[k.line]);
	const [one] = moved.splice(from, 1);
	moved.splice(to, 0, one);
	list.forEach((k, i) => (lines[k.line] = moved[i]));
	return lines.join(eolOf(content));
}

/** Drop the line. Unchanged when it is no longer that key result. */
export function removeKeyResultText(content: string, kr: KeyResult): string {
	const lines = content.split(/\r?\n/);
	if (!lineIs(lines, kr)) return content;
	lines.splice(kr.line, 1);
	return lines.join(eolOf(content));
}

/**
 * Add an open key result after the last one. With none yet it goes under the "Key results" heading,
 * and a note without that heading gets one, ahead of the "Review log" when there is one.
 */
export function addKeyResultText(content: string, text: string): string {
	const next = text.replace(/\s+/g, " ").trim();
	if (!next) return content;
	const eol = eolOf(content);
	const lines = content.split(/\r?\n/);
	const item = `- [ ] ${next}`;
	const from = bodyStart(lines);
	const head = lines.findIndex((l, i) => i >= from && isKeyResultsHeading(l));
	if (head >= 0) {
		const existing = listKeyResults(content);
		if (existing.length) lines.splice(existing[existing.length - 1].line + 1, 0, item);
		else lines.splice(head + 1, 0, "", item);
		return lines.join(eol);
	}
	const log = lines.findIndex((l, i) => i >= from && /^#{1,6}\s+review log/i.test(l));
	const block = ["## Key results / Milestones", "", item, ""];
	if (log >= 0) lines.splice(log, 0, ...block);
	else {
		while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
		lines.push("", ...block);
	}
	return lines.join(eol);
}

/** The newest `**2026-11-18:**` or `**2026-11:**` entry under a "Review log" heading. */
export function latestReview(body: string): string | undefined {
	let inside = false;
	let best = "";
	for (const line of body.split(/\r?\n/)) {
		const head = /^#{1,6}\s+(.*)$/.exec(line);
		if (head) {
			inside = /^review log/i.test(head[1].trim());
			continue;
		}
		if (!inside) continue;
		const m = /\*\*(\d{4}-\d{2})(?:-(\d{2}))?:?\*\*/.exec(line);
		if (!m) continue;
		const day = `${m[1]}-${m[2] ?? "01"}`;
		if (day > best) best = day;
	}
	return best || undefined;
}

/** A note with `type: area` and its `direction`. Its name is the area unless `area:` says otherwise. */
export function parseAreaNote(path: string, note: string, content: string): Area | null {
	const fm = readFrontmatter(content);
	if (!fm || asText(fm.type).toLowerCase() !== "area") return null;
	const name = asText(fm.area) || note;
	return { key: norm(name), name, path, direction: asText(fm.direction) };
}

/** A goal note, or null when the file is some other note in the same folder. */
export function parseGoalNote(path: string, note: string, content: string): Goal | null {
	const fm = readFrontmatter(content);
	if (!fm) return null;
	const type = asText(fm.type).toLowerCase();
	if (type !== "goal" && !tagList(fm.tags).includes("goal")) return null;
	const rawStatus = asText(fm.status).toLowerCase();
	const status: GoalStatus = (GOAL_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as GoalStatus) : "active";
	const body = bodyOf(content);
	const list = listKeyResults(content);
	const krs = summarizeKeyResults(list);
	const progress = krs.total ? Math.round((krs.done / krs.total) * 100) : 0;
	const lastReview = latestReview(body);
	const assignee = personName(fm.assignee);
	const horizon = asText(fm.horizon);
	const start = asText(fm.start);
	const end = asText(fm.end);
	const cover = asText(fm.cover);
	const coverPos = cover ? parseCoverPosition(asText(fm["cover-position"])) : undefined;
	return {
		key: goalKey(note),
		note,
		path,
		status,
		progress,
		...(krs.total ? { krDone: krs.done, krTotal: krs.total } : {}),
		...(list.length ? { keyResults: list } : {}),
		...(asText(fm.focus).toLowerCase() === "true" ? { focus: true } : {}),
		...(lastReview ? { lastReview } : {}),
		area: asText(fm.area),
		why: asText(fm.why),
		...(assignee ? { assignee } : {}),
		...(horizon ? { horizon } : {}),
		...(start ? { start } : {}),
		...(end ? { end } : {}),
		...(cover ? { cover } : {}),
		...(coverPos && !isCenter(coverPos) ? { coverPos } : {}),
	};
}

const ymd = (v: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "");


/** Write the dialog's fields onto frontmatter. Other keys stay. `goal` is added to `tags` when missing. */
export function applyGoalFrontmatter(fm: Record<string, unknown>, fields: GoalFields): void {
	fm.type = "goal";
	fm.status = fields.status;
	if (fields.focus) fm.focus = true;
	else delete fm.focus;
	fm.area = fields.area.trim();
	fm.why = fields.why.trim();
	const assignee = linkName(fields.assignee);
	if (assignee) fm.assignee = `[[${assignee}]]`;
	else delete fm.assignee;
	const horizon = fields.horizon.trim();
	if (horizon) fm.horizon = horizon;
	else delete fm.horizon;
	const start = ymd(fields.start);
	if (start) fm.start = start;
	else delete fm.start;
	const end = ymd(fields.end);
	if (end) fm.end = end;
	else delete fm.end;
	const cover = fields.cover.trim();
	if (cover) fm.cover = cover;
	else delete fm.cover;
	if (cover && !isCenter(fields.coverPos)) fm["cover-position"] = formatCoverPosition(fields.coverPos!);
	else delete fm["cover-position"];
	const tags = fm.tags;
	const list = Array.isArray(tags) ? tags.map((x) => String(x)) : typeof tags === "string" && tags.trim() ? [tags] : [];
	if (!list.some((tag) => tag.replace(/^#/, "").trim().toLowerCase() === "goal")) fm.tags = [...list, "goal"];
}

const yaml = (v: string): string => JSON.stringify(v);

/** A new goal note: the frontmatter the page reads, plus an empty body to keep writing in. */
export function renderNewGoal(fields: GoalFields): string {
	const name = fields.name.trim();
	const fm: string[] = [
		"---",
		"type: goal",
		`status: ${fields.status}`,
		`area: ${yaml(fields.area.trim())}`,
		`why: ${yaml(fields.why.trim())}`,
	];
	if (fields.focus) fm.push("focus: true");
	const assignee = linkName(fields.assignee);
	if (assignee) fm.push(`assignee: ${yaml(`[[${assignee}]]`)}`);
	if (fields.horizon.trim()) fm.push(`horizon: ${yaml(fields.horizon.trim())}`);
	const start = ymd(fields.start);
	const end = ymd(fields.end);
	if (start) fm.push(`start: ${start}`);
	if (end) fm.push(`end: ${end}`);
	if (fields.cover.trim()) fm.push(`cover: ${yaml(fields.cover.trim())}`);
	if (fields.cover.trim() && !isCenter(fields.coverPos)) fm.push(`cover-position: ${yaml(formatCoverPosition(fields.coverPos!))}`);
	fm.push("tags:", "  - goal", "---", "", `# ${name}`, "", "## Why", "", fields.why.trim(), "", "## Key results / Milestones", "", "- [ ] ", "");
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

/** Tasks of the goal that are done out of all of them. Habits (recurring tasks) and cancelled tasks are not counted. */
export function goalTaskProgress(goal: Goal, tasks: Task[]): { done: number; total: number } {
	const mine = tasks.filter((x) => alignsTo(x, goal) && !x.cancelled && !x.recurrence);
	return { done: mine.filter((x) => x.done).length, total: mine.length };
}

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
	const active = goals.filter((g) => g.status === "active");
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

export type DurationUnit = "year" | "month" | "day";

export interface DurationPart {
	unit: DurationUnit;
	n: number;
}

/**
 * The calendar time from one date to another as years, months and days, keeping the two largest units that
 * are not zero: `3 months, 12 days`, `1 year, 2 months`, `10 days`. Under a month it is only days.
 * The dates may come in either order.
 */
export function durationParts(a: string, b: string): DurationPart[] {
	const [from, to] = a <= b ? [a, b] : [b, a];
	let months = 0;
	while (months < 1200 && addMonths(from, months + 1) <= to) months++;
	const days = diffDays(to, addMonths(from, months));
	const parts: DurationPart[] = [
		{ unit: "year", n: Math.floor(months / 12) },
		{ unit: "month", n: months % 12 },
		{ unit: "day", n: days },
	];
	const shown = parts.filter((p) => p.n > 0).slice(0, 2);
	return shown.length ? shown : [{ unit: "day", n: 0 }];
}

export interface GoalTime {
	/** share of the time from `start` to `end` that has gone by (0 before the start, 100 after the end) */
	pct: number;
	/** days to `end`: 0 on the last day, negative once it has passed */
	daysLeft: number;
	/** days to `start`, when the goal has not begun */
	startsIn: number;
	state: "upcoming" | "running" | "over";
}

/**
 * Where an active goal is in time. It needs both dates, since the time that has passed is measured
 * between them; one date alone gives nothing to measure. Goals that are not active have none.
 */
export function goalTime(goal: Pick<Goal, "status" | "start" | "end">, todayS: string): GoalTime | undefined {
	if (goal.status !== "active" || !goal.start || !goal.end) return undefined;
	const [start, end] = goal.start <= goal.end ? [goal.start, goal.end] : [goal.end, goal.start];
	const span = Math.max(1, diffDays(end, start));
	const elapsed = diffDays(todayS, start);
	const pct = Math.max(0, Math.min(100, Math.round((elapsed / span) * 100)));
	const state = elapsed < 0 ? "upcoming" : todayS > end ? "over" : "running";
	return { pct, daysLeft: diffDays(end, todayS), startsIn: Math.max(0, -elapsed), state };
}

export type Pace = "green" | "amber" | "red";

/** At most this far behind the calendar (in percentage points) still counts as keeping up. */
const PACE_GREEN = -10;
/** Up to this far behind is slipping. Further behind, or past the end and short of done, is off pace. */
const PACE_AMBER = -25;

/**
 * How a 0–100 measure sits against the time already elapsed.
 * Nothing to judge before the start, or when there is no span to measure.
 */
export function paceTone(measure: number, time: GoalTime | undefined): Pace | undefined {
	if (!time || time.state === "upcoming") return undefined;
	if (time.state === "over" && measure < 100) return "red";
	const delta = measure - time.pct;
	if (delta >= PACE_GREEN) return "green";
	if (delta >= PACE_AMBER) return "amber";
	return "red";
}

/** Days a goal can go without a dated task, a finished one or a log entry before it counts as quiet. */
const QUIET_DAYS = 21;
const QUIET_REVIEW_DAYS = 45;
/** Within this many days of `end`, the date is worth showing. */
const ENDING_DAYS = 30;
/** Close to its end with less than this much done is a goal to decide on. */
const BEHIND_BELOW = 60;

export interface GoalSignals {
	/** days to `end` (negative once it has passed), when the goal ends within a month or already has */
	endsIn?: number;
	/** ending soon (or over) with little done: adjust the date, pause it or let it go */
	behind: boolean;
	/** nothing dated, nothing finished and no log entry lately */
	quiet: boolean;
}

/** What an active goal needs a decision on. Paused, completed and abandoned goals have no signals. */
export function goalSignals(goal: Goal, tasks: Task[], todayS: string): GoalSignals {
	const none: GoalSignals = { behind: false, quiet: false };
	if (goal.status !== "active") return none;
	const left = goal.end ? diffDays(goal.end, todayS) : undefined;
	const endsIn = left !== undefined && left <= ENDING_DAYS ? left : undefined;
	const known = (goal.krTotal ?? 0) > 0;
	const behind = endsIn !== undefined && (endsIn < 0 ? goal.progress < 100 : known && goal.progress < BEHIND_BELOW);
	const started = !goal.start || goal.start <= todayS;
	const mine = tasks.filter((x) => !x.cancelled && alignsTo(x, goal));
	const recent = (x: Task): boolean => {
		if (x.done) return !!x.doneDate && diffDays(todayS, x.doneDate) <= QUIET_DAYS;
		const d = taskDate(x);
		return !!d && Math.abs(diffDays(d, todayS)) <= QUIET_DAYS;
	};
	const moving = mine.some(recent) || (!!goal.lastReview && diffDays(todayS, goal.lastReview) <= QUIET_REVIEW_DAYS);
	return { ...(endsIn !== undefined ? { endsIn } : {}), behind, quiet: started && !moving };
}

export type GoalGroupBy = "area" | "status" | "horizon" | "assignee" | "none";
export type GoalSortBy = "name" | "end" | "start" | "progress" | "manual";

/** How the Goals page lays its cards out. Saved with the other settings. */
export interface GoalsLayout {
	/** cards in a grid, or goals as bars on a timeline */
	mode: "cards" | "gantt";
	/** scale of the timeline */
	zoom: GanttZoom;
	groupBy: GoalGroupBy;
	sortBy: GoalSortBy;
	descending: boolean;
	/** cards per row; 0 fits as many as the width allows */
	columns: number;
	/** show only this area ("" shows all) */
	area: string;
	/** show only this member's goals: a member key, "me", "me+none", "none" or "" (everyone), as in the task views */
	assignee: string;
	/** list the paused goals (they are hidden otherwise) */
	showPaused: boolean;
	/** list the completed goals (they are hidden otherwise) */
	showCompleted: boolean;
	/** list the abandoned goals (they are hidden otherwise) */
	showAbandoned: boolean;
}

export const DEFAULT_GOALS_LAYOUT: GoalsLayout = { mode: "cards", zoom: "month", groupBy: "none", sortBy: "name", descending: false, columns: 0, area: "", assignee: "", showPaused: false, showCompleted: false, showAbandoned: false };

/** Goals of the area and the member the layout picks, or all of them when it picks none. `me` is the user's own member key. */
export function filterGoals(goals: Goal[], layout: GoalsLayout, me = ""): Goal[] {
	const key = norm(layout.area);
	return goals.filter((g) => (!key || norm(g.area) === key) && matchesAssignee(g.assignee, layout.assignee, me));
}

/**
 * The goals the page lists: paused, completed and abandoned ones only when the layout asks for them.
 * Grouped by status every goal is listed, since a group per status is the point of it.
 */
export function visibleGoals(goals: Goal[], layout: GoalsLayout): Goal[] {
	if (layout.groupBy === "status") return goals;
	return goals.filter(
		(g) => (g.status !== "paused" || layout.showPaused) && (g.status !== "completed" || layout.showCompleted) && (g.status !== "abandoned" || layout.showAbandoned),
	);
}

/**
 * Order by the chosen field, the note name breaking ties. A goal without that date goes last either way.
 * `manual` follows the saved `order` (goal keys): those named in it first, in that order, then the rest by name.
 */
export function sortGoals(goals: Goal[], layout: GoalsLayout, order: string[] = []): Goal[] {
	if (layout.sortBy === "manual") return sortByOrder(goals, order, (g) => g.key, (g) => g.note);
	const dir = layout.descending ? -1 : 1;
	const byName = (a: Goal, b: Goal): number => a.note.localeCompare(b.note) * dir;
	const date = (field: "start" | "end") => (a: Goal, b: Goal): number => {
		const x = a[field];
		const y = b[field];
		if (!x && !y) return a.note.localeCompare(b.note);
		if (!x) return 1;
		if (!y) return -1;
		return x.localeCompare(y) * dir || a.note.localeCompare(b.note);
	};
	const cmp =
		layout.sortBy === "end"
			? date("end")
			: layout.sortBy === "start"
				? date("start")
				: layout.sortBy === "progress"
					? (a: Goal, b: Goal) => (a.progress - b.progress) * dir || a.note.localeCompare(b.note)
					: byName;
	return [...goals].sort(cmp);
}

const STATUS_ORDER: GoalStatus[] = ["active", "paused", "completed", "abandoned"];
/** The horizons the dialog offers, longest first. A note can carry any other text and it still reads. */
export const HORIZONS = ["year", "half", "quarter", "month"] as const;
const HORIZON_ORDER: string[] = [...HORIZONS];
const HORIZON_MONTHS: Record<(typeof HORIZONS)[number], number> = { year: 12, half: 6, quarter: 3, month: 1 };

/** The last day of a horizon that begins on `start`: `quarter` from 2026-09-01 ends on 2026-11-30. */
export function endFromHorizon(start: string, horizon: string): string | undefined {
	const months = (HORIZON_MONTHS as Record<string, number | undefined>)[horizon.trim().toLowerCase()];
	if (!months || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return undefined;
	return addDays(addMonths(start, months), -1);
}

export interface HorizonDates {
	start: string;
	end: string;
	/** the horizon filled this date in, so it may change it or take it back */
	startAuto: boolean;
	endAuto: boolean;
}

/**
 * The dates a goal has once `horizon` is picked. It sets the end from the start (today when there is none), but only
 * fills an empty end or one it filled itself, so a date written by hand stays. A horizon with no length, like none at
 * all, takes back the dates an earlier one filled in.
 */
export function datesForHorizon(d: HorizonDates, horizon: string, todayS: string): HorizonDates {
	const start = d.start || todayS;
	const end = endFromHorizon(start, horizon);
	if (!end) return { start: d.startAuto ? "" : d.start, end: d.endAuto ? "" : d.end, startAuto: false, endAuto: false };
	if (d.end && !d.endAuto) return d;
	return { start, end, startAuto: d.startAuto || !d.start, endAuto: true };
}

export interface GoalGroup {
	/** the area, status, horizon or assignee (a member key) the goals share; "" is none of them */
	key: string;
	goals: Goal[];
}

/** Sections for a list of goals. Their order inside each section is kept as given. */
export function groupGoals(goals: Goal[], by: GoalGroupBy): GoalGroup[] {
	if (by === "none") return goals.length ? [{ key: "", goals }] : [];
	const field = (g: Goal): string => (by === "area" ? g.area : by === "status" ? g.status : by === "assignee" ? (g.assignee ? memberKey(g.assignee) : "") : (g.horizon ?? ""));
	const map = new Map<string, Goal[]>();
	for (const g of goals) {
		const list = map.get(field(g)) ?? [];
		list.push(g);
		map.set(field(g), list);
	}
	const rank = (key: string): number => {
		if (by === "status") return STATUS_ORDER.indexOf(key as GoalStatus);
		if (by === "horizon") {
			const i = HORIZON_ORDER.indexOf(key.toLowerCase());
			return i < 0 ? HORIZON_ORDER.length : i;
		}
		return 0;
	};
	return [...map.entries()]
		.sort((a, b) => (a[0] === "" ? 1 : b[0] === "" ? -1 : rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0])))
		.map(([key, list]) => ({ key, goals: list }));
}

/** Every area in use, by goals or by area notes, one spelling each (the first met), alphabetical. */
export function areaNames(goals: Pick<Goal, "area">[], areas: Pick<Area, "name">[]): string[] {
	const seen = new Map<string, string>();
	for (const name of [...areas.map((a) => a.name), ...goals.map((g) => g.area)]) {
		const clean = name.trim();
		const key = norm(clean);
		if (clean && !seen.has(key)) seen.set(key, clean);
	}
	return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/** Areas matching what is typed: those that start with it first, then those that contain it. Nothing typed lists them all. */
export function matchAreas(names: string[], query: string, limit = 20): string[] {
	const q = norm(query);
	if (!q) return names.slice(0, limit);
	const starts: string[] = [];
	const contains: string[] = [];
	for (const name of names) {
		const n = norm(name);
		if (n.startsWith(q)) starts.push(name);
		else if (n.includes(q)) contains.push(name);
	}
	return [...starts, ...contains].slice(0, limit);
}
