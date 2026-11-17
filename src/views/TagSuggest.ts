import { AbstractInputSuggest, App, prepareFuzzySearch } from "obsidian";
import { labelColorClass } from "../codec";
import type ObdoistPlugin from "../main";
import { norm } from "../query";
import { applyTag, currentTagToken, tagsIn } from "../tagtoken";

/**
 * Native-style `#tag` autocomplete: suggests the labels used by tasks plus the
 * tags of the whole vault, filtered as you type.
 */
class TagSuggest extends AbstractInputSuggest<string> {
	private opened = false;
	private selectedAt = 0;

	constructor(
		app: App,
		private plugin: ObdoistPlugin,
		private el: HTMLInputElement | HTMLTextAreaElement,
		private requireHash: boolean,
	) {
		super(app, el as HTMLInputElement);
		this.limit = 20;
	}

	/** True while the popup is open or a suggestion was just chosen (so Enter must not also submit). */
	busy(): boolean {
		return this.opened || Date.now() - this.selectedAt < 120;
	}

	private token() {
		return currentTagToken(this.el.value, this.el.selectionStart ?? this.el.value.length, this.requireHash);
	}

	/** tag -> how many times it is used (labels of tasks and tags of the vault) */
	private counts(): Map<string, number> {
		const all = new Map<string, number>();
		for (const [tag, n] of this.plugin.index.labelCounts()) all.set(tag, (all.get(tag) ?? 0) + n);
		// getTags() is not in the public typings but has long been stable: every tag of the vault with its count
		const vaultTags = (this.app.metadataCache as unknown as { getTags?: () => Record<string, number> }).getTags?.() ?? {};
		for (const [tag, n] of Object.entries(vaultTags)) {
			const name = tag.replace(/^#/, "");
			all.set(name, Math.max(all.get(name) ?? 0, n));
		}
		return all;
	}

	getSuggestions(): string[] {
		const tok = this.token();
		if (!tok) return [];
		const taken = new Set(tagsIn(this.el.value, tok));
		const counts = this.counts();
		const candidates = [...counts.keys()].filter((tag) => !taken.has(tag.toLowerCase()));
		if (!tok.text) return candidates.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0)).slice(0, 20);
		const fuzzy = prepareFuzzySearch(norm(tok.text));
		const scored: { tag: string; score: number }[] = [];
		for (const tag of candidates) {
			const r = fuzzy(norm(tag));
			if (r) scored.push({ tag, score: r.score });
		}
		return scored.sort((a, b) => b.score - a.score || (counts.get(b.tag) ?? 0) - (counts.get(a.tag) ?? 0)).slice(0, 20).map((x) => x.tag);
	}

	renderSuggestion(tag: string, el: HTMLElement): void {
		const title = el.createSpan({ cls: "suggestion-title", text: `#${tag}` });
		const color = labelColorClass(this.plugin.settings.labelColors, tag);
		if (color) title.addClass(color);
	}

	selectSuggestion(tag: string): void {
		const tok = this.token();
		if (!tok) return;
		const caret = this.el.selectionStart ?? this.el.value.length;
		const r = applyTag(this.el.value, caret, tok, tag);
		this.el.value = r.value;
		this.el.setSelectionRange(r.caret, r.caret);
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

/** Attach `#tag` autocomplete to an input. Never throws; returns a `busy()` probe for Enter handlers. */
export function attachTagSuggest(plugin: ObdoistPlugin, el: HTMLInputElement | HTMLTextAreaElement, requireHash: boolean): { busy(): boolean } {
	try {
		return new TagSuggest(plugin.app, plugin, el, requireHash);
	} catch (e) {
		console.warn("[obdoist] tag suggestions unavailable", e);
		return { busy: () => false };
	}
}
