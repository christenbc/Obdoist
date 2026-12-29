import { Component, Platform, SuggestModal, setIcon } from "obsidian";
import { today } from "../dates";
import { searchTasks } from "../filters";
import { t } from "../i18n";
import { appendHighlighted, renderInline } from "../inline";
import type ObdoistPlugin from "../main";
import type { Task } from "../model";
import { plainTitle } from "../parentmatch";
import { matchRanges, searchWords } from "../query";
import { DEFAULT_VIEW } from "../settings";
import { taskDate } from "../taskdates";
import { openTaskSource } from "./openSource";
import { TaskDetailModal } from "./TaskDetail";
import { dateLabel } from "./TaskRow";

/** Spotlight-like search over every task, opened from anywhere in Obsidian. */
export class SearchModal extends SuggestModal<Task> {
	/** holds what the rendered titles register; unloaded with the window */
	private owner = new Component();
	private query = "";

	constructor(private plugin: ObdoistPlugin) {
		super(plugin.app);
		// not .tdt-modal: its card margins and height push the phone's sheet, and its input, off the screen
		this.modalEl.addClass("tdt-search-modal");
		this.setPlaceholder(t("search.ph"));
		this.setInstructions([
			{ command: "↑↓", purpose: t("search.hint.move") },
			{ command: "↵", purpose: t("search.hint.open") },
			{ command: Platform.isMacOS ? "⌘ ↵" : "ctrl ↵", purpose: t("search.hint.note") },
			{ command: "esc", purpose: t("search.hint.close") },
		]);
		this.scope.register(["Mod"], "Enter", (evt) => {
			this.selectActiveSuggestion(evt);
			return false;
		});
	}

	onOpen(): void {
		this.owner.load();
		// what was typed last time comes back selected: typing replaces it
		const last = this.plugin.lastSearch;
		void super.onOpen();
		this.inputEl.value = last;
		this.inputEl.dispatchEvent(new Event("input"));
		this.inputEl.select();
	}

	onClose(): void {
		this.owner.unload();
		super.onClose();
	}

	getSuggestions(query: string): Task[] | Promise<Task[]> {
		this.query = query.trim();
		this.plugin.lastSearch = query;
		// what shows with no results: what can be typed, or that nothing matched
		this.emptyStateText = t(this.query ? "search.empty" : "search.tip");
		const find = () => searchTasks(this.plugin.index.all, query, DEFAULT_VIEW);
		return this.plugin.index.built ? find() : this.plugin.index.ensureBuilt().then(find);
	}

	renderSuggestion(task: Task, el: HTMLElement): void {
		const q = this.query;
		const has = (s: string) => matchRanges(s, q).length > 0;
		el.addClasses(["tdt-found", `p${task.priority}`]);
		el.toggleClass("is-done", task.done && !task.cancelled);
		el.toggleClass("is-cancelled", task.cancelled);
		setIcon(el.createSpan({ cls: "tdt-found-ico" }), task.cancelled ? "x-circle" : task.done ? "check-circle-2" : "circle");

		const body = el.createDiv({ cls: "tdt-found-body" });
		renderInline(body.createDiv({ cls: "tdt-found-title" }), task.title, this.app, task.path, this.owner, q);

		const meta = body.createDiv({ cls: "tdt-found-meta" });
		const part = (text: string, cls = "") => appendHighlighted(meta.createSpan({ cls }), text, q);
		const date = taskDate(task);
		if (date) meta.createSpan({ cls: !task.done && date < today() ? "is-overdue" : "", text: dateLabel(date, today()) });
		if (task.project) part(task.project);
		if (task.parent) part(`↳ ${plainTitle(task.parent.title)}`);
		for (const label of task.labels) part(`#${label}`);
		// the goal and the description only show when they are why the task is here
		if (task.goal && has(task.goal)) part(task.goal);
		const missing = searchWords(q).filter((w) => !matchRanges(task.title, w).length);
		const line = task.description.find((d) => missing.some((w) => matchRanges(d, w).length));
		if (line) part(line.trim(), "tdt-found-desc");
		if (!meta.childElementCount) meta.remove();
	}

	onChooseSuggestion(task: Task, evt: MouseEvent | KeyboardEvent): void {
		if (evt.metaKey || evt.ctrlKey) void openTaskSource(this.app, task);
		else new TaskDetailModal(this.app, this.plugin, task).open();
	}
}
