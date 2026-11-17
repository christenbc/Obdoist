import { AbstractInputSuggest, App, TFile, prepareFuzzySearch } from "obsidian";
import { norm } from "../query";

/**
 * Native-style `[[` autocomplete for text inputs and textareas: while the
 * caret sits right after an unclosed `[[`, offer vault notes (fuzzy matched)
 * and insert `[[link]]` on selection.
 */
class LinkSuggest extends AbstractInputSuggest<TFile> {
	private opened = false;
	private selectedAt = 0;

	constructor(app: App, private el: HTMLInputElement | HTMLTextAreaElement, private sourcePath: string) {
		super(app, el as HTMLInputElement);
		this.limit = 20;
	}

	/** True while the popup is open or a suggestion was just chosen (so Enter must not also submit). */
	busy(): boolean {
		return this.opened || Date.now() - this.selectedAt < 120;
	}

	private context(): { start: number; query: string } | null {
		const caret = this.el.selectionStart ?? this.el.value.length;
		const m = /\[\[([^\]\n|#]*)$/.exec(this.el.value.slice(0, caret));
		return m ? { start: m.index, query: m[1] } : null;
	}

	getSuggestions(): TFile[] {
		const c = this.context();
		if (!c) return [];
		const files = this.app.vault.getMarkdownFiles();
		const q = c.query.trim();
		if (!q) return [...files].sort((a, b) => b.stat.mtime - a.stat.mtime).slice(0, 20);
		const fuzzy = prepareFuzzySearch(norm(q));
		const scored: { f: TFile; s: number }[] = [];
		for (const f of files) {
			const r = fuzzy(norm(f.path.replace(/\.md$/, "")));
			if (r) scored.push({ f, s: r.score });
		}
		return scored.sort((a, b) => b.s - a.s).slice(0, 20).map((x) => x.f);
	}

	renderSuggestion(file: TFile, el: HTMLElement): void {
		el.createDiv({ cls: "suggestion-title", text: file.basename });
		if (file.parent && file.parent.path !== "/") el.createDiv({ cls: "suggestion-note", text: file.parent.path });
	}

	selectSuggestion(file: TFile): void {
		const c = this.context();
		if (!c) return;
		const link = this.app.metadataCache.fileToLinktext(file, this.sourcePath);
		const v = this.el.value;
		const caret = this.el.selectionStart ?? v.length;
		const after = v.slice(caret);
		const insert = `[[${link}]]`;
		this.el.value = v.slice(0, c.start) + insert + (after.startsWith("]]") ? after.slice(2) : after);
		const pos = c.start + insert.length;
		this.el.setSelectionRange(pos, pos);
		this.selectedAt = Date.now();
		this.close();
		this.el.dispatchEvent(new Event("input", { bubbles: true }));
	}

	open(): void {
		super.open();
		this.opened = true;
	}

	close(): void {
		this.opened = false;
		super.close();
	}
}

/** Attach `[[` autocomplete to an input. Never throws; returns a `busy()` probe for Enter handlers. */
export function attachLinkSuggest(app: App, el: HTMLInputElement | HTMLTextAreaElement, sourcePath = ""): { busy(): boolean } {
	try {
		return new LinkSuggest(app, el, sourcePath);
	} catch (e) {
		console.warn("[obdoist] link suggestions unavailable", e);
		return { busy: () => false };
	}
}
