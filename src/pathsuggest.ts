import { AbstractInputSuggest, App } from "obsidian";

/** A file path, one folder, or a comma-separated list of folders. */
export type PathSuggestKind = "file" | "folder" | "folders";

export interface PathToken {
	start: number;
	end: number;
	text: string;
}

/**
 * The path being edited. A list field edits only the comma-separated entry under the caret.
 */
export function pathToken(value: string, caret: number, list: boolean): PathToken {
	if (!list) return tokenOf(value, 0, value.length);
	const at = Math.max(0, Math.min(caret, value.length));
	const start = value.lastIndexOf(",", at - 1) + 1;
	const comma = value.indexOf(",", at);
	return tokenOf(value, start, comma < 0 ? value.length : comma);
}

function tokenOf(value: string, start: number, end: number): PathToken {
	const raw = value.slice(start, end);
	const lead = raw.length - raw.trimStart().length;
	const trimmed = raw.trim();
	const from = start + lead;
	return { start: from, end: from + trimmed.length, text: trimmed.replace(/\/+$/, "") };
}

/** Paths already written in a comma-separated list, except the entry being edited. */
export function takenPaths(value: string, current: PathToken): Set<string> {
	const taken = new Set<string>();
	let from = 0;
	for (const part of value.split(",")) {
		const absStart = from;
		const absEnd = from + part.length;
		from = absEnd + 1;
		const text = part.trim().replace(/\/+$/, "");
		if (!text) continue;
		if (absStart <= current.start && current.end <= absEnd) continue;
		taken.add(text.toLowerCase());
	}
	return taken;
}

/** Replace the edited entry and leave the rest of the field as it was. */
export function applyPath(value: string, token: PathToken, path: string): { value: string; caret: number } {
	return { value: value.slice(0, token.start) + path + value.slice(token.end), caret: token.start + path.length };
}

/**
 * Vault paths that match what is typed. A prefix of the whole path wins, then a
 * shorter path, then alphabetical order. An empty query lists the shortest paths.
 */
export function matchPaths(paths: readonly string[], query: string, taken?: ReadonlySet<string>, limit = 40): string[] {
	const q = query.trim().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
	const skip = taken ?? new Set<string>();
	const ranked: { path: string; score: number }[] = [];
	for (const path of paths) {
		if (!path || path === "/" || skip.has(path.toLowerCase())) continue;
		const p = path.toLowerCase();
		let score = 0;
		if (!q) score = 1;
		else if (p === q) score = 4;
		else if (p.startsWith(q)) score = 3;
		else if (p.includes(q)) score = 2;
		else continue;
		ranked.push({ path, score });
	}
	ranked.sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path));
	return ranked.slice(0, limit).map((x) => x.path);
}

class PathSuggest extends AbstractInputSuggest<string> {
	constructor(app: App, private el: HTMLInputElement, private kind: PathSuggestKind) {
		super(app, el);
		this.limit = 40;
	}

	private token(): PathToken {
		return pathToken(this.el.value, this.el.selectionStart ?? this.el.value.length, this.kind === "folders");
	}

	private paths(): string[] {
		const vault = this.app.vault;
		if (this.kind === "file") return vault.getMarkdownFiles().map((f) => f.path);
		return vault.getAllFolders(false).map((f) => f.path).filter((p) => p && p !== "/");
	}

	getSuggestions(): string[] {
		const token = this.token();
		const taken = this.kind === "folders" ? takenPaths(this.el.value, token) : undefined;
		return matchPaths(this.paths(), token.text, taken);
	}

	renderSuggestion(path: string, el: HTMLElement): void {
		el.createDiv({ cls: "suggestion-title", text: path });
	}

	selectSuggestion(path: string): void {
		const next = applyPath(this.el.value, this.token(), path);
		this.el.value = next.value;
		this.el.setSelectionRange(next.caret, next.caret);
		this.close();
		this.el.dispatchEvent(new Event("input", { bubbles: true }));
		this.el.focus();
	}
}

/** Vault file or folder autocomplete for a settings field. */
export function attachPathSuggest(app: App, el: HTMLInputElement, kind: PathSuggestKind): void {
	try {
		new PathSuggest(app, el, kind);
	} catch (e) {
		console.warn("[obdoist] path suggestions unavailable", e);
	}
}
