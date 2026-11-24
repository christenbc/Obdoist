import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDaySwipe } from "../src/views/dayswipe";

function setup(width = 100) {
	const moves: number[] = [];
	const settled: Array<[number, number]> = [];
	let interrupts = 0;
	const swipe = createDaySwipe({
		width: () => width,
		move: (d) => moves.push(d),
		settle: (from, to) => settled.push([from, to]),
		interrupt: () => interrupts++,
		idleMs: 100,
	});
	return { swipe, moves, settled, interrupts: () => interrupts };
}

describe("createDaySwipe", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("follows the fingers from the first event, in fractions of a day", () => {
		const { swipe, moves } = setup();
		expect(swipe.handle(25, 1, 0)).toBe(true);
		expect(swipe.handle(25, 0, 16)).toBe(true);
		expect(moves).toEqual([0.25, 0.5]);
	});

	it("moves backwards with a negative delta", () => {
		const { swipe, moves } = setup();
		swipe.handle(-50, 0, 0);
		expect(moves).toEqual([-0.5]);
	});

	it("settles with the final offset once the events stop", () => {
		const { swipe, settled } = setup();
		swipe.handle(60, 0, 0);
		swipe.handle(60, 0, 16);
		vi.advanceTimersByTime(99);
		expect(settled).toEqual([]);
		vi.advanceTimersByTime(2);
		expect(settled).toEqual([[1.2, 1]]);
	});

	it("keeps going through the inertia, which never pauses", () => {
		const { swipe, settled } = setup();
		for (let i = 0; i < 40; i++) {
			swipe.handle(10, 0, i * 16);
			vi.advanceTimersByTime(16);
		}
		expect(settled).toEqual([]);
	});

	it("goes as far as the swipe does, with no limit", () => {
		const { swipe, moves } = setup(100);
		for (let i = 0; i < 20; i++) swipe.handle(100, 0, i * 16);
		expect(moves[moves.length - 1]).toBe(20);
		for (let i = 0; i < 50; i++) swipe.handle(-100, 0, 400 + i * 16);
		expect(moves[moves.length - 1]).toBe(-30);
	});

	it("leaves vertical scrolling alone, even if it drifts sideways", () => {
		const { swipe, moves } = setup();
		expect(swipe.handle(2, 40, 0)).toBe(false);
		expect(swipe.handle(30, 5, 16)).toBe(false);
		expect(moves).toEqual([]);
	});

	it("starts a horizontal swipe after a vertical scroll ended", () => {
		const { swipe, moves } = setup();
		swipe.handle(0, 40, 0);
		expect(swipe.handle(30, 0, 500)).toBe(true);
		expect(moves).toEqual([0.3]);
	});

	it("resumes from where the snap was when a new swipe interrupts it", () => {
		const { swipe, moves, interrupts } = setup();
		swipe.handle(60, 0, 0);
		vi.advanceTimersByTime(150); // gesture over, snap animating
		expect(swipe.settling).toBe(true);
		swipe.offset = 0.8; // the animation got this far
		expect(swipe.handle(20, 0, 200)).toBe(true);
		expect(interrupts()).toBe(1);
		expect(swipe.settling).toBe(false);
		expect(moves[moves.length - 1]).toBeCloseTo(1.0);
	});

	it("rests at 0 after reset", () => {
		const { swipe, moves } = setup();
		swipe.handle(60, 0, 0);
		vi.advanceTimersByTime(150);
		swipe.reset();
		expect(swipe.offset).toBe(0);
		swipe.handle(10, 0, 1000);
		expect(moves[moves.length - 1]).toBeCloseTo(0.1);
	});

	it("ignores events while the grid has no width", () => {
		const { swipe, moves } = setup(0);
		expect(swipe.handle(30, 0, 0)).toBe(true);
		expect(moves).toEqual([]);
	});

	describe("touch", () => {
		it("follows the finger and lands on the nearest day when it lifts slowly", () => {
			const { swipe, moves, settled } = setup(100);
			swipe.begin();
			swipe.dragBy(30);
			swipe.dragBy(30);
			expect(moves[moves.length - 1]).toBeCloseTo(0.6);
			swipe.release(0);
			expect(settled).toEqual([[0.6000000000000001, 1]].map(([a, b]) => [expect.closeTo(a as number), b]));
		});

		it("carries a flick on to the next day", () => {
			const { swipe, settled } = setup(100);
			swipe.begin();
			swipe.dragBy(20);
			swipe.release(400); // 4 days / s towards the future
			expect(settled[0][1]).toBe(1);
		});

		it("falls back to where it was when a flick goes the other way", () => {
			const { swipe, settled } = setup(100);
			swipe.begin();
			swipe.dragBy(40);
			swipe.release(-500);
			expect(settled[0][1]).toBe(0);
		});

		it("takes over from a snap that is still running", () => {
			const { swipe, interrupts } = setup(100);
			swipe.begin();
			swipe.dragBy(60);
			swipe.release(0);
			swipe.begin();
			expect(interrupts()).toBe(1);
			expect(swipe.settling).toBe(false);
		});

		it("is not disturbed by the wheel while a finger is down", () => {
			const { swipe, moves } = setup(100);
			swipe.begin();
			expect(swipe.handle(50, 0, 0)).toBe(false);
			expect(moves).toEqual([]);
		});
	});
});
