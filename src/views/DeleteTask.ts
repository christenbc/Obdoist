import { App, Modal } from "obsidian";
import { t } from "../i18n";

export type DeleteChoice = "task" | "notes";

/** `null` leaves everything in place. `task` deletes the lines. `notes` also trashes linked notes. */
export function confirmTaskDelete(app: App, opts: { count: number; notes: string[]; shared: number }): Promise<DeleteChoice | null> {
	if (!opts.notes.length) {
		const ok = opts.count > 1 ? window.confirm(t("bulk.delete.confirm", opts.count)) : window.confirm(t("task.delete.confirm"));
		return Promise.resolve(ok ? "task" : null);
	}
	return new Promise((resolve) => {
		new DeleteChoiceModal(app, opts, resolve).open();
	});
}

class DeleteChoiceModal extends Modal {
	private settled = false;

	constructor(
		app: App,
		private opts: { count: number; notes: string[]; shared: number },
		private done: (choice: DeleteChoice | null) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-prompt");
		const many = this.opts.count > 1;
		this.contentEl.createEl("h3", { text: many ? t("note.delete.askMany", this.opts.count) : t("task.delete.confirm") });
		const notes = this.opts.notes;
		this.contentEl.createEl("p", { text: notes.length === 1 ? t("note.delete.one", notes[0]) : t("note.delete.many", notes.length) });
		this.contentEl.createEl("p", { cls: "tdt-delete-hint", text: t("note.delete.shared") });
		if (this.opts.shared > 0) {
			this.contentEl.createEl("p", {
				cls: "tdt-delete-hint",
				text: this.opts.shared === 1 ? t("note.delete.linked") : t("note.delete.linkedN", this.opts.shared),
			});
		}
		const footer = this.contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const actions = footer.createDiv({ cls: "tdt-delete-actions" });
		const only = actions.createEl("button", { text: many ? t("note.delete.tasksOnly") : t("note.delete.taskOnly"), type: "button" });
		const both = actions.createEl("button", { cls: "mod-warning", text: many ? t("note.delete.withNotes") : t("note.delete.withNote"), type: "button" });
		const pick = (choice: DeleteChoice | null) => {
			this.settled = true;
			this.done(choice);
			this.close();
		};
		cancel.addEventListener("click", () => pick(null));
		only.addEventListener("click", () => pick("task"));
		both.addEventListener("click", () => pick("notes"));
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.settled) this.done(null);
	}
}
