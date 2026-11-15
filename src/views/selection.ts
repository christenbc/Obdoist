import type { Task } from "../model";

/**
 * Tasks selected for a bulk edit, kept per view.
 *
 * `Task.key` is `path:line` and the index rebuilds every Task on each change, so
 * a selection cannot hold Task objects or keys: it holds a stable id (path + the
 * task's own text) and is resolved against the current index when it is used.
 * Two tasks with exactly the same text in one note share an id (they select together).
 */
export class Selection {
	private ids = new Set<string>();
	/** last row clicked: Shift-click selects the range from it */
	private anchor: string | null = null;
	/** selection mode entered on purpose (button, menu); stays on with nothing selected */
	active = false;

	static id(task: Pick<Task, "path" | "titleRaw">): string {
		return `${task.path}␟${task.titleRaw}`;
	}

	get size(): number {
		return this.ids.size;
	}

	/** rows show their selection boxes */
	get selecting(): boolean {
		return this.active || this.ids.size > 0;
	}

	has(task: Pick<Task, "path" | "titleRaw">): boolean {
		return this.ids.has(Selection.id(task));
	}

	hasId(id: string): boolean {
		return this.ids.has(id);
	}

	toggle(task: Pick<Task, "path" | "titleRaw">): void {
		const id = Selection.id(task);
		if (!this.ids.delete(id)) this.ids.add(id);
		this.anchor = id;
	}

	/** Select every id between the anchor and `id` (inclusive) in the order the rows are shown. */
	range(id: string, ordered: string[]): void {
		const to = ordered.indexOf(id);
		const from = this.anchor === null ? -1 : ordered.indexOf(this.anchor);
		if (to < 0 || from < 0) {
			this.ids.add(id);
		} else {
			const [a, b] = from <= to ? [from, to] : [to, from];
			for (let i = a; i <= b; i++) this.ids.add(ordered[i]);
		}
		this.anchor = id;
	}

	addIds(ids: string[]): void {
		for (const id of ids) this.ids.add(id);
	}

	clear(): void {
		this.ids.clear();
		this.anchor = null;
		this.active = false;
	}

	/** The selected tasks that still exist in `all` (index order). */
	resolve(all: Task[]): Task[] {
		return all.filter((x) => this.ids.has(Selection.id(x)));
	}

	/** Forget ids whose task no longer exists (moved, deleted, renamed). */
	prune(all: Task[]): void {
		if (!this.ids.size) return;
		const alive = new Set(all.map((x) => Selection.id(x)));
		for (const id of [...this.ids]) if (!alive.has(id)) this.ids.delete(id);
		if (this.anchor !== null && !alive.has(this.anchor)) this.anchor = null;
	}
}
