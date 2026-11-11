/**
 * Mobile: keep a dialog usable while the on-screen keyboard is open.
 *
 * The keyboard covers the bottom of the page without resizing it (iOS) or
 * resizes it unpredictably (Android), so fields behind it become unreachable.
 * We track the visual viewport (the area actually visible), expose it as CSS
 * variables, and the `.has-keyboard` styles pin the dialog inside that area so
 * its content scrolls and the focused field is brought into view.
 */
export function keyboardAware(modalEl: HTMLElement): void {
	const vv = window.visualViewport;
	if (!vv || !document.body.hasClass("is-mobile")) return;

	const off = () => {
		vv.removeEventListener("resize", apply);
		vv.removeEventListener("scroll", apply);
		modalEl.removeEventListener("focusin", reveal);
	};
	const apply = () => {
		if (!modalEl.isConnected) return off(); // the dialog was closed
		const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
		modalEl.style.setProperty("--tdt-vvh", `${Math.round(vv.height)}px`);
		modalEl.style.setProperty("--tdt-vvtop", `${Math.round(vv.offsetTop)}px`);
		modalEl.toggleClass("has-keyboard", kb > 80);
	};
	const reveal = (e: FocusEvent) => {
		const el = e.target;
		if (!(el instanceof HTMLElement) || !el.matches("input, textarea, select, [contenteditable='true']")) return;
		// wait for the keyboard animation and the viewport resize
		window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
	};
	vv.addEventListener("resize", apply);
	vv.addEventListener("scroll", apply);
	modalEl.addEventListener("focusin", reveal);
	apply();
}
