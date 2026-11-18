import { Notice } from "obsidian";
import { t } from "../i18n";

let current: Notice | null = null;

/** A button on the next undo toast (for example "Go to Hogar" after a move). */
export interface ToastLink {
	label: string;
	onClick(): void;
}

let nextLink: ToastLink | null = null;

/**
 * Attach `link` to the next undo toast, once. Pass null to drop a link the
 * toast never got to show (the move wrote nothing).
 */
export function setToastLink(link: ToastLink | null): void {
	nextLink = link;
}

/** Hide the toast of the last action (it is being undone, or a newer one replaces it). */
export function hideUndoToast(): void {
	current?.hide();
	current = null;
}

/**
 * "<what happened> · Undo": a toast after every change. Only one at a time, the
 * newest; the older actions stay undoable from the command palette.
 * A link queued with `setToastLink` is shown once, beside Undo.
 */
export function showUndoToast(label: string, onUndo: () => void): void {
	hideUndoToast();
	const link = nextLink;
	nextLink = null;
	const frag = document.createDocumentFragment();
	const box = frag.createDiv({ cls: "tdt-toast" });
	box.createSpan({ cls: "tdt-toast-text", text: label });
	if (link) {
		const go = box.createEl("button", {
			cls: "tdt-toast-go",
			text: link.label,
			attr: { type: "button", title: link.label },
		});
		go.addEventListener("click", (e) => {
			e.stopPropagation();
			link.onClick();
		});
	}
	const btn = box.createEl("button", { cls: "tdt-toast-undo", text: t("undo"), attr: { type: "button" } });
	const notice = new Notice(frag, 7000);
	btn.addEventListener("click", (e) => {
		e.stopPropagation();
		hideUndoToast();
		onUndo();
	});
	current = notice;
}
