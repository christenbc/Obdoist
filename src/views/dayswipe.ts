/**
 * Horizontal wheel / trackpad scroll as a live drag through the days, like the Calendar app on macOS.
 * The offset (in days, fractions included) follows the fingers from the first event, inertia included;
 * once the events stop for a moment the gesture is over and `settle` gets the final offset to snap from.
 * A finger on a touch screen drives the same offset through `begin` / `dragBy` / `release`.
 */
export interface DaySwipeOptions {
	/** Width of one day in px. 0 while the grid is not laid out: the events are then ignored. */
	width: () => number;
	/** The offset changed: draw it. */
	move: (days: number) => void;
	/** The gesture is over: animate from `from` to the whole day `to`, then call `reset`. */
	settle: (from: number, to: number) => void;
	/** A new swipe began while the snap was still animating: stop it (the offset it reached is in `offset`). */
	interrupt: () => void;
	/** A pause this long (ms) ends the gesture. */
	idleMs?: number;
}

export interface DaySwipe {
	/** Feed one wheel event. True when the swipe claims it, so the caller cancels the default scroll. */
	handle(dx: number, dy: number, now: number): boolean;
	/** Where the grid is, in days from where it was drawn. The snap animation moves it too. */
	offset: number;
	/** The snap animation runs: a horizontal event interrupts it. */
	settling: boolean;
	/** Width of one day in px (0 while the grid is not laid out). */
	width(): number;
	/** A finger took the grid (touch screens): stops a snap that is still animating. */
	begin(): void;
	/** The finger moved `px` towards the future (positive) or the past. */
	dragBy(px: number): void;
	/** The finger lifted, moving at `pxPerSec` towards the future (negative: the past). A flick carries on to the next day. */
	release(pxPerSec: number): void;
	/** Back to rest, after the grid landed on the new day. */
	reset(): void;
}

export function createDaySwipe(o: DaySwipeOptions): DaySwipe {
	const idleMs = o.idleMs ?? 110;
	let last = -Infinity;
	let phase: "idle" | "drag" | "vertical" | "touch" = "idle";
	let timer: number | undefined;

	const end = () => {
		timer = undefined;
		phase = "idle";
		self.settling = true;
		o.settle(self.offset, Math.round(self.offset));
	};

	const self: DaySwipe = {
		offset: 0,
		settling: false,
		reset() {
			if (timer !== undefined) window.clearTimeout(timer);
			timer = undefined;
			phase = "idle";
			self.settling = false;
			self.offset = 0;
		},
		width: () => o.width(),
		begin() {
			if (timer !== undefined) window.clearTimeout(timer);
			timer = undefined;
			if (self.settling) {
				self.settling = false;
				o.interrupt();
			}
			phase = "touch";
		},
		dragBy(px) {
			const w = o.width();
			if (phase !== "touch" || w <= 0) return;
			self.offset += px / w;
			o.move(self.offset);
		},
		release(pxPerSec) {
			if (phase !== "touch") return;
			phase = "idle";
			const w = o.width();
			const from = self.offset;
			const rest = Math.round(from);
			const carried = w > 0 ? Math.round(from + (pxPerSec / w) * 0.18) : rest; // where it would drift in ~0.2 s
			self.settling = true;
			o.settle(from, Math.max(rest - 2, Math.min(rest + 2, carried)) || 0); // (|| 0: no -0)
		},
		handle(dx, dy, now) {
			if (phase === "touch") return false;
			const pause = now - last > idleMs;
			last = now;
			if (phase === "vertical" && pause) phase = "idle";
			if (phase === "vertical") return false;
			if (phase === "idle") {
				// the first events decide: mostly vertical means a normal scroll, which stays untouched
				if (dx === 0 || Math.abs(dx) <= Math.abs(dy)) {
					if (!self.settling) phase = "vertical";
					return false;
				}
				if (self.settling) {
					self.settling = false;
					o.interrupt();
				}
				phase = "drag";
			}
			const w = o.width();
			if (w <= 0) return true;
			self.offset += dx / w;
			o.move(self.offset);
			if (timer !== undefined) window.clearTimeout(timer);
			timer = window.setTimeout(end, idleMs);
			return true;
		},
	};
	return self;
}
