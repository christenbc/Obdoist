import { describe, expect, it } from "vitest";
import { restBands } from "../src/dates";
import { countSetting, hourSetting } from "../src/settings";

describe("rest hours", () => {
	it("shades a same-day window", () => {
		expect(restBands(13, 15)).toEqual([{ start: 13 * 60, end: 15 * 60 }]);
	});

	it("splits a window that crosses midnight", () => {
		expect(restBands(22, 8)).toEqual([
			{ start: 0, end: 8 * 60 },
			{ start: 22 * 60, end: 24 * 60 },
		]);
	});

	it("shades until midnight when the end is 00:00", () => {
		expect(restBands(22, 0)).toEqual([{ start: 22 * 60, end: 24 * 60 }]);
	});

	it("shades nothing when the hours match or are invalid", () => {
		expect(restBands(8, 8)).toEqual([]);
		expect(restBands(24, 8)).toEqual([]);
		expect(restBands(1.5, 8)).toEqual([]);
	});

	it("keeps a saved hour and falls back otherwise", () => {
		expect(hourSetting(22, 8)).toBe(22);
		expect(hourSetting("7", 8)).toBe(7);
		expect(hourSetting(24, 8)).toBe(8);
		expect(hourSetting(undefined, 22)).toBe(22);
	});
});

describe("all-day limit", () => {
	it("keeps a whole count from 0 to 99", () => {
		expect(countSetting(3, 3)).toBe(3);
		expect(countSetting("0", 3)).toBe(0);
		expect(countSetting(99, 3)).toBe(99);
		expect(countSetting(100, 3)).toBe(3);
		expect(countSetting(-1, 3)).toBe(3);
		expect(countSetting(1.5, 3)).toBe(3);
		expect(countSetting(undefined, 3)).toBe(3);
		expect(countSetting("", 3)).toBe(3);
	});
});
