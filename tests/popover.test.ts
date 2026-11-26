import { describe, expect, it } from "vitest";
import { keyboardCover, popoverFrame, sheetBottom } from "../src/views/Popover";

describe("keyboardCover", () => {
	it("is zero when the visual viewport fills the screen", () => {
		expect(keyboardCover(800, 800, 0)).toBe(0);
	});

	it("is the strip the keyboard hides", () => {
		expect(keyboardCover(800, 500, 0)).toBe(300);
	});

	it("includes a visual viewport that has scrolled", () => {
		expect(keyboardCover(800, 400, 50)).toBe(350);
	});

	it("never goes negative", () => {
		expect(keyboardCover(800, 900, 0)).toBe(0);
		expect(keyboardCover(800, 500.6, 10.2)).toBe(289);
	});
});

describe("popoverFrame", () => {
	it("stays under the anchor when the list fits", () => {
		expect(popoverFrame({ natural: 120, anchorTop: 200, anchorBottom: 232, viewport: 800 })).toEqual({ top: 238, maxHeight: 554 });
	});

	it("opens upward when the list is taller than the gap below", () => {
		const frame = popoverFrame({ natural: 400, anchorTop: 640, anchorBottom: 672, viewport: 800 });
		expect(frame.maxHeight).toBe(626);
		expect(frame.top).toBe(234);
		expect(frame.top + Math.min(400, frame.maxHeight)).toBeLessThanOrEqual(800 - 8);
	});

	it("caps a list to the free gap so the box scrolls instead of leaving the screen", () => {
		const frame = popoverFrame({ natural: 900, anchorTop: 100, anchorBottom: 132, viewport: 800 });
		expect(frame.maxHeight).toBe(640);
		expect(frame.top).toBeGreaterThanOrEqual(8);
		expect(frame.top + frame.maxHeight).toBeLessThanOrEqual(800 - 8);
	});
});

describe("sheetBottom", () => {
	it("keeps Obsidian's keyboard variable when the visual viewport did not shrink", () => {
		expect(sheetBottom(0)).toBe("max(0px, var(--keyboard-height, 0px))");
	});

	it("uses whichever cover is larger", () => {
		expect(sheetBottom(320)).toBe("max(320px, var(--keyboard-height, 0px))");
	});
});
