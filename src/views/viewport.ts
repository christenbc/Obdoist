import type { Modal } from "obsidian";

/**
 * Keeps a modal inside the part of the screen the on-screen keyboard leaves
 * visible (iOS does not shrink the page; Android may), and scrolls the field
 * being edited into view. Returns a function that undoes it.
 */
export function fitModalToViewport(modal: Modal): () => void {
	const vv = window.visualViewport;
	const container = modal.containerEl;
	const modalEl = modal.modalEl;

	const update = () => {
		if (!vv) return;
		container.style.top = `${vv.offsetTop}px`;
		container.style.height = `${vv.height}px`;
		modalEl.style.setProperty("--tdt-vvh", `${vv.height}px`);
	};
	const reveal = (e: FocusEvent) => {
		const el = e.target;
		if (!(el instanceof HTMLElement) || !modal.contentEl.contains(el)) return;
		if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
		// wait for the keyboard to finish opening
		window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
	};
	const scrollFocused = () => {
		const el = document.activeElement;
		if (el?.instanceOf(HTMLElement) && modal.contentEl.contains(el) && /^(INPUT|TEXTAREA)$/.test(el.tagName)) el.scrollIntoView({ block: "nearest" });
	};

	update();
	vv?.addEventListener("resize", update);
	vv?.addEventListener("scroll", update);
	vv?.addEventListener("resize", scrollFocused);
	modal.contentEl.addEventListener("focusin", reveal);
	return () => {
		vv?.removeEventListener("resize", update);
		vv?.removeEventListener("scroll", update);
		vv?.removeEventListener("resize", scrollFocused);
		modal.contentEl.removeEventListener("focusin", reveal);
		container.style.removeProperty("top");
		container.style.removeProperty("height");
		modalEl.style.removeProperty("--tdt-vvh");
	};
}
