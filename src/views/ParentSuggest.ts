import { AbstractInputSuggest, prepareFuzzySearch } from "obsidian";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import { mentionedProject, plainTitle } from "../parentmatch";
import { norm } from "../query";
import { applyParent, currentParentToken } from "../projecttoken";
import type { Task } from "../model";

interface ParentOption {
	key: string;
	title: string;
	project?: string;
}

/**
 * Native-style `/task` autocomplete: suggests tasks to nest under while a `/`
 * token is being typed in the quick-add title.
 */
class ParentSuggest extends AbstractInputSuggest<ParentOption> {
	private opened = false;
	private selectedAt = 0;

	constructor(
		private plugin: ObdoistPlugin,
		private el: HTMLInputElement | HTMLTextAreaElement,
		private prefer: () => string | undefined,
		private onPick: (key: string) => void,
	) {
		super(plugin.app, el as HTMLInputElement);
		this.limit = 20;
	}

	busy(): boolean {
		return this.opened || Date.now() - this.selectedAt < 120;
	}

	private token() {
		return currentParentToken(this.el.value, this.el.selectionStart ?? this.el.value.length);
	}

	/** Project typed with `@` on this line. That one is a hard filter; the view's project is only a preference. */
	private explicitProject(): string | undefined {
		return mentionedProject(this.el.value, this.plugin.index.projectNames());
	}

	getSuggestions(): ParentOption[] {
		const tok = this.token();
		if (!tok) return [];
		const explicit = this.explicitProject();
		const prefer = explicit ?? this.prefer();
		let tasks = this.plugin.index.all.filter((t) => !t.cancelled);
		if (explicit) tasks = tasks.filter((t) => t.project === explicit);
		const toOpt = (t: Task): ParentOption => ({ key: t.key, title: plainTitle(t.title), project: t.project });
		if (!tok.text) {
			const open = tasks.filter((t) => !t.done);
			const first = prefer ? open.filter((t) => t.project === prefer) : open;
			return (first.length ? first : open).slice(0, 20).map(toOpt);
		}
		const fuzzy = prepareFuzzySearch(norm(tok.text));
		const scored: { t: Task; score: number }[] = [];
		for (const t of tasks) {
			const r = fuzzy(norm(plainTitle(t.title)));
			if (r) scored.push({ t, score: r.score });
		}
		scored.sort((a, b) => Number(b.t.project === prefer) - Number(a.t.project === prefer) || Number(a.t.done) - Number(b.t.done) || b.score - a.score || plainTitle(a.t.title).localeCompare(plainTitle(b.t.title)));
		return scored.slice(0, 20).map((x) => toOpt(x.t));
	}

	renderSuggestion(item: ParentOption, el: HTMLElement): void {
		el.createDiv({ cls: "suggestion-title", text: item.title });
		el.createDiv({ cls: "suggestion-note", text: item.project ?? t("task.inbox") });
	}

	selectSuggestion(item: ParentOption): void {
		const tok = this.token();
		if (!tok) return;
		const caret = this.el.selectionStart ?? this.el.value.length;
		const r = applyParent(this.el.value, caret, tok, item.title);
		this.el.value = r.value;
		this.el.setSelectionRange(r.caret, r.caret);
		this.selectedAt = Date.now();
		this.onPick(item.key);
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

/** Attach `/task` autocomplete. Never throws; returns a `busy()` probe for Enter handlers. */
export function attachParentSuggest(
	plugin: ObdoistPlugin,
	el: HTMLInputElement | HTMLTextAreaElement,
	prefer: () => string | undefined,
	onPick: (key: string) => void,
): { busy(): boolean } {
	try {
		return new ParentSuggest(plugin, el, prefer, onPick);
	} catch (e) {
		console.warn("[obdoist] parent suggestions unavailable", e);
		return { busy: () => false };
	}
}
