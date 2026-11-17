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
	return !!el.closest("input, textarea, select, [contenteditable='true'], .cm-editor");
}

/** Nearest ancestor (up to `root`) that scrolls horizontally. */
function horizontalScroller(el: HTMLElement | null, root: HTMLElement): HTMLElement | null {
	for (let p = el; p && p !== root; p = p.parentElement) {
		if (p.scrollWidth <= p.clientWidth + 1) continue;
		if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) return p;
	}
	return null;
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
 * Swipe right opens the Obdoist drawer. Swipe left is left alone: Obsidian handles it as usual.
 *
 * The listeners sit on the view root in the bubble phase. Once the finger moves to the right, the
 * touchmove events are stopped there, so Obsidian's own handler higher up (the one that slides in
 * the vault sidebar) never sees the drag. Moves to the left, and vertical ones, pass through untouched.
 * Row drag, selection and the editors run first because they are deeper in the tree.
 */
export function enableDrawerSwipe(host: DrawerSwipeHost): void {
	const { root } = host;
	let start: { x: number; y: number } | null = null;
	let opened = false;

	host.listen(root, "touchstart", (e) => {
		start = null;
		opened = false;
		if (!host.enabled() || host.isOpen() || e.touches.length !== 1) return;
		const target = e.target instanceof HTMLElement ? e.target : null;
		if (!target || ownsHorizontalGesture(target)) return;
		if (horizontalScroller(target, root)) return;
		const t = e.touches[0];
		start = { x: t.clientX, y: t.clientY };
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
		if (dx <= 0) return;
		e.stopPropagation();
		if (opened) return;
		if (swipeDirection(dx, t.clientY - start.y) !== "right") return;
		opened = true;
		host.setOpen(true);
	}, { passive: false });

	const end = () => {
		start = null;
		opened = false;
	};
	host.listen(root, "touchend", end, { passive: true });
	host.listen(root, "touchcancel", end, { passive: true });
}
