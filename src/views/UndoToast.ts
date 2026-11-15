import { Notice } from "obsidian";
import { t } from "../i18n";

let current: Notice | null = null;

/** Hide the toast of the last action (it is being undone, or a newer one replaces it). */
export function hideUndoToast(): void {
	current?.hide();
	current = null;
}

/**
 * "<what happened> · Undo": a toast after every change. Only one at a time, the
 * newest; the older actions stay undoable from the command palette.
 */
export function showUndoToast(label: string, onUndo: () => void): void {
	hideUndoToast();
	const frag = document.createDocumentFragment();
	const box = frag.createDiv({ cls: "tdt-toast" });
	box.createSpan({ cls: "tdt-toast-text", text: label });
	const btn = box.createEl("button", { cls: "tdt-toast-undo", text: t("undo"), attr: { type: "button" } });
	const notice = new Notice(frag, 7000);
	btn.addEventListener("click", (e) => {
		e.stopPropagation();
		hideUndoToast();
		onUndo();
	});
	current = notice;
}
