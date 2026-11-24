import { App, FuzzySuggestModal } from "obsidian";
import { plainTitle } from "../parentmatch";
import type { Task } from "../model";

/** Fuzzy list of tasks: dependencies pick the task they wait on or block. */
export class TaskPicker extends FuzzySuggestModal<Task> {
	constructor(app: App, private items: Task[], placeholder: string, private onPick: (t: Task) => void) {
		super(app);
		this.setPlaceholder(placeholder);
	}
	getItems(): Task[] {
		return this.items;
	}
	getItemText(x: Task): string {
		return `${plainTitle(x.title)}${x.project ? `  ·  ${x.project}` : ""}`;
	}
	onChooseItem(x: Task): void {
		this.onPick(x);
	}
}
