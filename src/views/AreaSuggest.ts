import { AbstractInputSuggest } from "obsidian";
import { areaNames, matchAreas } from "../goals";
import type ObdoistPlugin from "../main";

/** Autocomplete for a goal's area: the areas goals and area notes already use. A new name is still fine. */
class AreaSuggest extends AbstractInputSuggest<string> {
	private opened = false;
	private selectedAt = 0;

	constructor(private plugin: ObdoistPlugin, private el: HTMLInputElement) {
		super(plugin.app, el);
		this.limit = 20;
	}

	/** True while the list is open or a suggestion was just chosen, so Enter must not also save the dialog. */
	busy(): boolean {
		return this.opened || Date.now() - this.selectedAt < 120;
	}

	getSuggestions(query: string): string[] {
		return matchAreas(areaNames(this.plugin.index.goals, this.plugin.index.areas), query, this.limit);
	}

	renderSuggestion(name: string, el: HTMLElement): void {
		el.createSpan({ cls: "suggestion-title", text: name });
	}

	selectSuggestion(name: string): void {
		this.el.value = name;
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

/** Attach area autocomplete to an input. Never throws; returns a `busy()` probe for Enter handlers. */
export function attachAreaSuggest(plugin: ObdoistPlugin, el: HTMLInputElement): { busy(): boolean } {
	try {
		return new AreaSuggest(plugin, el);
	} catch (e) {
		console.warn("[obdoist] area suggestions unavailable", e);
		return { busy: () => false };
	}
}
