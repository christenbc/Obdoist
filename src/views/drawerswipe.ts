import type { Component } from "obsidian";
import { targetElement } from "../dom";

/** Horizontal travel (px) that turns a finger move into a swipe. */
export const SWIPE_MIN = 48;
/** The move must be at least this many times wider than tall, so vertical scrolling never counts. */
export const SWIPE_RATIO = 1.8;

export type SwipeDir = "left" | "right" | null;

/** Direction of a finger move from its start, or null while it is too short or too diagonal. */
export function swipeDirection(dx: number, dy: number): SwipeDir {
	if (Math.abs(dx) < SWIPE_MIN) return null;
	if (Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO) return null;
	return dx > 0 ? "right" : "left";
}

/** A swipe that starts here would fight with the element itself (typing, text selection, horizontal scrolling). */
function ownsHorizontalGesture(el: HTMLElement): boolean {
	// the calendar's time grid pages through the days with a sideways swipe
	return !!el.closest("input, textarea, select, [contenteditable='true'], .cm-editor, .tdt-tg-x");
}

/** Nearest ancestor (up to `root`) that scrolls horizontally. */
function horizontalScroller(el: HTMLElement | null, root: HTMLElement): HTMLElement | null {
	for (let p = el; p && p !== root; p = p.parentElement) {
		if (p.scrollWidth <= p.clientWidth + 1) continue;
		if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) return p;
	}
	return null;
}

/**
 * Keep the finger moves that start in `el` away from the sideways swipes above it: the Obdoist drawer
 * and Obsidian's own sidebars. For areas that are panned or scrolled with a finger. `el`'s own handlers still run.
 */
export function ownTouches(owner: Component, el: HTMLElement): void {
	const stop = (e: TouchEvent) => e.stopPropagation();
	owner.registerDomEvent(el, "touchstart", stop, { passive: true });
	owner.registerDomEvent(el, "touchmove", stop, { passive: true });
}

export interface DrawerSwipeHost {
	root: HTMLElement;
	/** only the compact (phone) layout has a drawer */
	enabled(): boolean;
	isOpen(): boolean;
	setOpen(open: boolean): void;
	listen<K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, cb: (e: HTMLElementEventMap[K]) => void, options?: boolean | AddEventListenerOptions): void;
}

/**
 * Swipe right opens the Obdoist drawer, swipe left closes it.
 *
 * The listeners sit on the view root in the bubble phase and stop the touch events there, so
 * Obsidian's own handler higher up (the one that slides in the vault sidebar) never sees the gesture.
 * Closed drawer: only moves to the right are stopped, a swipe left still reaches Obsidian.
 * Open drawer: the whole gesture is ours.
 * Row drag, selection and the editors run first because they are deeper in the tree.
 */
export function enableDrawerSwipe(host: DrawerSwipeHost): void {
	const { root } = host;
	let start: { x: number; y: number; wasOpen: boolean } | null = null;
	let done = false;

	host.listen(root, "touchstart", (e) => {
		start = null;
		done = false;
		if (!host.enabled() || e.touches.length !== 1) return;
		const target = targetElement(e.target);
		if (!target || ownsHorizontalGesture(target)) return;
		if (horizontalScroller(target, root)) return;
		const t = e.touches[0];
		const wasOpen = host.isOpen();
		start = { x: t.clientX, y: t.clientY, wasOpen };
		if (wasOpen) e.stopPropagation();
	}, { passive: true });

	host.listen(root, "touchmove", (e) => {
		if (!start) return;
		// a long-press drag already claimed the finger
		if (e.defaultPrevented || e.touches.length !== 1) {
			start = null;
			return;
		}
		const t = e.touches[0];
		const dx = t.clientX - start.x;
		if (!start.wasOpen && dx <= 0) return;
		e.stopPropagation();
		if (done) return;
		const dir = swipeDirection(dx, t.clientY - start.y);
		if (dir === "right" && !start.wasOpen) host.setOpen(true);
		else if (dir === "left" && start.wasOpen) host.setOpen(false);
		else return;
		done = true;
	}, { passive: false });

	const end = () => {
		start = null;
		done = false;
	};
	host.listen(root, "touchend", end, { passive: true });
	host.listen(root, "touchcancel", end, { passive: true });
}
