/**
 * Markdown emoji task codec (Obsidian Tasks / Abyss Tasks compatible).
 *
 * Reading builds fields from a line. Writing NEVER rebuilds a line from the
 * model: it patches the raw string so unknown tokens (⏱️ time tracking, ➕, …)
 * survive untouched.
 */
import { colorAttrs, isStoredColor, normalizeColor, type StoredColor } from "./colors";
import type { ChildKind, ChildLine, Priority, ReminderOffset, Section, Task } from "./model";
import { mergeReminderValue, parseReminderValue } from "./reminders";

const VS = "\\uFE0F?";
const MARKERS = "📅|⏳|🛫|✅|❌|➕|⏰|⏱|👤|🧭|🎯|🔔|🔁|🆔|⛔|🏁|🔺|⏫|🔼|🔽|⏬";
const MARKER_RE = new RegExp(`(?:${MARKERS})`, "u");
/** Markers the Tasks plugin knows (everything but the Obdoist/Abyss extensions ⏰ time, ⏱ duration, 👤 assignee, 🧭 goal, 🎯 target and 🔔 reminders). */
const STANDARD_MARKER_RE = new RegExp(
	`(?:${MARKERS.replace("|⏰", "").replace("|⏱", "").replace("|👤", "").replace("|🧭", "").replace("|🎯", "").replace("|🔔", "")})`,
	"u",
);
const PRIORITY_RE = new RegExp(`\\s*(?:🔺|⏫|🔼|🔽|⏬)${VS}`, "gu");
const BLOCK_ID_RE = /\s\^[A-Za-z0-9-]+$/;
/** The block id Obdoist gives a recurring task so its habit log can find it again. */
const HABIT_ID_RE = /^\s\^(hb-[a-z0-9]{6})$/;
const TASK_LINE_RE = /^(\s*)([-*+])\s+\[(.)\](?:\s+(.*))?$/;
const BULLET_RE = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/;
const TS_RE = /^(\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?):\s?(.*)$/;

/** A wikilink or inline code: an emoji in there is part of a name, not a field. */
const LITERAL_RE = /\[\[[^\]]*\]\]|`[^`]*`/g;
/** 🧭 and 🎯 are also everyday emoji: they are fields only with their value (`🧭 [[Note]]`, `🎯 3`). */
const PLAIN_EMOJI_RE = /🧭(?!\uFE0F?\s*\[\[)|🎯(?!\uFE0F?\s*\d{1,2}(?=\s*(?:$|#|\p{Extended_Pictographic})))/gu;
const MARKER_LIST = MARKERS.split("|");
/** One private-use stand-in per marker, so no field regex sees an emoji that is only text. */
const mask = (emoji: string) => String.fromCharCode(0xe000 + MARKER_LIST.indexOf(emoji));

/** Hide the marker emoji that are text, while a line is read or patched. `unhideEmoji` puts them back. */
export function hideEmoji(text: string): string {
	return text.replace(PLAIN_EMOJI_RE, mask).replace(LITERAL_RE, (span) => span.replace(new RegExp(MARKERS, "gu"), mask));
}

export function unhideEmoji(text: string): string {
	return text.replace(/[\ue000-\ue0ff]/g, (c) => MARKER_LIST[c.charCodeAt(0) - 0xe000] ?? c);
}

const tok = (emoji: string, value: string) => new RegExp(`${emoji}${VS}\\s*${value}`, "u");
const DATE = "(\\d{4}-\\d{2}-\\d{2})";
const RE = {
	due: tok("📅", DATE),
	scheduled: tok("⏳", DATE),
	start: tok("🛫", DATE),
	done: tok("✅", DATE),
	cancelled: tok("❌", DATE),
	created: tok("➕", DATE),
	time: tok("⏰", "(\\d{1,2}:\\d{2})"),
	duration: tok("⏱", "(\\d+h\\d+m|\\d+h|\\d+m)"),
	id: tok("🆔", "([A-Za-z0-9_-]+)"),
	target: tok("🎯", "(\\d{1,2})"),
	/** `🧭 [[Note]]`: the goal this task is aligned to. `🎯` is only the flexible-habit target (`🎯 3`). */
	goal: new RegExp(`🧭${VS}\\s*\\[\\[([^\\]|#]+)(?:#[^\\]|]*)?(?:\\|[^\\]]*)?\\]\\]`, "u"),
	assignee: new RegExp(`👤${VS}\\s*(?:\\[\\[([^\\]|#]+)(?:#[^\\]|]*)?(?:\\|[^\\]]*)?\\]\\]|([^\\s]+))`, "u"),
	reminders: new RegExp(`🔔${VS}\\s*((?:(?!${MARKERS}).)+?)(?=\\s*(?:${MARKERS}|$))`, "u"),
	blockedBy: tok("⛔", "([A-Za-z0-9_,-]+)"),
	recurrence: new RegExp(`🔁${VS}\\s*((?:(?!${MARKERS}).)+)`, "u"),
};

export type DateField = "due" | "scheduled" | "start" | "doneDate";
const DATE_EMOJI: Record<DateField, string> = { due: "📅", scheduled: "⏳", start: "🛫", doneDate: "✅" };
const DATE_RE: Record<DateField, RegExp> = { due: RE.due, scheduled: RE.scheduled, start: RE.start, doneDate: RE.done };

export const PRIORITY_MARK: Record<number, string> = { 1: "🔺", 2: "⏫", 3: "🔼" };

function splitBlockId(line: string): [string, string] {
	const m = BLOCK_ID_RE.exec(line);
	return m ? [line.slice(0, m.index), m[0]] : [line, ""];
}

export function indentWidth(s: string): number {
	let w = 0;
	for (const c of s) w += c === "\t" ? 4 : 1;
	return w;
}

/** `[[folder/Ana López.md#x]]` -> `Ana López` */
export function linkName(target: string): string {
	const base = target.trim().split("/").pop() ?? target;
	return base.replace(/\.md$/i, "").trim();
}

function parseAssignee(body: string): string | undefined {
	const m = RE.assignee.exec(body);
	if (!m) return undefined;
	const name = unhideEmoji(m[1] !== undefined ? linkName(m[1]) : m[2]);
	return name || undefined;
}

export interface ParsedLine {
	indent: string;
	status: string;
	titleRaw: string;
	title: string;
	due?: string;
	scheduled?: string;
	start?: string;
	doneDate?: string;
	cancelledDate?: string;
	created?: string;
	time?: string;
	duration?: number;
	reminders: ReminderOffset[];
	priority: Priority;
	recurrence?: string;
	/** 🎯 N: times per period for a flexible habit (`🔁 every week` + `🎯 3`) */
	target?: number;
	/** `🧭 [[Note]]`: note name of the goal this task is aligned to */
	goal?: string;
	/** `^hb-xxxxxx` block id: the habit this recurring task is logged under */
	habitId?: string;
	id?: string;
	blockedBy: string[];
	assignee?: string;
	labels: string[];
}

export function parseDuration(s: string | undefined): number | undefined {
	if (!s) return undefined;
	const m = /^(?:(\d+)h)?(?:(\d+)m)?$/.exec(s);
	if (!m || (!m[1] && !m[2])) return undefined;
	return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
}

export function formatDuration(min: number): string {
	const h = Math.floor(min / 60);
	const m = min % 60;
	return `${h ? `${h}h` : ""}${m ? `${m}m` : ""}` || "0m";
}

const LABEL_RE = /(?:^|\s)#([^\s#.,;:!?'"()[\]{}]+)/gu;

export function extractLabels(text: string): string[] {
	const clean = text.replace(/\[\[[^\]]*\]\]/g, " ").replace(/`[^`]*`/g, " ");
	const out: string[] = [];
	const re = new RegExp(LABEL_RE.source, "gu");
	let m: RegExpExecArray | null;
	while ((m = re.exec(clean))) if (!out.includes(m[1])) out.push(m[1]);
	return out;
}

/** A name that can be stored as a `#label` and named exactly in a filter. */
export function isLabelName(name: string): boolean {
	return /^[^\s#.,;:!?'"()[\]{}&|!*]+$/u.test(name);
}

/**
 * Replace `#from` with `#to` where it is a real label. A line that already has `#to`
 * drops `#from` instead, and a repeated `#from` is written once. Tags inside a
 * wikilink or inline code stay as they are.
 */
export function renameLabelInText(text: string, from: string, to: string): string {
	if (!from || from === to || !isLabelName(to)) return text;
	const masked = text.replace(/\[\[[^\]]*\]\]|`[^`]*`/g, (m) => " ".repeat(m.length));
	const hits: { start: number; end: number }[] = [];
	const re = new RegExp(LABEL_RE.source, "gu");
	let m: RegExpExecArray | null;
	while ((m = re.exec(masked))) {
		if (m[1] === from) hits.push({ start: m.index, end: m.index + m[0].length });
	}
	if (!hits.length) return text;
	const keep = extractLabels(text).includes(to) ? -1 : 0;
	let out = text;
	for (let i = hits.length - 1; i >= 0; i--) {
		const hit = hits[i];
		if (i === keep) out = out.slice(0, hit.end - from.length) + to + out.slice(hit.end);
		else out = dropLabelToken(out, hit.start, hit.end);
	}
	return out;
}

/** Remove one `#label` match, including the space that separates it from the text before it. */
function dropLabelToken(text: string, start: number, end: number): string {
	if (start > 0 && /\s/.test(text[start])) return text.slice(0, start) + text.slice(end);
	const after = text[end] === " " ? end + 1 : end;
	return text.slice(0, start) + text.slice(after);
}

function stripLabels(text: string): string {
	return text
		.replace(/(^|\s)#[^\s#.,;:!?'"()[\]{}]+/gu, (all: string, pre: string, off: number, str: string) => {
			// keep tags that live inside a wikilink
			const before = str.slice(0, off);
			const open = before.lastIndexOf("[[");
			if (open !== -1 && before.indexOf("]]", open) === -1) return all;
			return pre;
		})
		.replace(/\s+/g, " ")
		.trim();
}

/** `🎯 3` → 3 (1–99); anything else is no target. */
function parseTarget(s: string | undefined): number | undefined {
	const n = s ? Number(s) : NaN;
	return n >= 1 && n <= 99 ? n : undefined;
}

/** `🧭 [[Note]]` → the note name. A numeric `🎯 3` is the habit target, not a goal. */
function parseGoal(body: string): string | undefined {
	const m = RE.goal.exec(body);
	if (!m?.[1]) return undefined;
	const name = unhideEmoji(linkName(m[1]));
	return name || undefined;
}

export function parseLine(line: string): ParsedLine | null {
	const m = TASK_LINE_RE.exec(line);
	if (!m) return null;
	const [, indent, , status] = m;
	const [rawBody, blockId] = splitBlockId(m[4] ?? "");
	const body = hideEmoji(rawBody);
	const idx = body.search(MARKER_RE);
	const titleRaw = unhideEmoji((idx === -1 ? body : body.slice(0, idx)).trim());
	const g = (re: RegExp) => {
		const value = re.exec(body)?.[1];
		return value === undefined ? undefined : unhideEmoji(value);
	};
	const prio = /🔺/u.test(body) ? 1 : /⏫/u.test(body) ? 2 : /🔼/u.test(body) ? 3 : 4;
	const blocked = g(RE.blockedBy);
	return {
		indent,
		status,
		titleRaw,
		title: stripLabels(titleRaw),
		due: g(RE.due),
		scheduled: g(RE.scheduled),
		start: g(RE.start),
		doneDate: g(RE.done),
		cancelledDate: g(RE.cancelled),
		created: g(RE.created),
		time: g(RE.time),
		duration: parseDuration(g(RE.duration)),
		reminders: parseReminderValue(g(RE.reminders)).known,
		priority: prio,
		recurrence: g(RE.recurrence)?.trim(),
		target: parseTarget(g(RE.target)),
		goal: parseGoal(body),
		habitId: HABIT_ID_RE.exec(blockId)?.[1],
		id: g(RE.id),
		blockedBy: blocked ? blocked.split(",").filter(Boolean) : [],
		assignee: parseAssignee(body),
		labels: extractLabels(body).map(unhideEmoji),
	};
}

export function isDoneStatus(s: string): boolean {
	return s === "x" || s === "X" || s === "-";
}

// ---------------------------------------------------------------- patching

export interface LinePatch {
	title?: string;
	status?: string;
	due?: string | null;
	scheduled?: string | null;
	start?: string | null;
	doneDate?: string | null;
	/** ❌ date; null removes it */
	cancelledDate?: string | null;
	time?: string | null;
	/** minutes; null removes */
	duration?: number | null;
	/** known offsets; null or [] clears them and keeps unrecognized pieces of the token */
	reminders?: ReminderOffset[] | null;
	priority?: Priority;
	recurrence?: string | null;
	/** times per period (🎯); null removes */
	target?: number | null;
	/** goal note name (`🧭 [[Note]]`); null removes it and leaves a numeric `🎯 N` alone */
	goal?: string | null;
	/** habit id for the trailing `^hb-…` block id; null removes it. A line that already has some other block id keeps it. */
	habitId?: string | null;
	id?: string | null;
	blockedBy?: string[] | null;
	/** member note name; null removes */
	assignee?: string | null;
	created?: string | null;
	/** replace every #tag of the line (wherever it sits) by these */
	labels?: string[];
}

function removeToken(body: string, re: RegExp): string {
	const src = re.source;
	return body.replace(new RegExp(`\\s*${src}`, "u"), "");
}

function setToken(body: string, emoji: string, re: RegExp, value: string | null, place: "end" | "afterTitle" | ((b: string, text: string) => string) = "end"): string {
	if (value === null) return removeToken(body, re);
	const text = `${emoji} ${value}`;
	if (re.test(body)) return body.replace(re, () => text);
	if (typeof place === "function") return place(body, text);
	if (place === "afterTitle") return insertAfterTitle(body, text);
	return `${body} ${text}`.replace(/^\s+/, "");
}

/**
 * Put a token right after the title. Used for the non-Tasks tokens (⏰ time,
 * ⏱️ duration): the Tasks plugin reads fields from the END of the line and
 * stops at text it does not know, so these must not trail the standard fields.
 */
function insertAfterTitle(body: string, text: string): string {
	const idx = body.search(MARKER_RE);
	if (idx === -1) return `${body} ${text}`.replace(/^\s+/, "");
	const head = body.slice(0, idx).trimEnd();
	return `${head ? head + " " : ""}${text} ${body.slice(idx)}`;
}

/** After the last of ⏰ ⏱️ 🧭[[goal]] 🎯N 👤, so 🔔 stays with the other Obdoist tokens and ahead of Tasks fields. */
function afterObdoist(body: string, text: string): string {
	let end = -1;
	for (const re of [RE.time, RE.duration, RE.goal, RE.target, RE.assignee]) {
		const m = new RegExp(re.source, "u").exec(body);
		if (m && m.index + m[0].length > end) end = m.index + m[0].length;
	}
	if (end < 0) return insertAfterTitle(body, text);
	return `${body.slice(0, end)} ${text}${body.slice(end)}`;
}

/** A new `🎯 N` goes after `🧭 [[goal]]` when the line already has one, else right after the title. */
function afterGoalOrTitle(body: string, text: string): string {
	const m = new RegExp(RE.goal.source, "u").exec(body);
	if (!m) return insertAfterTitle(body, text);
	const end = m.index + m[0].length;
	return `${body.slice(0, end)} ${text}${body.slice(end)}`;
}

/**
 * `🧭 [[goal]]` sits with the other Obdoist tokens, and before a numeric `🎯 N`
 * so the two can share a line: `🧭 [[Note]] 🎯 3`.
 */
function placeGoal(body: string, text: string): string {
	const target = new RegExp(RE.target.source, "u").exec(body);
	if (target) {
		const head = body.slice(0, target.index).trimEnd();
		return `${head ? head + " " : ""}${text} ${body.slice(target.index)}`;
	}
	if (RE.duration.test(body)) return body.replace(new RegExp(RE.duration.source, "u"), (m) => `${m} ${text}`);
	if (RE.time.test(body)) return body.replace(new RegExp(RE.time.source, "u"), (m) => `${m} ${text}`);
	return insertAfterTitle(body, text);
}

export function patchLine(line: string, patch: LinePatch): string {
	const m = TASK_LINE_RE.exec(line);
	if (!m) return line;
	const [, indent, bullet, status] = m;
	const [bodyWithSpace, blockId0] = splitBlockId(m[4] ?? "");
	let blockId = blockId0;
	let body = hideEmoji(bodyWithSpace);
	let newStatus = status;

	if (patch.status !== undefined) newStatus = patch.status;

	if (patch.title !== undefined) {
		const idx = body.search(MARKER_RE);
		const tail = idx === -1 ? "" : body.slice(idx);
		const t = hideEmoji(patch.title.trim());
		body = tail ? (t ? `${t} ${tail}` : tail) : t;
	}
	if (patch.labels !== undefined) {
		body = stripLabels(body);
		const idx = body.search(MARKER_RE);
		const head = (idx === -1 ? body : body.slice(0, idx)).trim();
		const tail = idx === -1 ? "" : body.slice(idx);
		const newHead = [head, ...patch.labels.map((l) => `#${hideEmoji(l.replace(/^#/, ""))}`)].filter(Boolean).join(" ");
		body = tail ? `${newHead} ${tail}`.trim() : newHead;
	}
	for (const f of ["due", "scheduled", "start", "doneDate"] as DateField[]) {
		const v = patch[f];
		if (v !== undefined) body = setToken(body, DATE_EMOJI[f], DATE_RE[f], v);
	}
	if (patch.cancelledDate !== undefined) body = setToken(body, "❌", RE.cancelled, patch.cancelledDate);
	if (patch.created !== undefined) body = setToken(body, "➕", RE.created, patch.created);
	if (patch.time !== undefined) body = setToken(body, "⏰", RE.time, patch.time, "afterTitle");
	if (patch.duration !== undefined) {
		// keep ⏱️ next to ⏰ (Abyss writes them as a pair), else right after the title
		const afterTime = (b: string, text: string) => (RE.time.test(b) ? b.replace(RE.time, (m) => `${m} ${text}`) : insertAfterTitle(b, text));
		body = setToken(body, "⏱️", RE.duration, patch.duration === null ? null : formatDuration(patch.duration), afterTime);
	}
	if (patch.recurrence !== undefined) body = setToken(body, "🔁", RE.recurrence, patch.recurrence);
	if (patch.target !== undefined) body = setToken(body, "🎯", RE.target, patch.target === null ? null : String(patch.target), afterGoalOrTitle);
	if (patch.goal !== undefined) {
		const name = patch.goal ? linkName(patch.goal) : "";
		body = setToken(body, "🧭", RE.goal, name ? hideEmoji(`[[${name}]]`) : null, placeGoal);
	}
	if (patch.habitId !== undefined && (!blockId || HABIT_ID_RE.test(blockId))) blockId = patch.habitId ? ` ^${patch.habitId}` : "";
	if (patch.assignee !== undefined) {
		// Obdoist extension: after ⏱️/⏰ if present, else right after the title (before the Tasks fields)
		const afterTimes = (b: string, text: string) =>
			RE.duration.test(b)
				? b.replace(RE.duration, (m) => `${m} ${text}`)
				: RE.time.test(b)
					? b.replace(RE.time, (m) => `${m} ${text}`)
					: insertAfterTitle(b, text);
		const name = patch.assignee ? linkName(patch.assignee) : "";
		body = setToken(body, "👤", RE.assignee, name ? hideEmoji(`[[${name}]]`) : null, afterTimes);
	}
	if (patch.reminders !== undefined) {
		const value = mergeReminderValue(body.match(RE.reminders)?.[1], patch.reminders);
		body = setToken(body, "🔔", RE.reminders, value, afterObdoist);
	}
	if (patch.id !== undefined) body = setToken(body, "🆔", RE.id, patch.id);
	if (patch.blockedBy !== undefined) {
		const v = patch.blockedBy && patch.blockedBy.length ? patch.blockedBy.join(",") : null;
		body = setToken(body, "⛔", RE.blockedBy, v);
	}
	if (patch.priority !== undefined) {
		body = body.replace(PRIORITY_RE, "");
		const mark = PRIORITY_MARK[patch.priority];
		if (mark) {
			// after any ⏰/⏱️ (Abyss pairs), before the first Tasks field: `x ⏰ 10:00 ⏫ 📅 …`
			const idx = body.search(STANDARD_MARKER_RE);
			body = idx === -1 ? `${body} ${mark}` : `${body.slice(0, idx).trimEnd()} ${mark} ${body.slice(idx)}`;
			body = body.replace(/^\s+/, "");
		}
	}
	// A repeating task has a date (⏳, or a lone 📅) and no deadline. 📅 beside ⏳ is the deadline, so it goes.
	if (RE.recurrence.test(body) && RE.scheduled.test(body) && RE.due.test(body)) body = removeToken(body, RE.due);
	body = unhideEmoji(body.replace(/\s+$/, ""));
	const head = `${indent}${bullet} [${newStatus}]`;
	return body ? `${head} ${body}${blockId}` : `${head}${blockId}`;
}

export function setLabelsInTitle(titleRaw: string, labels: string[]): string {
	const without = stripLabels(titleRaw);
	return [without, ...labels.map((l) => `#${l.replace(/^#/, "")}`)].filter(Boolean).join(" ");
}

// ---------------------------------------------------------------- children

const COMMENT_AUTHOR_RE = /^👤\uFE0F?\s*\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]\s?(.*)$/u;

export function classifyChild(raw: string): { kind: ChildKind; text: string; ts?: string; author?: string; authorRaw?: string } {
	const m = BULLET_RE.exec(raw);
	if (!m) return { kind: "opaque", text: raw.trim() };
	const content = m[2];
	if (/^\[.\]/.test(content)) return { kind: "task", text: content };
	if (content.startsWith("> ") || content === ">") return { kind: "desc", text: content.slice(2) };
	const ts = TS_RE.exec(content);
	if (ts) {
		// a comment may start with its author: `- <ts>: 👤 [[Ana López]] text`
		const a = COMMENT_AUTHOR_RE.exec(ts[2]);
		if (a) return { kind: "comment", text: a[2], ts: ts[1], author: linkName(a[1]), authorRaw: a[1].trim() };
		return { kind: "comment", text: ts[2], ts: ts[1] };
	}
	return { kind: "opaque", text: content };
}

export function directChildren(lines: string[], i: number, endLine: number): ChildLine[] {
	const out: ChildLine[] = [];
	let childWidth = -1;
	for (let j = i + 1; j <= endLine; j++) {
		const w = indentWidth(/^\s*/.exec(lines[j])![0]);
		if (childWidth === -1) childWidth = w;
		if (w > childWidth) continue; // nested deeper → belongs to a child
		const c = classifyChild(lines[j]);
		out.push({ line: j, kind: c.kind, raw: lines[j], text: c.text, ts: c.ts, author: c.author, authorRaw: c.authorRaw });
	}
	return out;
}

export function blockEnd(lines: string[], i: number, baseWidth: number): number {
	let end = i;
	for (let j = i + 1; j < lines.length; j++) {
		const ln = lines[j];
		if (ln.trim() === "") break;
		if (!BULLET_RE.test(ln)) break;
		const w = indentWidth(/^\s*/.exec(ln)![0]);
		if (w <= baseWidth) break;
		end = j;
	}
	return end;
}

export function frontmatterEnd(lines: string[]): number {
	if (lines[0]?.trim() !== "---") return 0;
	for (let j = 1; j < lines.length; j++) {
		if (lines[j].trim() === "---" || lines[j].trim() === "...") return j + 1;
	}
	return 0;
}

/** `status:` value of a note's frontmatter, lower-cased (no YAML library needed for this one key). */
export function parseFrontmatterStatus(content: string): string | undefined {
	const lines = content.split(/\r?\n/);
	const end = frontmatterEnd(lines);
	for (let i = 1; i < end - 1; i++) {
		const m = /^status:\s*["']?([^"'#\s]+)["']?\s*(?:#.*)?$/i.exec(lines[i]);
		if (m) return m[1].toLowerCase();
	}
	return undefined;
}

/**
 * The original five names. The full palette, and custom `#rrggbb`, live in `colors.ts`.
 * Kept so notes that already say `color: p1` stay valid.
 */
export const PROJECT_COLORS = ["accent", "p1", "p2", "p3", "gray"] as const;

/** A palette name or a custom `#rrggbb`. */
export type ProjectColor = StoredColor;

export function isProjectColor(value: string): value is ProjectColor {
	return isStoredColor(value);
}

/** Colour saved for a label: a palette name or `#rrggbb`. */
export function labelColor(colors: Record<string, string> | undefined, name: string): ProjectColor | undefined {
	return normalizeColor(colors?.[name]);
}

/** `tdt-fcolor-*` for a label, or "" when it has no colour. A custom colour also needs `--tdt-fc` (see `applyColor`). */
export function labelColorClass(colors: Record<string, string> | undefined, name: string): string {
	return colorAttrs(labelColor(colors, name)).cls;
}

/** Drop anything that is not a label name mapped to a palette colour or `#rrggbb`. */
export function cleanLabelColors(value: unknown): Record<string, ProjectColor> {
	const out: Record<string, ProjectColor> = {};
	if (!value || typeof value !== "object") return out;
	for (const [name, color] of Object.entries(value as Record<string, unknown>)) {
		const c = name && typeof color === "string" ? normalizeColor(color) : undefined;
		if (c) out[name] = c;
	}
	return out;
}

/**
 * `color:` of a project note when it is a palette name or a quoted hex (`color: "#e5527a"`).
 * An unquoted `#` is a YAML comment, so `color: #ff0000` is empty.
 */
export function parseFrontmatterColor(content: string): ProjectColor | undefined {
	const lines = content.split(/\r?\n/);
	const end = frontmatterEnd(lines);
	for (let i = 1; i < end - 1; i++) {
		const m = /^color:\s*(.*?)\s*$/i.exec(lines[i]);
		if (!m) continue;
		return normalizeColor(frontmatterColorValue(m[1]));
	}
	return undefined;
}

/** The value of a `color:` line: quoted (hex needs quotes) or a bare name, comment stripped. */
function frontmatterColorValue(raw: string): string | undefined {
	const trimmed = raw.trim();
	const quoted = /^(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/.exec(trimmed);
	if (quoted) return quoted[1] ?? quoted[2] ?? "";
	if (trimmed.startsWith("#")) return undefined;
	return trimmed.replace(/\s+#.*$/, "").trim();
}

/**
 * `parent:` of a project note: the name of the project it sits under. Accepts
 * `[[Name]]` (quoted or not, with alias/heading/folder), or a plain name.
 */
export function parseFrontmatterParent(content: string): string | undefined {
	const lines = content.split(/\r?\n/);
	const end = frontmatterEnd(lines);
	for (let i = 1; i < end - 1; i++) {
		const m = /^parent:\s*(.*?)\s*$/i.exec(lines[i]);
		if (!m) continue;
		let v = m[1];
		const q = /^(["'])(.*?)\1/.exec(v);
		v = q ? q[2] : v.replace(/\s+#.*$/, "");
		const link = /\[\[([^\]]+)\]\]/.exec(v);
		let name = link ? link[1] : v;
		name = name.split("|")[0].split("#")[0].replace(/^.*\//, "").replace(/\.md$/i, "").trim();
		return name || undefined;
	}
	return undefined;
}

/** Project statuses that take a project out of the way (sidebar, Today, Upcoming, filters). */
export const isArchivedStatus = (status: string | undefined): boolean => status === "done" || status === "archived" || status === "archive";

export interface Heading {
	line: number;
	level: number;
	text: string;
}

const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;

/** All markdown headings of a file (frontmatter and code fences excluded). */
export function scanHeadings(lines: string[]): Heading[] {
	const out: Heading[] = [];
	let fence: string | null = null;
	for (let i = frontmatterEnd(lines); i < lines.length; i++) {
		const f = /^\s*(```+|~~~+)/.exec(lines[i]);
		if (f) {
			if (fence === null) fence = f[1][0];
			else if (f[1][0] === fence) fence = null;
			continue;
		}
		if (fence !== null) continue;
		const m = HEADING_RE.exec(lines[i]);
		if (m) out.push({ line: i, level: m[1].length, text: m[2] });
	}
	return out;
}

export const plainTextLine = (l: string) =>
	!BULLET_RE.test(l) && !/^\s*#{1,6}\s/.test(l) && !/^\s*(```|~~~)/.test(l) && !/^\s*\|/.test(l) && !/^\s*>\s*\[!/.test(l);

/**
 * The description of a section: the paragraph (plain text lines) right under
 * its heading, optionally after blank lines. Returns [firstLine, lastLine].
 */
export function sectionDescriptionRange(lines: string[], headingLine: number): [number, number] | null {
	let i = headingLine + 1;
	while (i < lines.length && lines[i].trim() === "") i++;
	const start = i;
	while (i < lines.length && lines[i].trim() !== "" && plainTextLine(lines[i])) i++;
	return i > start ? [start, i - 1] : null;
}

/**
 * Where a project's description sits: under its first level-1 heading
 * (`# Tasks`), or at the start of the note when it has none.
 * `-1` means before the first line, which {@link sectionDescriptionRange} accepts.
 */
export function projectDescriptionAnchor(lines: string[]): number {
	const h1 = scanHeadings(lines).find((h) => h.level === 1);
	return h1 ? h1.line : frontmatterEnd(lines) - 1;
}

/** The project's description: the plain paragraph under its level-1 heading, or at the top when the note has none. */
export function parseProjectDescription(content: string): string[] {
	const lines = content.split(/\r?\n/);
	const r = sectionDescriptionRange(lines, projectDescriptionAnchor(lines));
	return r ? lines.slice(r[0], r[1] + 1).map((l) => l.trim()) : [];
}

/** Sections of a project note: every heading of level 2 or deeper, in file order. */
export function parseFileSections(content: string): Section[] {
	const lines = content.split(/\r?\n/);
	return scanHeadings(lines)
		.filter((h) => h.level >= 2 && h.text)
		.map((h) => {
			const r = sectionDescriptionRange(lines, h.line);
			const description = r ? lines.slice(r[0], r[1] + 1).map((l) => l.trim()) : [];
			return { name: h.text, line: h.line, level: h.level, ...(description.length ? { description } : {}) };
		});
}

/**
 * The neighbouring section a section swaps places with: the previous (-1) or
 * next (1) section of the same level, without leaving its parent heading.
 */
export function siblingSection(sections: Section[], s: Section, dir: -1 | 1): Section | undefined {
	const at = sections.findIndex((x) => x.line === s.line);
	if (at < 0) return undefined;
	for (let i = at + dir; i >= 0 && i < sections.length; i += dir) {
		if (sections[i].level < s.level) return undefined;
		if (sections[i].level === s.level) return sections[i];
	}
	return undefined;
}

export interface ParseOptions {
	projectOf?: (path: string) => string | undefined;
}

/** Parse every task in a file (children classified, hierarchy linked). */
export function parseFileTasks(path: string, content: string, opts: ParseOptions = {}): Task[] {
	const lines = content.split(/\r?\n/);
	let i = 0;
	if (lines[0]?.trim() === "---") {
		for (let j = 1; j < lines.length; j++) {
			if (lines[j].trim() === "---" || lines[j].trim() === "...") {
				i = j + 1;
				break;
			}
		}
	}
	const project = opts.projectOf?.(path);
	const tasks: Task[] = [];
	const stack: Task[] = [];
	let fence: string | null = null;
	let heading: string | undefined;
	let section: string | undefined;
	let sectionLine: number | undefined;

	for (; i < lines.length; i++) {
		const line = lines[i];
		const fm = /^\s*(```+|~~~+)/.exec(line);
		if (fm) {
			if (fence === null) fence = fm[1][0];
			else if (fm[1][0] === fence) fence = null;
			continue;
		}
		if (fence !== null) continue;
		const hm = HEADING_RE.exec(line);
		if (hm) {
			heading = hm[2];
			if (hm[1].length >= 2 && hm[2]) {
				section = hm[2];
				sectionLine = i;
			} else {
				section = undefined;
				sectionLine = undefined;
			}
			stack.length = 0;
			continue;
		}
		const p = parseLine(line);
		if (!p) continue;

		const baseWidth = indentWidth(p.indent);
		const endLine = blockEnd(lines, i, baseWidth);
		const task: Task = {
			key: `${path}:${i}`,
			path,
			line: i,
			endLine,
			indent: p.indent,
			raw: line,
			status: p.status,
			done: isDoneStatus(p.status),
			cancelled: p.status === "-",
			inProgress: p.status === "/",
			titleRaw: p.titleRaw,
			title: p.title,
			due: p.due,
			scheduled: p.scheduled,
			start: p.start,
			doneDate: p.doneDate,
			cancelledDate: p.cancelledDate,
			created: p.created,
			time: p.time,
			duration: p.duration,
			reminders: p.reminders,
			priority: p.priority,
			recurrence: p.recurrence,
			target: p.target,
			goal: p.goal,
			habitId: p.habitId,
			id: p.id,
			blockedBy: p.blockedBy,
			assignee: p.assignee,
			labels: p.labels,
			project,
			heading,
			section,
			sectionLine,
			subtasks: [],
			children: [],
			description: [],
			comments: [],
			blockers: [],
			blocks: [],
			isBlocked: false,
			missingDeps: [],
		};

		// direct children
		if (endLine > i) {
			for (const child of directChildren(lines, i, endLine)) {
				task.children.push(child);
				if (child.kind === "desc") task.description.push(child.text);
				else if (child.kind === "comment") task.comments.push(child);
			}
		}

		while (stack.length && indentWidth(stack[stack.length - 1].indent) >= baseWidth) stack.pop();
		const parent = stack[stack.length - 1];
		if (parent && parent.endLine >= i) {
			task.parent = parent;
			parent.subtasks.push(task);
		}
		stack.push(task);
		tasks.push(task);
	}
	return tasks;
}
