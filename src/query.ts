/**
 * Filter query language (Todoist-like), e.g.
 *   p1 & (today | overdue) & #work & !blocked
 *
 * Pure module: no Obsidian imports. The keywords are English only, whatever
 * the UI language (the dialog's suggestion chips are localized but insert
 * these English terms). `translateLegacyQuery` upgrades queries written with
 * the earlier Spanish keywords.
 */
import { addDays, parseNatural, parseYmd } from "./dates";
import { t } from "./i18n";
import type { Task } from "./model";
import { taskDate, taskDeadline } from "./taskdates";
import { memberKey } from "./members";

export interface QueryError {
	message: string;
	/** [pos, end) range of the offending text in the query */
	pos: number;
	end: number;
}

export type Compiled =
	| { ok: true; test: (task: Task) => boolean; includesDone: boolean }
	| { ok: false; error: QueryError };

class QErr extends Error {
	constructor(message: string, public pos: number, public end: number) {
		super(message);
	}
}

// ------------------------------------------------------------------ lexer

type TokType = "lp" | "rp" | "and" | "or" | "not" | "word" | "quoted" | "tag" | "proj";
interface Tok {
	type: TokType;
	text: string;
	pos: number;
	end: number;
}

const COMBINING_MARK = /[̀-ͯ]/g;

export const norm = (s: string): string => s.toLowerCase().normalize("NFD").replace(COMBINING_MARK, "");

/** Does `assigned: wanted` take a member? Both are member keys: equal, a prefix, or a word of the name that starts with it. */
const memberMatches = (key: string, wanted: string): boolean =>
	key === wanted || key.startsWith(wanted) || key.split(" ").some((w) => w.startsWith(wanted));

const isCombining = (cp: number): boolean => cp >= 0x0300 && cp <= 0x036f;

/** The words of a search, folded. Each one has to be found, in any field of a task. */
export const searchWords = (query: string): string[] => norm(query).split(/\s+/).filter(Boolean);

/**
 * A search over the few texts that describe something that is not a task (a filter, a member, a goal…):
 * every word has to be in one of them, and `#name` looks for `name`. An empty query finds everything.
 */
export function matchesSearch(texts: readonly (string | undefined)[], query: string): boolean {
	const folded = texts.map((x) => norm(x ?? ""));
	return searchWords(query).every((w) => {
		const word = w.length > 1 ? w.replace(/^#/, "") : w;
		return folded.some((x) => x.includes(word));
	});
}

/**
 * Spans [start, end) of `text` that contain a word of `query`, with the same folding as
 * search: case and diacritics do not count. An empty query matches nothing.
 */
export function matchRanges(text: string, query: string): Array<[number, number]> {
	// `#name` marks the name too: a label is drawn without its `#`
	const words = searchWords(query).map((w) => (w.length > 1 ? w.replace(/^#/, "") : w));
	if (!words.length) return [];
	const origin: number[] = [];
	let folded = "";
	for (let i = 0; i < text.length; ) {
		const cp = text.codePointAt(i)!;
		const len = cp > 0xffff ? 2 : 1;
		const piece = norm(text.slice(i, i + len));
		for (let k = 0; k < piece.length; k++) origin.push(i);
		folded += piece;
		i += len;
	}
	const found: Array<[number, number]> = [];
	for (const q of words) {
		for (let at = folded.indexOf(q); at >= 0; at = folded.indexOf(q, at + q.length)) {
			const start = origin[at];
			let end = origin[at + q.length - 1];
			const endCp = text.codePointAt(end)!;
			end += endCp > 0xffff ? 2 : 1;
			while (end < text.length && isCombining(text.codePointAt(end)!)) {
				const mark = text.codePointAt(end)!;
				end += mark > 0xffff ? 2 : 1;
			}
			found.push([start, end]);
		}
	}
	// spans that touch or overlap, from the same word or two, become one
	const ranges: Array<[number, number]> = [];
	for (const [start, end] of found.sort((x, y) => x[0] - y[0])) {
		const prev = ranges[ranges.length - 1];
		if (prev && start <= prev[1]) prev[1] = Math.max(prev[1], end);
		else ranges.push([start, end]);
	}
	return ranges;
}

/** `text` shortened around the first match. The query still occurs inside the result. */
export function matchWindow(text: string, query: string, radius = 48): string {
	const ranges = matchRanges(text, query);
	if (!ranges.length) return text;
	const [start, end] = ranges[0];
	if (start <= radius && text.length - end <= radius) return text;
	const from = Math.max(0, start - radius);
	const to = Math.min(text.length, end + radius);
	return (from > 0 ? "…" : "") + text.slice(from, to) + (to < text.length ? "…" : "");
}

const SPECIAL = new Set(["(", ")", "&", "|", "!", '"']);

function readQuoted(q: string, i: number): { text: string; next: number } {
	// q[i] is the opening quote
	let j = i + 1;
	let out = "";
	while (j < q.length && q[j] !== '"') out += q[j++];
	if (j >= q.length) throw new QErr(t("query.err.quote"), i, q.length);
	return { text: out, next: j + 1 };
}

function lex(q: string): Tok[] {
	const toks: Tok[] = [];
	let i = 0;
	while (i < q.length) {
		const c = q[i];
		if (/\s/.test(c)) {
			i++;
			continue;
		}
		if (c === "(") toks.push({ type: "lp", text: c, pos: i, end: ++i });
		else if (c === ")") toks.push({ type: "rp", text: c, pos: i, end: ++i });
		else if (c === "&") toks.push({ type: "and", text: c, pos: i, end: ++i });
		else if (c === "|") toks.push({ type: "or", text: c, pos: i, end: ++i });
		else if (c === "!") toks.push({ type: "not", text: c, pos: i, end: ++i });
		else if (c === '"') {
			const { text, next } = readQuoted(q, i);
			toks.push({ type: "quoted", text, pos: i, end: next });
			i = next;
		} else if ((c === "#" || c === "/") && q[i + 1] === '"') {
			const { text, next } = readQuoted(q, i + 1);
			toks.push({ type: c === "#" ? "tag" : "proj", text, pos: i, end: next });
			i = next;
		} else {
			let j = i;
			while (j < q.length && !/\s/.test(q[j]) && !SPECIAL.has(q[j])) j++;
			const raw = q.slice(i, j);
			const lower = norm(raw);
			if (raw[0] === "#" && raw.length > 1) toks.push({ type: "tag", text: raw.slice(1), pos: i, end: j });
			else if (raw[0] === "/" && raw.length > 1) toks.push({ type: "proj", text: raw.slice(1), pos: i, end: j });
			else if (lower === "and") toks.push({ type: "and", text: raw, pos: i, end: j });
			else if (lower === "or") toks.push({ type: "or", text: raw, pos: i, end: j });
			else if (lower === "not") toks.push({ type: "not", text: raw, pos: i, end: j });
			else toks.push({ type: "word", text: raw, pos: i, end: j });
			i = j;
		}
	}
	return toks;
}

// ----------------------------------------------------------------- parser

type Test = (task: Task) => boolean;

const date = (x: Task): string | undefined => taskDate(x);

const SIMPLE: { words: string[]; make: (todayS: string) => Test; done?: boolean }[] = [
	{ words: ["today"], make: (d) => (x) => date(x) === d },
	{ words: ["tomorrow"], make: (d) => (x) => date(x) === addDays(d, 1) },
	{ words: ["overdue"], make: (d) => (x) => !!date(x) && date(x)! < d },
	{ words: ["no", "date"], make: () => (x) => !date(x) },
	{ words: ["nodate"], make: () => (x) => !date(x) },
	{ words: ["deadline"], make: () => (x) => !!taskDeadline(x) },
	{ words: ["with", "deadline"], make: () => (x) => !!taskDeadline(x) },
	{ words: ["no", "deadline"], make: () => (x) => !taskDeadline(x) },
	...[["overdue", "deadline"], ["deadline", "overdue"]].map((words) => ({
		words,
		make: (d: string) => (x: Task) => !!taskDeadline(x) && taskDeadline(x)! < d,
	})),
	{ words: ["blocked"], make: () => (x) => x.isBlocked },
	{ words: ["in", "progress"], make: () => (x) => x.inProgress && !x.done },
	{ words: ["inprogress"], make: () => (x) => x.inProgress && !x.done },
	{ words: ["assigned"], make: () => (x) => !!x.assignee },
	{ words: ["unassigned"], make: () => (x) => !x.assignee },
	{ words: ["goal"], make: () => (x) => !!x.goal },
	{ words: ["no", "goal"], make: () => (x) => !x.goal },
	{ words: ["nogoal"], make: () => (x) => !x.goal },
	{ words: ["recurring"], make: () => (x) => !!x.recurrence },
	...["subtask", "subtasks"].map((w) => ({ words: [w], make: () => (x: Task) => !!x.parent })),
	{ words: ["time"], make: () => (x) => !!x.time },
	{ words: ["description"], make: () => (x) => x.description.length > 0 },
	{ words: ["completed"], make: () => (x) => x.done && !x.cancelled, done: true },
	{ words: ["cancelled"], make: () => (x) => x.cancelled, done: true },
];
// longest phrases first so "no date" wins over a hypothetical "no"
SIMPLE.sort((a, b) => b.words.length - a.words.length);

const KEYED: Record<string, "date" | "before" | "after" | "search" | "dl" | "dlbefore" | "dlafter" | "assigned" | "goal"> = {
	"date:": "date",
	"before:": "before",
	"after:": "after",
	"search:": "search",
	"assigned:": "assigned",
	"goal:": "goal",
	"deadline:": "dl",
	"deadline-before:": "dlbefore",
	"deadline-after:": "dlafter",
};

const PREFIX = new Set(["next"]);
const DAY_UNIT = new Set(["day", "days"]);

function matchWildcard(value: string | undefined, pattern: string): boolean {
	if (value === undefined) return false;
	const v = norm(value);
	const p = norm(pattern);
	return p.endsWith("*") ? v.startsWith(p.slice(0, -1)) : v === p;
}

function textTest(needle: string): Test {
	const n = norm(needle);
	return (x) =>
		norm(x.title).includes(n) ||
		x.labels.some((l) => norm(l).includes(n)) ||
		x.description.some((d) => norm(d).includes(n)) ||
		norm(x.project ?? "").includes(n) ||
		norm(x.goal ?? "").includes(n);
}

class Parser {
	private i = 0;
	includesDone = false;

	constructor(private toks: Tok[], private todayS: string, private me = "") {}

	private peek(): Tok | undefined {
		return this.toks[this.i];
	}

	parse(): Test {
		const test = this.parseOr();
		const tok = this.peek();
		if (tok) {
			if (tok.type === "rp") throw new QErr(t("query.err.unopened"), tok.pos, tok.end);
			throw new QErr(t("query.err.missingOp"), tok.pos, tok.end);
		}
		return test;
	}

	private parseOr(): Test {
		const parts = [this.parseAnd()];
		while (this.peek()?.type === "or") {
			this.i++;
			parts.push(this.parseAnd());
		}
		return parts.length === 1 ? parts[0] : (x) => parts.some((p) => p(x));
	}

	private parseAnd(): Test {
		const parts = [this.parseNot()];
		while (this.peek()?.type === "and") {
			this.i++;
			parts.push(this.parseNot());
		}
		return parts.length === 1 ? parts[0] : (x) => parts.every((p) => p(x));
	}

	private parseNot(): Test {
		const tok = this.peek();
		if (tok?.type === "not") {
			this.i++;
			const inner = this.parseNot();
			return (x) => !inner(x);
		}
		return this.parseAtom();
	}

	private parseAtom(): Test {
		const tok = this.peek();
		if (!tok || tok.type === "rp" || tok.type === "and" || tok.type === "or") {
			const prev = this.toks[this.i - 1];
			if (prev) throw new QErr(t("query.err.expected", prev.text), prev.pos, prev.end);
			throw new QErr(t("query.err.term"), tok?.pos ?? 0, tok?.end ?? 0);
		}
		if (tok.type === "lp") {
			this.i++;
			const inner = this.parseOr();
			const close = this.peek();
			if (close?.type !== "rp") throw new QErr(t("query.err.unclosed"), tok.pos, tok.end);
			this.i++;
			return inner;
		}
		if (tok.type === "tag") {
			this.i++;
			return (x) => x.labels.some((l) => matchWildcard(l, tok.text));
		}
		if (tok.type === "proj") {
			this.i++;
			const n = norm(tok.text);
			if (n === "inbox" || n === "bandeja") return (x) => !x.project;
			return (x) => matchWildcard(x.project, tok.text);
		}
		if (tok.type === "quoted") {
			this.i++;
			return textTest(tok.text);
		}
		if (tok.type === "word") return this.parseWord(tok);
		throw new QErr(t("query.err.expected", tok.text), tok.pos, tok.end);
	}

	private words(from: number, max: number): Tok[] {
		const out: Tok[] = [];
		for (let k = from; k < this.toks.length && out.length < max; k++) {
			if (this.toks[k].type !== "word") break;
			out.push(this.toks[k]);
		}
		return out;
	}

	private parseWord(tok: Tok): Test {
		const w = norm(tok.text);

		// key: value  (date: / before: / after: / search:)
		const kind = KEYED[w];
		if (kind) {
			this.i++;
			const first = this.peek();
			if (!first || (first.type !== "word" && first.type !== "quoted")) throw new QErr(t("query.err.value", tok.text), tok.pos, tok.end);
			if (kind === "search") {
				this.i++;
				return textTest(first.text);
			}
			if (kind === "assigned") {
				this.i++;
				const wanted = first.type === "word" && norm(first.text) === "me" ? this.me : memberKey(first.text);
				if (!wanted) return () => false; // "me" without a configured "Me" matches nothing
				return (x) => !!x.assignee && memberMatches(memberKey(x.assignee), wanted);
			}
			if (kind === "goal") {
				this.i++;
				const wanted = norm(first.text);
				if (!wanted) return () => false;
				return (x) => {
					if (!x.goal) return false;
					const k = norm(x.goal);
					return k === wanted || k.startsWith(wanted) || k.split(/[\s-]+/).some((w) => w.startsWith(wanted));
				};
			}
			let text = first.text;
			let end = first.end;
			this.i++;
			if (first.type === "word") {
				// dates may span several words ("15 dic", "next monday")
				while (this.peek()?.type === "word" && !KEYED[norm(this.peek()!.text)]) {
					const nxt = this.peek()!;
					text += " " + nxt.text;
					end = nxt.end;
					this.i++;
				}
			}
			const parsed = parseNatural(text, parseYmd(this.todayS));
			if (!parsed.due || parsed.text.trim()) throw new QErr(t("query.err.date", text), first.pos, end);
			const d = parsed.due;
			const get = kind.startsWith("dl") ? taskDeadline : date; // deadline terms look at 📅, the rest at ⏳
			if (kind === "date" || kind === "dl") return (x) => get(x) === d;
			if (kind === "before" || kind === "dlbefore") return (x) => !!get(x) && get(x)! < d;
			return (x) => !!get(x) && get(x)! > d;
		}

		// p1..p4
		const pm = /^p([1-4])$/.exec(w);
		if (pm) {
			this.i++;
			const p = Number(pm[1]);
			return (x) => x.priority === p;
		}

		// "7 days", "next 7 days", "proximos 7 dias"
		const ws = this.words(this.i, 3).map((x) => norm(x.text));
		let k = 0;
		if (PREFIX.has(ws[k] ?? "")) k++;
		if (/^\d+$/.test(ws[k] ?? "") && DAY_UNIT.has(ws[k + 1] ?? "")) {
			const n = Number(ws[k]);
			this.i += k + 2;
			const today = this.todayS;
			const last = addDays(today, n);
			return (x) => !!date(x) && date(x)! >= today && date(x)! <= last;
		}

		// fixed keywords (longest phrase first)
		for (const s of SIMPLE) {
			if (s.words.length > ws.length) continue;
			if (s.words.every((sw, idx) => ws[idx] === sw)) {
				this.i += s.words.length;
				if (s.done) this.includesDone = true;
				return s.make(this.todayS);
			}
		}

		throw new QErr(t("query.err.unknown", tok.text), tok.pos, tok.end);
	}
}

/** Compile a query. `todayS` is the local `YYYY-MM-DD` used by the date terms. */
export function compileFilter(query: string, todayS: string, opts: { me?: string } = {}): Compiled {
	try {
		if (!query.trim()) return { ok: false, error: { message: t("query.err.empty"), pos: 0, end: 0 } };
		const parser = new Parser(lex(query), todayS, opts.me ?? "");
		const test = parser.parse();
		return { ok: true, test, includesDone: parser.includesDone };
	} catch (e) {
		if (e instanceof QErr) return { ok: false, error: { message: e.message, pos: e.pos, end: e.end } };
		throw e;
	}
}

/** How a project name is written in a query: quoted when a bare token would break. */
function projectQueryToken(name: string): string {
	return /[\s()&|!]/.test(name) ? `/"${name}"` : `/${name}`;
}

/**
 * Point `/project` tokens that name `from` at `to`. Wildcards, `/inbox` and a query
 * that does not parse are left as they are. Matching ignores case and accents, as filters do.
 */
export function rewriteProjectQuery(query: string, from: string, to: string): string {
	if (!from || from === to) return query;
	let toks: Tok[];
	try {
		toks = lex(query);
	} catch {
		return query;
	}
	const fromN = norm(from);
	let out = query;
	for (const tok of [...toks].reverse()) {
		if (tok.type !== "proj" || tok.text.includes("*")) continue;
		const n = norm(tok.text);
		if (n === "inbox" || n === "bandeja" || n !== fromN) continue;
		out = out.slice(0, tok.pos) + projectQueryToken(to) + out.slice(tok.end);
	}
	return out;
}

/** How a label is written in a query: quoted when a bare token would break. */
function labelQueryToken(name: string): string {
	return /[\s()&|!]/.test(name) ? `#"${name.replace(/"/g, "")}"` : `#${name}`;
}

/**
 * Point `#label` tokens that name `from` at `to`. Wildcards and a query that does
 * not parse are left as they are. Matching ignores case and accents, as filters do.
 * A rename that only changes case is left alone: the old token already matches.
 */
export function rewriteLabelQuery(query: string, from: string, to: string): string {
	if (!from || norm(from) === norm(to)) return query;
	let toks: Tok[];
	try {
		toks = lex(query);
	} catch {
		return query;
	}
	const fromN = norm(from);
	let out = query;
	for (const tok of [...toks].reverse()) {
		if (tok.type !== "tag" || tok.text.includes("*")) continue;
		if (norm(tok.text) !== fromN) continue;
		out = out.slice(0, tok.pos) + labelQueryToken(to) + out.slice(tok.end);
	}
	return out;
}

/** How a member is written after `assigned:`: quoted when a bare word would break. */
function assignedValueToken(name: string): string {
	return /[\s()&|!"]/.test(name) ? `"${name.replace(/"/g, "")}"` : name;
}

/**
 * Point `assigned: name` at a renamed member. `from` and `to` are note names, `others` the note names of
 * every other member. A value that is the member's whole name always follows. A part of the name
 * (`assigned: ana`) follows only when it picked this member alone and would stop matching after the
 * rename: with other members it matched too, it was not about this one. `assigned: me`, a query that does
 * not parse and values that name someone else are left as they are.
 */
export function rewriteAssignedQuery(query: string, from: string, to: string, others: string[] = []): string {
	const fromKey = memberKey(from);
	const toKey = memberKey(to);
	if (!fromKey || !toKey || fromKey === toKey) return query;
	let toks: Tok[];
	try {
		toks = lex(query);
	} catch {
		return query;
	}
	const otherKeys = others.map(memberKey);
	let out = query;
	for (let i = toks.length - 2; i >= 0; i--) {
		const tok = toks[i];
		const value = toks[i + 1];
		if (tok.type !== "word" || norm(tok.text) !== "assigned:") continue;
		if (value.type !== "word" && value.type !== "quoted") continue;
		if (value.type === "word" && norm(value.text) === "me") continue;
		const wanted = memberKey(value.text);
		if (!wanted || wanted === toKey || !memberMatches(fromKey, wanted)) continue;
		const whole = wanted === fromKey;
		if (!whole && (memberMatches(toKey, wanted) || otherKeys.some((k) => memberMatches(k, wanted)))) continue;
		out = out.slice(0, value.pos) + assignedValueToken(to) + out.slice(value.end);
	}
	return out;
}

// ------------------------------------------------------- legacy (Spanish) queries

/** Spanish phrase (normalized words) -> English term. Longest first. */
const LEGACY_PHRASES: [string[], string][] = (
	[
		[["hoy"], "today"],
		[["manana"], "tomorrow"],
		[["vencidas"], "overdue"],
		[["vencida"], "overdue"],
		[["vencido"], "overdue"],
		[["vencidos"], "overdue"],
		[["sin", "fecha"], "no date"],
		[["con", "hora"], "time"],
		[["con", "descripcion"], "description"],
		[["sin", "objetivo"], "no goal"],
		[["bloqueadas"], "blocked"],
		[["bloqueada"], "blocked"],
		[["repetitivas"], "recurring"],
		[["repetitiva"], "recurring"],
		[["subtarea"], "subtask"],
		[["subtareas"], "subtasks"],
		[["completadas"], "completed"],
		[["completada"], "completed"],
		[["canceladas"], "cancelled"],
		[["cancelada"], "cancelled"],
		[["con", "limite"], "deadline"],
		[["sin", "limite"], "no deadline"],
		[["limite", "vencido"], "overdue deadline"],
		[["limite", "vencida"], "overdue deadline"],
		[["vencido", "limite"], "overdue deadline"],
		[["limite"], "deadline"],
	] as [string[], string][]
).sort((a, b) => b[0].length - a[0].length);

const LEGACY_KEYED: Record<string, string> = {
	"fecha:": "date:",
	"antes:": "before:",
	"despues:": "after:",
	"buscar:": "search:",
	"objetivo:": "goal:",
	"limite:": "deadline:",
	"limite-antes:": "deadline-before:",
	"limite-despues:": "deadline-after:",
};

/**
 * Rewrite a query that uses the old Spanish keywords into the English
 * syntax. Idempotent; quoted text, #tags, /projects and the values after a
 * `key:` are left alone.
 */
export function translateLegacyQuery(q: string): string {
	let toks: Tok[];
	try {
		toks = lex(q);
	} catch {
		return q;
	}
	const edits: { pos: number; end: number; text: string }[] = [];
	const isKeyed = (tok: Tok) => tok.type === "word" && (KEYED[norm(tok.text)] !== undefined || LEGACY_KEYED[norm(tok.text)] !== undefined);
	let i = 0;
	while (i < toks.length) {
		const tok = toks[i];
		if (tok.type === "word" && norm(tok.text) === "y") edits.push({ pos: tok.pos, end: tok.end, text: "&" });
		else if (tok.type === "word" && norm(tok.text) === "o") edits.push({ pos: tok.pos, end: tok.end, text: "|" });
		else if (tok.type === "word") {
			const w = norm(tok.text);
			if (isKeyed(tok)) {
				if (LEGACY_KEYED[w]) edits.push({ pos: tok.pos, end: tok.end, text: LEGACY_KEYED[w] });
				i++;
				// the value (a date or a search word) is data: skip it
				while (i < toks.length && (toks[i].type === "quoted" || (toks[i].type === "word" && !isKeyed(toks[i])))) i++;
				continue;
			}
			// "proximos 7 dias" / "7 dias" -> "7 days"
			const ws: Tok[] = [];
			for (let k = i; k < toks.length && ws.length < 3 && toks[k].type === "word"; k++) ws.push(toks[k]);
			const nw = ws.map((x) => norm(x.text));
			const lead = ["proximos", "proximo", "proxima", "proximas"].includes(nw[0] ?? "") ? 1 : 0;
			if (/^\d+$/.test(nw[lead] ?? "") && ["dia", "dias"].includes(nw[lead + 1] ?? "")) {
				edits.push({ pos: ws[0].pos, end: ws[lead + 1].end, text: `${nw[lead]} days` });
				i += lead + 2;
				continue;
			}
			const hit = LEGACY_PHRASES.find(([words]) => words.length <= nw.length && words.every((x, idx) => nw[idx] === x));
			if (hit) {
				edits.push({ pos: tok.pos, end: toks[i + hit[0].length - 1].end, text: hit[1] });
				i += hit[0].length;
				continue;
			}
		}
		i++;
	}
	let out = q;
	for (const e of edits.sort((a, b) => b.pos - a.pos)) out = out.slice(0, e.pos) + e.text + out.slice(e.end);
	return out;
}
