import { addDays, addMonths, startOfWeek } from "./dates";
import { parseRecurrence, ruleToText, splitUntil } from "./recurrence";

/**
 * The log of a habit (a recurring task): one note per habit, one line per day. The note name is the
 * habit id (`hb-3f9a2c.md`), the same one the task carries as its block id `^hb-3f9a2c`.
 *
 *   ---
 *   obdoist: habit
 *   title: "Meditar"
 *   project: "Casa"
 *   goal: "OBJ-03 - Rutina de salud sostenible"
 *   schedule:
 *     - "2026-11-10 every day"
 *   ---
 *   - 2026-11-14 ✅
 *   - 2026-11-13 ⏭
 *
 * `✅` is done and `⏭` is skipped on purpose; a scheduled day with no line is a miss, worked out
 * from the schedule. Lines are appended at the end; when reading, the last line of a day wins.
 * Everything here works on plain text and keeps whatever else the user wrote in the note.
 */
export type HabitState = "done" | "skip";

export interface ScheduleSeg {
	/** first day this schedule applies */
	from: string;
	/** recurrence text, as written after 🔁 */
	rule: string;
	/** 🎯: times per week or month (flexible habit); absent for a fixed schedule */
	target?: number;
}

export interface HabitLog {
	id: string;
	title: string;
	project?: string;
	/** goal note name, copied from the task's `🧭 [[Note]]` */
	goal?: string;
	schedule: ScheduleSeg[];
	/** day (YYYY-MM-DD) → state */
	entries: Map<string, HabitState>;
	/** note path, when it came from the vault */
	path?: string;
}

export const HABIT_ID_RE = /^hb-[a-z0-9]{6}$/;
const ENTRY_RE = /^\s*[-*+]\s+(\d{4}-\d{2}-\d{2})\s*(✅|⏭)️?/u;
const SYMBOL: Record<HabitState, string> = { done: "✅", skip: "⏭" };

/** A fresh `hb-xxxxxx` id that is not in `taken`. */
export function newHabitId(taken: Set<string>, random: () => number = Math.random): string {
	for (;;) {
		let s = "";
		for (let i = 0; i < 6; i++) s += "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(random() * 36)];
		const id = `hb-${s}`;
		if (!taken.has(id)) return id;
	}
}

export const habitPath = (folder: string, id: string): string => `${folder ? folder.replace(/\/$/, "") + "/" : ""}${id}.md`;

// ---------------------------------------------------------------- schedule

/**
 * `🎯 N` only means something on a plain `every week` / `every month`: "N times per period".
 * On any other rule the target is ignored.
 */
export function effectiveTarget(rule: string | undefined, target: number | undefined): number | undefined {
	if (!rule || !target || target < 1) return undefined;
	const r = parseRecurrence(rule);
	if (!r || r.whenDone || r.interval !== 1 || r.weekdays || r.monthDay || r.nth) return undefined;
	return r.unit === "week" || r.unit === "month" ? target : undefined;
}

/** A flexible goal is "N times per week" or "N times per month". */
export type FlexUnit = "week" | "month";

/**
 * Most times a flexible habit can ask for. The log keeps one mark per day, so a week holds 7
 * and a month holds 31 (shorter months simply cannot be finished when the goal is that high).
 */
export function flexMax(unit: FlexUnit): number {
	return unit === "week" ? 7 : 31;
}

/** `n` brought into 1…`flexMax` (a blank or junk value becomes 1). */
export function clampFlexCount(unit: FlexUnit, n: number): number {
	const v = Math.floor(Number(n));
	if (!Number.isFinite(v)) return 1;
	return Math.max(1, Math.min(flexMax(unit), v));
}

/** `every week x4` or `6 times a month` → the goal; anything else is not one. */
export function parseFlexible(text: string): { unit: FlexUnit; count: number } | null {
	const { rule, target } = splitRule(text);
	const count = effectiveTarget(rule, target);
	if (!count) return null;
	return { unit: /\bmonth\b/.test(rule) ? "month" : "week", count };
}

/** Dialog text for a flexible goal, with the count clamped to what a period can hold. */
export function flexibleRule(unit: FlexUnit, count: number): string {
	return `every ${unit} x${clampFlexCount(unit, count)}`;
}

/** Canonical text of a task's schedule: `every day`, `every week on Monday, Friday`, `every week x3`. */
export function scheduleText(rule: string | undefined, target?: number): string {
	const r = rule ? parseRecurrence(rule) : null;
	const text = r ? ruleToText(r) : (rule ?? "").trim();
	const n = effectiveTarget(rule, target);
	return n ? `${text} x${n}` : text;
}

/**
 * In the dialogs a flexible habit is one text, `every week x3`; on the line it is `🔁 every week` + `🎯 3`.
 * Also accepts "3 times a week" / "3 times per month".
 */
export function splitRule(text: string): { rule: string; target?: number } {
	const peeled = splitUntil(text.trim());
	if (!peeled) return { rule: text.trim() };
	const withUntil = (rule: string, target?: number): { rule: string; target?: number } => {
		const base = peeled.until ? `${rule} until ${peeled.until}` : rule;
		return target !== undefined ? { rule: base, target } : { rule: base };
	};
	const t = peeled.text;
	const times = /^(\d{1,2})\s*(?:x|times?)\s*(?:a|per|\/|each|every)?\s*(week|month)$/i.exec(t);
	if (times) return withUntil(`every ${times[2].toLowerCase()}`, Number(times[1]));
	const m = /^(.*\S)\s+x(\d{1,2})$/i.exec(t);
	return m ? withUntil(m[1], Number(m[2])) : withUntil(t);
}

export const joinRule = (rule: string | undefined, target?: number): string => {
	const r = (rule ?? "").trim();
	const n = effectiveTarget(r, target);
	return n ? `${r} x${n}` : r;
};

/** Is this a repeat text the plugin understands (a rule, or a rule with a valid target)? */
export function isRepeatText(text: string): boolean {
	const { rule, target } = splitRule(text);
	if (!parseRecurrence(rule)) return false;
	return target === undefined || effectiveTarget(rule, target) !== undefined;
}

/** The schedule segment for a task's rule and target, starting on `from`. */
export function scheduleSeg(from: string, rule: string, target?: number): ScheduleSeg {
	const r = parseRecurrence(rule);
	const seg: ScheduleSeg = { from, rule: r ? ruleToText(r) : rule.trim() };
	const n = effectiveTarget(rule, target);
	if (n) seg.target = n;
	return seg;
}

/** The week (from `weekStart`) or calendar month that contains `date`: first day, last day, and the first day of the next one. */
export function periodOf(unit: "week" | "month", date: string, weekStart: number): { start: string; end: string; next: string } {
	if (unit === "week") {
		const start = startOfWeek(date, weekStart);
		return { start, end: addDays(start, 6), next: addDays(start, 7) };
	}
	const start = `${date.slice(0, 8)}01`;
	const next = addMonths(start, 1);
	return { start, end: addDays(next, -1), next };
}

export function parseSchedule(text: string): ScheduleSeg | null {
	const m = /^(\d{4}-\d{2}-\d{2})\s+(.+?)(?:\s+x(\d{1,2}))?\s*$/.exec(text.trim());
	if (!m) return null;
	const seg: ScheduleSeg = { from: m[1], rule: m[2].trim() };
	if (m[3]) seg.target = Number(m[3]);
	return seg;
}

/** The schedule in force on `date` (the first one for days before any of them). */
export function scheduleAt(log: Pick<HabitLog, "schedule">, date: string): ScheduleSeg | undefined {
	let best: ScheduleSeg | undefined;
	for (const s of log.schedule) if (s.from <= date && (!best || s.from >= best.from)) best = s;
	return best ?? log.schedule[0];
}

// ----------------------------------------------------------------- parsing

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
const quote = (v: string): string => JSON.stringify(v);

/** Index of the closing `---` of the frontmatter, or -1 when the note has none. */
function fmEnd(lines: string[]): number {
	if (lines[0]?.trim() !== "---") return -1;
	for (let i = 1; i < lines.length; i++) if (lines[i].trim() === "---") return i;
	return -1;
}

/** Habit id of a log note: its file name without `.md`. */
export const habitIdOf = (path: string): string => (path.split("/").pop() ?? "").replace(/\.md$/i, "");

/** Read a log note. The id is its file name, so `path` is needed (a legacy `habit:` key is the fallback without one). */
export function parseHabitLog(content: string, path?: string): HabitLog | null {
	const log = readLog(content, path);
	return log && HABIT_ID_RE.test(log.id) ? log : null;
}

/** Frontmatter and entries of a log note, whatever its id. */
function readLog(content: string, path?: string): HabitLog | null {
	const lines = content.split(/\r?\n/);
	const end = fmEnd(lines);
	if (end < 0) return null;
	let id = path ? habitIdOf(path) : "";
	let legacyId = "";
	let title = "";
	let project: string | undefined;
	let goal: string | undefined;
	const schedule: ScheduleSeg[] = [];
	let inSchedule = false;
	for (let i = 1; i < end; i++) {
		const line = lines[i];
		const item = /^\s*-\s+(.*)$/.exec(line);
		if (inSchedule && item) {
			const seg = parseSchedule(unquote(item[1]));
			if (seg) schedule.push(seg);
			continue;
		}
		const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
		inSchedule = false;
		if (!kv) continue;
		if (kv[1] === "habit") legacyId = unquote(kv[2]);
		else if (kv[1] === "title") title = unquote(kv[2]);
		else if (kv[1] === "project") project = unquote(kv[2]) || undefined;
		else if (kv[1] === "goal") {
			const raw = unquote(kv[2]);
			const link = /\[\[([^\]|#]+)/.exec(raw);
			const name = (link ? link[1] : raw).split("/").pop()?.replace(/\.md$/i, "").trim();
			goal = name || undefined;
		} else if (kv[1] === "schedule") inSchedule = true;
	}
	if (!HABIT_ID_RE.test(id)) id = legacyId;
	schedule.sort((a, b) => a.from.localeCompare(b.from));
	const entries = new Map<string, HabitState>();
	for (let i = end + 1; i < lines.length; i++) {
		const m = ENTRY_RE.exec(lines[i]);
		if (m) entries.set(m[1], m[2] === "✅" ? "done" : "skip");
	}
	return { id, title, project, goal, schedule, entries, path };
}

// ----------------------------------------------------------------- writing

/** A new log note: frontmatter plus the given entries (oldest first). */
export function renderHabitLog(log: Omit<HabitLog, "path">): string {
	const fm = ["---", "obdoist: habit", `title: ${quote(log.title)}`];
	if (log.project) fm.push(`project: ${quote(log.project)}`);
	if (log.goal) fm.push(`goal: ${quote(log.goal)}`);
	if (log.schedule.length) {
		fm.push("schedule:");
		for (const s of log.schedule) fm.push(`  - ${quote(`${s.from} ${s.rule}${s.target ? ` x${s.target}` : ""}`)}`);
	}
	fm.push("---");
	const days = [...log.entries.keys()].sort();
	return [...fm, ...days.map((d) => `- ${d} ${SYMBOL[log.entries.get(d)!]}`)].join("\n") + "\n";
}

/** Set (or, with `state` null, remove) the entry of `date`. A day that already has a line is edited in place. */
export function setEntry(content: string, date: string, state: HabitState | null): string {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	const end = fmEnd(lines);
	const hits: number[] = [];
	for (let i = end + 1; i < lines.length; i++) if (ENTRY_RE.exec(lines[i])?.[1] === date) hits.push(i);
	if (state === null) {
		for (const i of hits.reverse()) lines.splice(i, 1);
		return lines.join(eol);
	}
	const text = `- ${date} ${SYMBOL[state]}`;
	if (hits.length) {
		lines[hits[hits.length - 1]] = text;
		for (const i of hits.slice(0, -1).reverse()) lines.splice(i, 1);
		return lines.join(eol);
	}
	while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
	lines.push(text, "");
	return lines.join(eol);
}

/**
 * Bring the frontmatter up to date: the current `title` and `project`, and a new `schedule` entry
 * when the task's schedule differs from the latest one. `goal` is written only when the caller
 * passes it (`undefined` removes it); a caller that omits it leaves the key as it is.
 * Other keys and the entries are untouched.
 */
export function updateMeta(content: string, meta: { title: string; project?: string; goal?: string; schedule?: ScheduleSeg }): string {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	const end = fmEnd(lines);
	if (end < 0) return content;
	const fm = lines.slice(1, end);
	const set = (key: string, value: string | undefined) => {
		const at = fm.findIndex((l) => new RegExp(`^${key}:`).test(l));
		if (value === undefined) {
			if (at >= 0) fm.splice(at, 1);
		} else if (at >= 0) fm[at] = `${key}: ${quote(value)}`;
		else fm.push(`${key}: ${quote(value)}`);
	};
	set("title", meta.title);
	set("project", meta.project);
	if ("goal" in meta) set("goal", meta.goal);
	if (meta.schedule) {
		const log = readLog(content);
		const last = log?.schedule[log.schedule.length - 1];
		const same = last && last.rule === meta.schedule.rule && last.target === meta.schedule.target;
		if (!same) {
			const item = `  - ${quote(`${meta.schedule.from} ${meta.schedule.rule}${meta.schedule.target ? ` x${meta.schedule.target}` : ""}`)}`;
			const at = fm.findIndex((l) => /^schedule:/.test(l));
			if (at < 0) fm.push("schedule:", item);
			else {
				let tail = at;
				while (tail + 1 < fm.length && /^\s*-\s/.test(fm[tail + 1])) tail++;
				fm.splice(tail + 1, 0, item);
			}
		}
	}
	return [lines[0], ...fm, ...lines.slice(end)].join(eol);
}
