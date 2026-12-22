import type { App, Component } from "obsidian";
import { t } from "../i18n";
import { ownTouches } from "./drawerswipe";

export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 480;
/** The task list keeps at least this much, however wide the sidebar was made in a bigger window. */
const MAIN_MIN = 360;
const STEP = 16;
/** Per device: the right width depends on the screen, so it does not travel with the vault. */
const STORE = "obdoist-sidebar-width";

/** The width the sidebar can really have in a pane this wide. */
export function clampSidebar(width: number, pane: number): number {
	const max = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, pane - MAIN_MIN));
	return Math.round(Math.min(max, Math.max(SIDEBAR_MIN, width)));
}

/**
 * The edge between the sidebar and the tasks. Drag it (or use the arrow keys) to change the sidebar's width,
 * double-click it to go back to the default. Returns a function that fits the saved width to the pane.
 */
export function enableSidebarResize(app: App, owner: Component, root: HTMLElement, sidebar: HTMLElement): () => void {
	const handle = root.createDiv({
		cls: "tdt-sidebar-resize",
		attr: { role: "separator", tabindex: "0", "aria-orientation": "vertical", "aria-label": t("sidebar.resize"), "aria-valuemin": String(SIDEBAR_MIN) },
	});
	const saved = (): number | null => Number(app.loadLocalStorage(STORE)) || null;
	/** null: the default width of the stylesheet */
	const show = (width: number | null) => {
		const pane = root.clientWidth;
		if (width === null) root.style.removeProperty("--tdt-sidebar-w");
		else root.style.setProperty("--tdt-sidebar-w", `${clampSidebar(width, pane)}px`);
		handle.setAttr("aria-valuemax", String(clampSidebar(SIDEBAR_MAX, pane)));
		handle.setAttr("aria-valuenow", String(Math.round(sidebar.offsetWidth)));
	};
	const keep = (width: number | null) => {
		app.saveLocalStorage(STORE, width === null ? null : String(clampSidebar(width, root.clientWidth)));
		show(saved());
	};

	ownTouches(owner, handle); // a finger on the edge must not slide in Obsidian's own sidebar
	owner.registerDomEvent(handle, "pointerdown", (e) => {
		if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
		e.preventDefault();
		handle.setPointerCapture(e.pointerId);
		handle.addClass("is-active");
		const x0 = e.clientX;
		const w0 = sidebar.offsetWidth;
		const sign = getComputedStyle(root).direction === "rtl" ? -1 : 1;
		let width: number | null = null;
		const onMove = (m: PointerEvent) => {
			const dx = m.clientX - x0;
			if (width === null && Math.abs(dx) < 3) return; // a click, or the first half of a double click
			width = w0 + dx * sign;
			show(width);
		};
		const end = (commit: boolean) => {
			handle.removeEventListener("pointermove", onMove);
			handle.removeEventListener("pointerup", onUp);
			handle.removeEventListener("pointercancel", onCancel);
			handle.removeClass("is-active");
			if (width === null) return;
			if (commit) keep(width);
			else show(saved());
		};
		const onUp = () => end(true);
		const onCancel = () => end(false);
		handle.addEventListener("pointermove", onMove);
		handle.addEventListener("pointerup", onUp);
		handle.addEventListener("pointercancel", onCancel);
	});
	owner.registerDomEvent(handle, "dblclick", () => keep(null));
	owner.registerDomEvent(handle, "keydown", (e) => {
		if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
		e.preventDefault();
		const grow = (e.key === "ArrowRight") !== (getComputedStyle(root).direction === "rtl");
		keep(sidebar.offsetWidth + (grow ? STEP : -STEP));
	});
	return () => show(saved());
}
