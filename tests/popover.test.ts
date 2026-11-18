import { describe, expect, it } from "vitest";
import { keyboardCover } from "../src/views/Popover";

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
