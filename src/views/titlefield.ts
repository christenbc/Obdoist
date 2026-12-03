import { targetElement } from "../dom";

/**
 * Task names are one markdown line. The field still wraps and grows so a long
 * name stays fully visible in the create and edit dialogs. While the field is
 * not being edited, a preview shows the same bold, italic, highlight and strike
 * the task row does. Click the preview to edit the markers.
 */

/** Collapse line breaks into spaces and keep the caret on the same character. */
export function collapseNewlines(value: string, caret: number): { value: string; caret: number } {
	if (!/[\r\n]/.test(value)) return { value, caret };
	return {
		value: value.replace(/[\r\n]+/g, " "),
		caret: value.slice(0, caret).replace(/[\r\n]+/g, " ").length,
	};
}

/** The height a textarea needs for its wrapped text, measured while its height is left to the content. */
export function textareaContentHeight(el: HTMLTextAreaElement): number {
	el.addClass("tdt-autosizing");
	const height = el.scrollHeight;
	el.removeClass("tdt-autosizing");
	return height;
}

/** Size a textarea to its wrapped text. */
export function autosizeTextarea(el: HTMLTextAreaElement): void {
	if (!el.isConnected || el.clientWidth === 0) return;
	el.style.height = `${textareaContentHeight(el)}px`;
}

/**
 * Wrap a task-name field, reject real line breaks, and grow with the text.
 * Returns a cleanup for when the field is removed.
 */
export function bindTitleField(el: HTMLTextAreaElement): () => void {
	const grow = () => autosizeTextarea(el);
	const onBefore = (e: InputEvent) => {
		if (e.inputType === "insertLineBreak" || e.inputType === "insertParagraph") e.preventDefault();
	};
	const onInput = () => {
		const next = collapseNewlines(el.value, el.selectionStart ?? el.value.length);
		if (next.value !== el.value) {
			el.value = next.value;
			el.setSelectionRange(next.caret, next.caret);
		}
		grow();
	};
	el.addEventListener("beforeinput", onBefore);
	el.addEventListener("input", onInput);

	let width = -1;
	const ro = new ResizeObserver(() => {
		const w = el.clientWidth;
		if (w === width) return;
		width = w;
		grow();
	});
	ro.observe(el);
	window.requestAnimationFrame(grow);

	return () => {
		ro.disconnect();
		el.removeEventListener("beforeinput", onBefore);
		el.removeEventListener("input", onInput);
	};
}

/**
 * Show `render` over the title until the field is focused. `startInSource` keeps
 * the markers visible at first, for a dialog that focuses the field to type.
 */
export function bindTitlePreview(el: HTMLTextAreaElement, render: (host: HTMLElement, text: string) => void, startInSource = false): () => void {
	const parent = el.parentElement;
	if (!parent) return () => {};
	const field = document.createElement("div");
	field.className = "tdt-title-field";
	parent.insertBefore(field, el);
	field.appendChild(el);
	const preview = document.createElement("div");
	preview.className = "tdt-title-preview";
	preview.setAttribute("aria-hidden", "true");
	field.appendChild(preview);

	let source = startInSource;
	const paint = () => {
		const show = !source && el.value !== "";
		field.classList.toggle("is-source", !show);
		if (!show) return;
		const cs = getComputedStyle(el);
		preview.style.padding = cs.padding;
		preview.style.fontSize = cs.fontSize;
		preview.style.fontWeight = cs.fontWeight;
		preview.style.lineHeight = cs.lineHeight;
		preview.style.fontFamily = cs.fontFamily;
		render(preview, el.value);
	};
	const onFocus = () => {
		source = true;
		paint();
	};
	const onBlur = () => {
		source = false;
		paint();
	};
	const onDown = (ev: MouseEvent) => {
		if (targetElement(ev.target)?.closest("a")) return;
		ev.preventDefault();
		source = true;
		paint();
		el.focus();
		const n = el.value.length;
		el.setSelectionRange(n, n);
	};
	el.addEventListener("focus", onFocus);
	el.addEventListener("blur", onBlur);
	preview.addEventListener("mousedown", onDown);
	let width = -1;
	const ro = new ResizeObserver(() => {
		const w = el.clientWidth;
		if (w === width) return;
		width = w;
		if (!source && el.value) paint();
	});
	ro.observe(el);
	paint();

	return () => {
		ro.disconnect();
		el.removeEventListener("focus", onFocus);
		el.removeEventListener("blur", onBlur);
		preview.removeEventListener("mousedown", onDown);
	};
}
