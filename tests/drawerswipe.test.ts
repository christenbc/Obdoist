import { describe, expect, it } from "vitest";
import { swipeDirection } from "../src/views/drawerswipe";

describe("swipeDirection", () => {
	it("recognises a clear horizontal swipe", () => {
		expect(swipeDirection(80, 5)).toBe("right");
		expect(swipeDirection(-80, -10)).toBe("left");
	});
	it("ignores short moves", () => {
		expect(swipeDirection(20, 0)).toBeNull();
	});
	it("ignores vertical and diagonal moves", () => {
		expect(swipeDirection(60, 80)).toBeNull();
		expect(swipeDirection(60, 40)).toBeNull();
	});
});
