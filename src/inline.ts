import type { App, Component } from "obsidian";
import { matchRanges } from "./query";

/** Same map as Obsidian: a circle or a square, immediately after the opening `==`. */
const HIGHLIGHT_COLOR: Record<string, string> = {
	"🔴": "red",
	"🟥": "red",
	"🟠": "orange",
	"🟧": "orange",
	"🟡": "yellow",
	"🟨": "yellow",
	"🟢": "green",
	"🟩": "green",
	"🔵": "blue",
	"🟦": "blue",
	"🟣": "purple",
	"🟪": "purple",
};

/** A leading color emoji sets the highlight. The emoji itself is not part of the text. */
export function readHighlight(body: string): { color?: string; text: string } {
	const point = body.codePointAt(0);
	if (point === undefined) return { text: body };
	const emoji = String.fromCodePoint(point);
	const color = HIGHLIGHT_COLOR[emoji];
	return color ? { color, text: body.slice(emoji.length) } : { text: body };
}

export type InlinePart =
	| { kind: "text"; text: string }
	| { kind: "wiki"; target: string; section: string; display: string }
	| { kind: "link"; href: string; children: InlinePart[] }
	| { kind: "code"; text: string }
	| { kind: "strong"; children: InlinePart[] }
	| { kind: "em"; children: InlinePart[] }
	| { kind: "strike"; children: InlinePart[] }
	| { kind: "mark"; color?: string; children: InlinePart[] };

type MarkKind = "em" | "strong" | "strike" | "mark";
type Marker = "*" | "_" | "~" | "=";
type Role = { id: number; side: "open" | "close" } | null;

interface Delim {
	t: "delim";
	marker: Marker;
	len: number;
	orig: number;
	open: boolean;
	close: boolean;
	usedOpen: number;
	usedClose: number;
	role: Role[];
}

type Tok =
	| { t: "text"; s: string }
	| { t: "code"; s: string }
	| { t: "wiki"; target: string; section: string; display: string }
	| { t: "link"; href: string; inner: string }
	| Delim;

interface Match {
	kind: MarkKind;
	color?: string;
}

const isSpace = (ch: string) => ch !== "" && /\s/u.test(ch);
const isPunct = (ch: string) => ch !== "" && /\p{P}|\p{S}/u.test(ch);

/** One Unicode character before `index`, so an emoji is not split into surrogates. */
function charBefore(text: string, index: number): string {
	if (index <= 0) return "";
	const tail = text.charCodeAt(index - 1);
	if (index >= 2 && tail >= 0xdc00 && tail <= 0xdfff) {
		const lead = text.charCodeAt(index - 2);
		if (lead >= 0xd800 && lead <= 0xdbff) return text.slice(index - 2, index);
	}
	return text[index - 1]!;
}

function charAfter(text: string, index: number): string {
	if (index >= text.length) return "";
	const cp = text.codePointAt(index);
	return cp === undefined ? "" : String.fromCodePoint(cp);
}

/** CommonMark flanking. `_` stays out of words, so `snake_case` is not italic. */
function flanking(text: string, at: number, len: number, marker: Marker): { open: boolean; close: boolean } {
	const before = charBefore(text, at);
	const after = charAfter(text, at + len);
	if (marker === "=" || marker === "~") {
		return { open: after !== "" && !isSpace(after), close: before !== "" && !isSpace(before) };
	}
	const beforeSpace = before === "" || isSpace(before);
	const afterSpace = after === "" || isSpace(after);
	const beforePunct = isPunct(before);
	const afterPunct = isPunct(after);
	const left = !afterSpace && (!afterPunct || beforeSpace || beforePunct);
	const right = !beforeSpace && (!beforePunct || afterSpace || afterPunct);
	if (marker === "_") return { open: left && (!right || beforePunct), close: right && (!left || afterPunct) };
	return { open: left, close: right };
}

function readWiki(body: string): { target: string; section: string; display: string } | null {
	const pipe = body.indexOf("|");
	const main = pipe >= 0 ? body.slice(0, pipe) : body;
	const alias = pipe >= 0 ? body.slice(pipe + 1) : undefined;
	const hash = main.indexOf("#");
	const target = (hash >= 0 ? main.slice(0, hash) : main).trim();
	const section = hash >= 0 ? main.slice(hash) : "";
	if (alias === "") return null;
	const display = alias ?? (target ? target.split("/").pop()! + (section ? " > " + section.slice(1) : "") : section.slice(1));
	return { target, section, display };
}

function readLink(text: string, i: number): { inner: string; href: string; end: number } | null {
	const close = text.indexOf("](", i + 1);
	if (close < 0) return null;
	const inner = text.slice(i + 1, close);
	if (!inner) return null;
	const url = /^(https?:\/\/[^)\s]+)/.exec(text.slice(close + 2));
	if (!url || text[close + 2 + url[1].length] !== ")") return null;
	return { inner, href: url[1], end: close + 2 + url[1].length + 1 };
}

function readCode(text: string, i: number): { raw: string; end: number } | null {
	let n = 0;
	while (text[i + n] === "`") n++;
	const end = text.indexOf("`".repeat(n), i + n);
	if (end < 0) return null;
	const raw = text.slice(i + n, end);
	return raw ? { raw, end: end + n } : null;
}

function lex(text: string): Tok[] {
	const out: Tok[] = [];
	let i = 0;
	let buf = "";
	const flush = () => {
		if (buf) out.push({ t: "text", s: buf });
		buf = "";
	};
	while (i < text.length) {
		const c = text[i]!;
		if (c === "`") {
			const code = readCode(text, i);
			if (code) {
				flush();
				out.push({ t: "code", s: code.raw });
				i = code.end;
				continue;
			}
		}
		if (c === "[" && text[i + 1] === "[") {
			const end = text.indexOf("]]", i + 2);
			if (end >= 0) {
				const wiki = readWiki(text.slice(i + 2, end));
				if (wiki) {
					flush();
					out.push({ t: "wiki", ...wiki });
					i = end + 2;
					continue;
				}
			}
		}
		if (c === "[" && text[i + 1] !== "[") {
			const link = readLink(text, i);
			if (link) {
				flush();
				out.push({ t: "link", href: link.href, inner: link.inner });
				i = link.end;
				continue;
			}
		}
		if (c === "*" || c === "_" || c === "~" || c === "=") {
			let n = 0;
			while (text[i + n] === c) n++;
			const marker = c as Marker;
			if ((marker === "~" || marker === "=") && n !== 2) {
				buf += text.slice(i, i + n);
				i += n;
				continue;
			}
			const fl = flanking(text, i, n, marker);
			if (fl.open || fl.close) {
				flush();
				out.push({ t: "delim", marker, len: n, orig: n, open: fl.open, close: fl.close, usedOpen: 0, usedClose: 0, role: Array(n).fill(null) });
				i += n;
				continue;
			}
			buf += text.slice(i, i + n);
			i += n;
			continue;
		}
		buf += c;
		i++;
	}
	flush();
	return out;
}

function leftOf(tok: Delim): number {
	return tok.len - tok.usedOpen - tok.usedClose;
}

/** Multiple-of-3 rule, so `***foo***` is italic around bold and not a broken run. */
function blocked(opener: Delim, closer: Delim): boolean {
	if (opener.marker !== "*" && opener.marker !== "_") return false;
	if (!(opener.close || closer.open)) return false;
	return (opener.orig + closer.orig) % 3 === 0 && (opener.orig % 3 !== 0 || closer.orig % 3 !== 0);
}

function takeColor(tokens: Tok[], openAt: number): string | undefined {
	const next = tokens[openAt + 1];
	if (!next || next.t !== "text") return;
	const hl = readHighlight(next.s);
	if (!hl.color) return;
	next.s = hl.text;
	return hl.color;
}

function matchDelims(tokens: Tok[]): Match[] {
	const delims = tokens.flatMap((tok, idx) => (tok.t === "delim" ? [{ tok, idx }] : []));
	const matches: Match[] = [];
	for (let i = 0; i < delims.length; i++) {
		const closer = delims[i]!.tok;
		while (closer.close && leftOf(closer) > 0) {
			let found = false;
			for (let j = i - 1; j >= 0; j--) {
				const opener = delims[j]!.tok;
				if (opener.marker !== closer.marker || !opener.open || leftOf(opener) <= 0 || blocked(opener, closer)) continue;
				const openLen = leftOf(opener);
				const closeLen = leftOf(closer);
				const use = opener.marker === "=" || opener.marker === "~" ? 2 : openLen >= 2 && closeLen >= 2 ? 2 : 1;
				const id = matches.length;
				const color = opener.marker === "=" ? takeColor(tokens, delims[j]!.idx) : undefined;
				matches.push({ kind: opener.marker === "~" ? "strike" : opener.marker === "=" ? "mark" : use === 2 ? "strong" : "em", ...(color ? { color } : {}) });
				for (let k = 0; k < use; k++) {
					opener.role[opener.len - 1 - opener.usedOpen - k] = { id, side: "open" };
					closer.role[closer.usedClose + k] = { id, side: "close" };
				}
				opener.usedOpen += use;
				closer.usedClose += use;
				found = true;
				break;
			}
			if (!found) break;
		}
	}
	return matches;
}

type Micro =
	| { t: "text"; s: string }
	| { t: "code"; s: string }
	| { t: "wiki"; target: string; section: string; display: string }
	| { t: "link"; href: string; inner: string }
	| { t: "open"; id: number }
	| { t: "close"; id: number };

function expand(tokens: Tok[]): Micro[] {
	const out: Micro[] = [];
	for (const tok of tokens) {
		if (tok.t !== "delim") {
			if (tok.t !== "text" || tok.s) out.push(tok);
			continue;
		}
		let i = 0;
		while (i < tok.role.length) {
			const role = tok.role[i];
			if (!role) {
				let s = "";
				while (i < tok.role.length && !tok.role[i]) {
					s += tok.marker;
					i++;
				}
				out.push({ t: "text", s });
				continue;
			}
			const id = role.id;
			const side = role.side;
			while (i < tok.role.length && tok.role[i]?.id === id && tok.role[i]?.side === side) i++;
			out.push(side === "open" ? { t: "open", id } : { t: "close", id });
		}
	}
	return out;
}

function pushText(list: InlinePart[], text: string) {
	if (!text) return;
	const last = list[list.length - 1];
	if (last?.kind === "text") last.text += text;
	else list.push({ kind: "text", text });
}

function build(micros: Micro[], matches: Match[]): InlinePart[] {
	const root: InlinePart[] = [];
	const stack: { id: number; children: InlinePart[] }[] = [];
	const cur = () => (stack.length ? stack[stack.length - 1]!.children : root);
	for (const micro of micros) {
		if (micro.t === "open") stack.push({ id: micro.id, children: [] });
		else if (micro.t === "close") {
			const node = stack.pop();
			if (!node) continue;
			const match = matches[node.id]!;
			const part: InlinePart =
				match.kind === "mark"
					? { kind: "mark", ...(match.color ? { color: match.color } : {}), children: node.children }
					: { kind: match.kind, children: node.children };
			cur().push(part);
		} else if (micro.t === "text") pushText(cur(), micro.s);
		else if (micro.t === "code") cur().push({ kind: "code", text: micro.s });
		else if (micro.t === "wiki") cur().push({ kind: "wiki", target: micro.target, section: micro.section, display: micro.display });
		else cur().push({ kind: "link", href: micro.href, children: inlineParts(micro.inner) });
	}
	while (stack.length) {
		const node = stack.pop()!;
		for (const child of node.children) cur().push(child);
	}
	return root;
}

/** Split a title into nested spans. Bold, italic, strike and highlight combine in any order. */
export function inlineParts(text: string): InlinePart[] {
	const tokens = lex(text);
	const matches = matchDelims(tokens);
	return build(expand(tokens), matches);
}

/** Write `text`, wrapping every search hit in `.tdt-hit`. An empty query writes the text plain. */
export function appendHighlighted(el: HTMLElement, text: string, query: string): void {
	const ranges = query.trim() ? matchRanges(text, query) : [];
	if (!ranges.length) {
		if (text) el.appendText(text);
		return;
	}
	let last = 0;
	for (const [a, b] of ranges) {
		if (a > last) el.appendText(text.slice(last, a));
		el.createEl("span", { cls: "tdt-hit", text: text.slice(a, b) });
		last = b;
	}
	if (last < text.length) el.appendText(text.slice(last));
}

/**
 * Lightweight inline renderer for task titles: wikilinks, markdown links,
 * code, bold, italic, highlight and strike. The styles nest, so a red
 * highlight can hold bold italic strike (`==🔴***~~text~~***==`) and a
 * wikilink can sit inside any of them. A highlight color is the emoji
 * Obsidian uses, right after `==`; it becomes `data-highlight` and is not
 * shown. Much cheaper than MarkdownRenderer per row.
 * `query` highlights the same folded match the task search uses.
 */
export function renderInline(el: HTMLElement, text: string, app: App, sourcePath: string, owner: Component, query = ""): void {
	el.empty();
	const write = (parent: HTMLElement, chunk: string) => appendHighlighted(parent, chunk, query);
	const draw = (parent: HTMLElement, parts: InlinePart[]) => {
		for (const part of parts) {
			if (part.kind === "text") write(parent, part.text);
			else if (part.kind === "wiki") {
				const linktext = part.target + part.section;
				const a = parent.createEl("a", { cls: "internal-link tdt-link" });
				write(a, part.display);
				a.draggable = false;
				a.setAttr("data-href", linktext);
				a.setAttr("href", linktext);
				a.setAttr("data-tooltip-position", "top");
				const dest = part.target ? app.metadataCache.getFirstLinkpathDest(part.target, sourcePath) : null;
				if (part.target && !dest) a.addClass("is-unresolved");
				owner.registerDomEvent(a, "click", (ev) => {
					ev.preventDefault();
					ev.stopPropagation();
					void app.workspace.openLinkText(linktext, sourcePath, ev.ctrlKey || ev.metaKey);
				});
				owner.registerDomEvent(a, "mouseover", (ev) => {
					app.workspace.trigger("hover-link", {
						event: ev,
						source: "obdoist",
						hoverParent: { hoverPopover: null },
						targetEl: a,
						linktext,
						sourcePath,
					});
				});
			} else if (part.kind === "link") {
				const a = parent.createEl("a", { cls: "external-link", href: part.href });
				draw(a, part.children);
				a.setAttr("target", "_blank");
				a.setAttr("rel", "noopener");
				owner.registerDomEvent(a, "click", (ev) => ev.stopPropagation());
			} else if (part.kind === "code") write(parent.createEl("code"), part.text);
			else if (part.kind === "mark") {
				const mark = parent.createEl("mark", { cls: "tdt-hl" });
				if (part.color) mark.setAttr("data-highlight", part.color);
				draw(mark, part.children);
			} else draw(parent.createEl(part.kind === "strong" ? "strong" : part.kind === "em" ? "em" : "del"), part.children);
		}
	};
	draw(el, inlineParts(text));
}

/** First wikilink target in a title, if the task is essentially a link to a note. */
export function titleNoteLink(title: string): string | undefined {
	const m = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/.exec(title);
	return m?.[1].trim();
}
