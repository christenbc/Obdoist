/**
 * Touch drag & drop for task rows. Native HTML5 drag does not work reliably on
 * phones (and its long-press collides with the context menu), so on touch a
 * long press picks the row up and a finger moves it. The drag is replayed as
 * synthetic `dragstart` / `dragover` / `dragleave` / `drop` / `dragend` events
 * on the element under the finger, so the same handlers that serve the mouse
 * (nest onto a task, move to a section or column, promote to top level) serve touch.
 */

const LONG_PRESS_MS = 350;
const MOVE_TOLERANCE = 10;
const EDGE = 64;

/** Minimal stand-in for DataTransfer (the handlers only use types/getData/setData). */
class FakeTransfer {
	private data = new Map<string, string>();
	effectAllowed = "move";
	dropEffect = "move";
	get types(): string[] {
		return [...this.data.keys()];
	}
	setData(type: string, value: string): void {
		this.data.set(type, value);
	}
	getData(type: string): string {
		return this.data.get(type) ?? "";
	}
	setDragImage(): void {}
}

function fire(el: Element, type: string, dt: FakeTransfer, x: number, y: number, related: Element | null = null): boolean {
	const ev = new Event(type, { bubbles: true, cancelable: true });
	Object.defineProperties(ev, {
		dataTransfer: { value: dt },
		clientX: { value: x },
		clientY: { value: y },
		relatedTarget: { value: related },
	});
	el.dispatchEvent(ev);
	return ev.defaultPrevented;
}

function scrollParent(el: HTMLElement | null, axis: "x" | "y"): HTMLElement | null {
	for (let p = el?.parentElement; p; p = p.parentElement) {
		const cs = getComputedStyle(p);
		const overflow = axis === "y" ? cs.overflowY : cs.overflowX;
		const can = axis === "y" ? p.scrollHeight > p.clientHeight + 1 : p.scrollWidth > p.clientWidth + 1;
		if (can && /(auto|scroll)/.test(overflow)) return p;
	}
	return null;
}

/** Time the last touch drag ended: the click that follows a drop must not open the task. */
let lastEnd = 0;
export const touchDragJustEnded = (): boolean => Date.now() - lastEnd < 450;

/** What the caller must provide: the row, and a way to add listeners that are cleaned up with the view. */
export interface TouchDragHost {
	row: HTMLElement;
	/** the row's last pointer was a finger (so the long press must not open the menu) */
	listen<K extends keyof HTMLElementEventMap>(type: K, cb: (e: HTMLElementEventMap[K]) => void, options?: boolean | AddEventListenerOptions): void;
}

export function enableTouchDrag(host: TouchDragHost): { lastWasTouch(): boolean } {
	const { row } = host;
	let lastType = "mouse";
	let timer = 0;
	let start: { x: number; y: number; id: number } | null = null;
	let active = false;
	let dt: FakeTransfer | null = null;
	let ghost: HTMLElement | null = null;
	let target: Element | null = null;
	let accepted = false;
	let pos = { x: 0, y: 0 };
	let raf = 0;
	let grab = { x: 0, y: 0 };

	const cancelPending = () => {
		window.clearTimeout(timer);
		start = null;
	};

	const underFinger = (): Element | null => document.elementFromPoint(pos.x, pos.y);

	const moveGhost = () => {
		if (ghost) ghost.style.transform = `translate(${pos.x - grab.x}px, ${pos.y - grab.y}px)`;
	};

	const hover = () => {
		if (!dt) return;
		const el = underFinger();
		if (el !== target) {
			if (target) fire(target, "dragleave", dt, pos.x, pos.y, el);
			target = el;
		}
		accepted = el ? fire(el, "dragover", dt, pos.x, pos.y) : false;
		ghost?.toggleClass("is-rejected", !accepted);
	};

	/** Scroll the list (or the board) while the finger is near its edge. */
	const autoscroll = () => {
		if (!active) return;
		const v = scrollParent(row, "y");
		const h = scrollParent(row, "x");
		let moved = false;
		if (v) {
			const r = v.getBoundingClientRect();
			const dy = pos.y < r.top + EDGE ? -((r.top + EDGE - pos.y) / EDGE) : pos.y > r.bottom - EDGE ? (pos.y - (r.bottom - EDGE)) / EDGE : 0;
			if (dy) {
				v.scrollTop += Math.round(dy * 14);
				moved = true;
			}
		}
		if (h) {
			const r = h.getBoundingClientRect();
			const dx = pos.x < r.left + EDGE ? -((r.left + EDGE - pos.x) / EDGE) : pos.x > r.right - EDGE ? (pos.x - (r.right - EDGE)) / EDGE : 0;
			if (dx) {
				h.scrollLeft += Math.round(dx * 14);
				moved = true;
			}
		}
		if (moved) hover();
		raf = requestAnimationFrame(autoscroll);
	};

	const begin = () => {
		if (!start) return;
		active = true;
		dt = new FakeTransfer();
		pos = { x: start.x, y: start.y };
		const rect = row.getBoundingClientRect();
		grab = { x: start.x - rect.left, y: start.y - rect.top };
		ghost = row.cloneNode(true) as HTMLElement;
		ghost.addClass("tdt-drag-ghost");
		ghost.removeClass("is-dragging");
		ghost.style.width = `${rect.width}px`;
		ghost.style.left = "0";
		ghost.style.top = "0";
		row.ownerDocument.body.appendChild(ghost);
		moveGhost();
		try {
			row.setPointerCapture(start.id);
		} catch {
			// capture is best effort
		}
		navigator.vibrate?.(15);
		fire(row, "dragstart", dt, pos.x, pos.y);
		hover();
		raf = requestAnimationFrame(autoscroll);
	};

	const finish = (drop: boolean) => {
		cancelPending();
		if (!active || !dt) return;
		active = false;
		cancelAnimationFrame(raf);
		const t = target;
		if (t) {
			if (drop && accepted) fire(t, "drop", dt, pos.x, pos.y);
			else fire(t, "dragleave", dt, pos.x, pos.y, null);
		}
		fire(row, "dragend", dt, pos.x, pos.y);
		ghost?.remove();
		ghost = null;
		target = null;
		dt = null;
		lastEnd = Date.now();
	};

	host.listen("pointerdown", (e) => {
		lastType = e.pointerType;
		if (e.pointerType !== "touch") {
			row.draggable = true;
			return;
		}
		// no native drag for fingers: the long press is ours
		row.draggable = false;
		const t = e.target as HTMLElement;
		if (t.closest("button, a, input, textarea, select, .tdt-avatar")) return;
		start = { x: e.clientX, y: e.clientY, id: e.pointerId };
		timer = window.setTimeout(begin, LONG_PRESS_MS);
	});
	host.listen("pointermove", (e) => {
		if (e.pointerType !== "touch") return;
		if (active) {
			pos = { x: e.clientX, y: e.clientY };
			moveGhost();
			hover();
		} else if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > MOVE_TOLERANCE) cancelPending();
	});
	host.listen("pointerup", () => finish(true));
	host.listen("pointercancel", () => finish(false));
	// once picked up, the finger must not scroll the page (needs a non-passive listener registered up front)
	host.listen(
		"touchmove",
		(e) => {
			if (active && e.cancelable) e.preventDefault();
		},
		{ passive: false },
	);
	return { lastWasTouch: () => lastType === "touch" };
}
