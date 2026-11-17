/**
 * Task names are one markdown line. The field still wraps and grows so a long
 * name stays fully visible in the create and edit dialogs.
 */

/** Collapse line breaks into spaces and keep the caret on the same character. */
export function collapseNewlines(value: string, caret: number): { value: string; caret: number } {
	if (!/[\r\n]/.test(value)) return { value, caret };
	return {
		value: value.replace(/[\r\n]+/g, " "),
		caret: value.slice(0, caret).replace(/[\r\n]+/g, " ").length,
	};
}

/** Size a textarea to its wrapped text. */
export function autosizeTextarea(el: HTMLTextAreaElement): void {
	if (!el.isConnected || el.clientWidth === 0) return;
	el.style.height = "auto";
	el.style.height = `${el.scrollHeight}px`;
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
	requestAnimationFrame(grow);

	return () => {
		ro.disconnect();
		el.removeEventListener("beforeinput", onBefore);
		el.removeEventListener("input", onInput);
	};
}
