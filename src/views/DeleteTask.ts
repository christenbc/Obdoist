import { App, Modal } from "obsidian";
import { t } from "../i18n";

/** A linked note the delete dialog can offer to trash. */
export interface DeleteNoteRef {
	path: string;
	name: string;
	/** tasks outside this deletion that still link the note */
	shared: number;
}

/** The habit of a recurring task the delete dialog can offer to trash with it. */
export interface DeleteHabitRef {
	id: string;
	name: string;
}

/** `null` leaves everything. `notes` lists the linked note paths that also go to the trash, `habits` the habit ids. */
export interface DeleteChoice {
	notes: string[];
	habits: string[];
}

interface DeleteOpts {
	count: number;
	notes: DeleteNoteRef[];
	shared: number;
	habits?: DeleteHabitRef[];
}

/** Label of the confirm button from how many notes are checked. */
export function deleteConfirmLabel(count: number, selected: number, total: number): string {
	const many = count > 1;
	if (selected <= 0) return many ? t("note.delete.tasksOnly") : t("note.delete.taskOnly");
	if (selected >= total) return many ? t("note.delete.withNotes") : t("note.delete.withNote");
	return many ? t("note.delete.checked") : t("note.delete.checkedOne");
}

/** Show the full path when two notes would otherwise look the same. */
function noteLabel(note: DeleteNoteRef, all: DeleteNoteRef[]): string {
	return all.filter((n) => n.name === note.name).length > 1 ? note.path : note.name;
}

/** `null` leaves everything in place. An empty `notes` list deletes only the task lines. */
export function confirmTaskDelete(app: App, opts: DeleteOpts): Promise<DeleteChoice | null> {
	if (!opts.notes.length && !opts.habits?.length) {
		const ok = opts.count > 1 ? window.confirm(t("bulk.delete.confirm", opts.count)) : window.confirm(t("task.delete.confirm"));
		return Promise.resolve(ok ? { notes: [], habits: [] } : null);
	}
	return new Promise((resolve) => {
		new DeleteChoiceModal(app, opts, resolve).open();
	});
}

class DeleteChoiceModal extends Modal {
	private settled = false;

	constructor(
		app: App,
		private opts: DeleteOpts,
		private done: (choice: DeleteChoice | null) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-prompt");
		const many = this.opts.count > 1;
		this.contentEl.createEl("h3", { text: many ? t("note.delete.askMany", this.opts.count) : t("task.delete.confirm") });
		if (this.opts.notes.length > 1) this.renderPicker();
		else if (this.opts.notes.length === 1) this.renderSingle(many);
		else this.renderHabitOnly();
	}

	/** One checkbox per habit that goes with the deleted task; returns the ids still checked. */
	private renderHabits(): () => string[] {
		const habits = this.opts.habits ?? [];
		const picked = new Set(habits.map((h) => h.id));
		if (habits.length) {
			const list = this.contentEl.createDiv({ cls: "tdt-delete-notes" });
			for (const h of habits) {
				const row = list.createEl("label", { cls: "tdt-delete-note" });
				const cb = row.createEl("input", { type: "checkbox" });
				cb.checked = true;
				row.createSpan({ text: t("habit.delete.also", h.name) });
				cb.addEventListener("change", () => {
					if (cb.checked) picked.add(h.id);
					else picked.delete(h.id);
				});
			}
		}
		return () => [...picked];
	}

	/** No linked note, only a habit: delete the task, with or without its habit. */
	private renderHabitOnly(): void {
		const habits = this.renderHabits();
		const footer = this.contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const actions = footer.createDiv({ cls: "tdt-delete-actions" });
		const ok = actions.createEl("button", { cls: "mod-warning", text: t("task.delete"), type: "button" });
		cancel.addEventListener("click", () => this.finish(null));
		ok.addEventListener("click", () => this.finish({ notes: [], habits: habits() }));
	}

	/** One linked note: keep it, or trash it with the task. */
	private renderSingle(many: boolean): void {
		const note = this.opts.notes[0];
		this.contentEl.createEl("p", { text: t("note.delete.one", note.name) });
		this.contentEl.createEl("p", { cls: "tdt-delete-hint", text: t("note.delete.shared") });
		if (this.opts.shared > 0) {
			this.contentEl.createEl("p", {
				cls: "tdt-delete-hint",
				text: this.opts.shared === 1 ? t("note.delete.linked") : t("note.delete.linkedN", this.opts.shared),
			});
		}
		const habits = this.renderHabits();
		const footer = this.contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const actions = footer.createDiv({ cls: "tdt-delete-actions" });
		const only = actions.createEl("button", { text: many ? t("note.delete.tasksOnly") : t("note.delete.taskOnly"), type: "button" });
		const both = actions.createEl("button", { cls: "mod-warning", text: many ? t("note.delete.withNotes") : t("note.delete.withNote"), type: "button" });
		cancel.addEventListener("click", () => this.finish(null));
		only.addEventListener("click", () => this.finish({ notes: [], habits: habits() }));
		both.addEventListener("click", () => this.finish({ notes: [note.path], habits: habits() }));
	}

	/** Several notes: each checkbox chooses whether that note goes to the trash. */
	private renderPicker(): void {
		const notes = this.opts.notes;
		this.contentEl.createEl("p", { cls: "tdt-delete-hint", text: t("note.delete.pick") });
		const picked = new Set(notes.map((n) => n.path));
		const list = this.contentEl.createDiv({ cls: "tdt-delete-notes" });
		const allRow = list.createEl("label", { cls: "tdt-delete-note is-all" });
		const allCb = allRow.createEl("input", { type: "checkbox" });
		allRow.createSpan({ text: t("note.delete.all") });
		const boxes: HTMLInputElement[] = [];
		for (const note of notes) {
			const row = list.createEl("label", { cls: "tdt-delete-note", attr: { title: note.path } });
			const cb = row.createEl("input", { type: "checkbox" });
			cb.checked = true;
			boxes.push(cb);
			const body = row.createDiv({ cls: "tdt-delete-note-body" });
			body.createSpan({ cls: "tdt-delete-note-name", text: noteLabel(note, notes) });
			if (note.shared > 0) {
				body.createSpan({
					cls: "tdt-delete-note-meta",
					text: note.shared === 1 ? t("note.delete.linked") : t("note.delete.linkedThis", note.shared),
				});
			}
			cb.addEventListener("change", () => {
				if (cb.checked) picked.add(note.path);
				else picked.delete(note.path);
				sync();
			});
		}
		allCb.addEventListener("change", () => {
			picked.clear();
			for (let i = 0; i < notes.length; i++) {
				boxes[i].checked = allCb.checked;
				if (allCb.checked) picked.add(notes[i].path);
			}
			sync();
		});
		this.contentEl.createEl("p", { cls: "tdt-delete-hint", text: t("note.delete.shared") });
		const habits = this.renderHabits();
		const footer = this.contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const actions = footer.createDiv({ cls: "tdt-delete-actions" });
		const confirm = actions.createEl("button", { type: "button" });
		const sync = () => {
			const n = picked.size;
			confirm.textContent = deleteConfirmLabel(this.opts.count, n, notes.length);
			confirm.classList.toggle("mod-warning", n > 0);
			allCb.checked = n === notes.length;
			allCb.indeterminate = n > 0 && n < notes.length;
		};
		sync();
		cancel.addEventListener("click", () => this.finish(null));
		confirm.addEventListener("click", () => this.finish({ notes: notes.filter((n) => picked.has(n.path)).map((n) => n.path), habits: habits() }));
	}

	private finish(choice: DeleteChoice | null): void {
		this.settled = true;
		this.done(choice);
		this.close();
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.settled) this.done(null);
	}
}
