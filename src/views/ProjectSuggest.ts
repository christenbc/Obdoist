import { AbstractInputSuggest, prepareFuzzySearch } from "obsidian";
import type ObdoistPlugin from "../main";
import { applyProject, currentProjectToken } from "../projecttoken";
import { norm } from "../query";

/**
 * Native-style `@project` autocomplete: suggests project notes while an `@`
 * token is being typed in the quick-add title.
 */
class ProjectSuggest extends AbstractInputSuggest<string> {
	private opened = false;
	private selectedAt = 0;

	constructor(private plugin: ObdoistPlugin, private el: HTMLInputElement | HTMLTextAreaElement) {
		super(plugin.app, el as HTMLInputElement);
		this.limit = 20;
	}

	/** True while the popup is open or a suggestion was just chosen (so Enter must not also submit). */
	busy(): boolean {
		return this.opened || Date.now() - this.selectedAt < 120;
	}

	private token() {
		return currentProjectToken(this.el.value, this.el.selectionStart ?? this.el.value.length);
	}

	getSuggestions(): string[] {
		const tok = this.token();
		if (!tok) return [];
		const names = this.plugin.index.projectNames();
		if (!tok.text) return names.slice(0, 20);
		const fuzzy = prepareFuzzySearch(norm(tok.text));
		const scored: { name: string; score: number }[] = [];
		for (const name of names) {
			const r = fuzzy(norm(name));
			if (r) scored.push({ name, score: r.score });
		}
		return scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 20).map((x) => x.name);
	}

	renderSuggestion(name: string, el: HTMLElement): void {
		el.createSpan({ cls: "suggestion-title", text: name });
	}

	selectSuggestion(name: string): void {
		const tok = this.token();
		if (!tok) return;
		const caret = this.el.selectionStart ?? this.el.value.length;
		const r = applyProject(this.el.value, caret, tok, name);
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

/** Attach `@project` autocomplete to an input. Never throws; returns a `busy()` probe for Enter handlers. */
export function attachProjectSuggest(plugin: ObdoistPlugin, el: HTMLInputElement | HTMLTextAreaElement): { busy(): boolean } {
	try {
		return new ProjectSuggest(plugin, el);
	} catch (e) {
		console.warn("[obdoist] project suggestions unavailable", e);
		return { busy: () => false };
	}
}
