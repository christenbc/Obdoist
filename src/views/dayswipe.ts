/**
 * Horizontal wheel / trackpad scroll as a live drag through the days, like the Calendar app on macOS.
 * The offset (in days, fractions included) follows the fingers from the first event, inertia included;
 * once the events stop for a moment the gesture is over and `settle` gets the final offset to snap from.
 */
export interface DaySwipeOptions {
	/** Width of one day in px. 0 while the grid is not laid out: the events are then ignored. */
	width: () => number;
	/** The offset changed: draw it. */
	move: (days: number) => void;
	/** The gesture is over: animate from `days` to a whole day, then call `reset`. */
	settle: (days: number) => void;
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
	/** Back to rest, after the grid was redrawn on the new day. */
	reset(): void;
}

export function createDaySwipe(o: DaySwipeOptions): DaySwipe {
	const idleMs = o.idleMs ?? 110;
	let last = -Infinity;
	let phase: "idle" | "drag" | "vertical" = "idle";
	let timer: ReturnType<typeof setTimeout> | undefined;

	const end = () => {
		timer = undefined;
		phase = "idle";
		self.settling = true;
		o.settle(self.offset);
	};

	const self: DaySwipe = {
		offset: 0,
		settling: false,
		reset() {
			if (timer !== undefined) clearTimeout(timer);
			timer = undefined;
			phase = "idle";
			self.settling = false;
			self.offset = 0;
		},
		handle(dx, dy, now) {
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
			if (timer !== undefined) clearTimeout(timer);
			timer = setTimeout(end, idleMs);
			return true;
		},
	};
	return self;
}
