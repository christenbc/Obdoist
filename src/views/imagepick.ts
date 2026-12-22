import { Notice } from "obsidian";
import { t } from "../i18n";
import { filesFromPlan, pastedFileName, planPaste } from "../pastefiles";
import type { PendingFile } from "../tasknotes";

/** The image files an avatar or a cover can show. */
export const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif)$/i;
/** Named one by one: asked for these, an iPhone converts its HEIC photos to JPEG. */
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp,image/svg+xml,image/avif";

/** The first usable image of a list, or a notice saying which formats are. */
function firstImage(files: File[]): File | undefined {
	const hit = files.find((f) => IMAGE.test(pastedFileName(f)));
	if (!hit) new Notice(t("image.unsupported"));
	return hit;
}

/** Ask the device for one image: a file on a computer, the photo library or the camera on a phone. */
export function uploadImage(doc: Document, onPick: (file: File) => void): void {
	// one hidden input, reused, so cancelling leaves nothing behind
	let input = doc.body.querySelector<HTMLInputElement>("input.tdt-image-pick");
	if (!input) {
		input = doc.createElement("input");
		input.type = "file";
		input.accept = ACCEPT;
		input.className = "tdt-file-pick tdt-image-pick";
		doc.body.append(input);
	}
	const field = input;
	field.value = "";
	field.onchange = () => {
		const files = Array.from(field.files ?? []);
		field.value = "";
		const file = files.length ? firstImage(files) : undefined;
		if (file) onPick(file);
	};
	field.click();
}

/** An image pasted anywhere in the dialog is taken; text goes to the field that has focus. Call the result on close. */
export function watchImagePaste(host: HTMLElement, onPick: (file: File) => void): () => void {
	let alive = true;
	const onPaste = (e: ClipboardEvent) => {
		const plan = planPaste(e.clipboardData);
		if (!plan) return;
		e.preventDefault();
		e.stopPropagation();
		void filesFromPlan(plan).then((files) => {
			const file = alive ? firstImage(files) : undefined;
			if (file) onPick(file);
		});
	};
	host.addEventListener("paste", onPaste, true);
	return () => {
		alive = false;
		host.removeEventListener("paste", onPaste, true);
	};
}

/** An image chosen in a dialog and not written yet: it is copied into the vault on save. */
export class PendingImage {
	private file: File | null = null;
	private objectUrl = "";

	get name(): string | undefined {
		return this.file ? pastedFileName(this.file) : undefined;
	}

	/** For an `<img>` while the dialog is open. */
	get url(): string | undefined {
		return this.objectUrl || undefined;
	}

	set(file: File | null): void {
		if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
		this.file = file;
		this.objectUrl = file ? URL.createObjectURL(file) : "";
	}

	async read(): Promise<PendingFile | undefined> {
		return this.file ? { name: pastedFileName(this.file), data: await this.file.arrayBuffer() } : undefined;
	}
}
