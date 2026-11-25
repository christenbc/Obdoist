import { describe, expect, it } from "vitest";
import {
	PALETTE,
	SAVED_COLOR_LIMIT,
	cleanSavedColors,
	colorAttrs,
	forgetColor,
	isHexColor,
	isNamedColor,
	normalizeColor,
	normalizeHex,
	rememberColor,
	resolveColor,
	toneHex,
} from "../src/colors";

describe("palette", () => {
	it("keeps the original names and adds the wider set", () => {
		const ids = PALETTE.map((p) => p.id);
		expect(ids).toContain("accent");
		expect(ids).toContain("p1");
		expect(ids).toContain("p2");
		expect(ids).toContain("p3");
		expect(ids).toContain("gray");
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids.length).toBeGreaterThanOrEqual(14);
		expect(ids.length).toBeLessThanOrEqual(18);
	});
	it("gives every fixed tone two distinct hexes", () => {
		const hexes = PALETTE.flatMap((p) => [p.light, p.dark]).filter(Boolean);
		expect(new Set(hexes).size).toBe(hexes.length);
		for (const hex of hexes) expect(isHexColor(hex)).toBe(true);
		expect(toneHex("berry", false)).toBe("#c42b6a");
		expect(toneHex("berry", true)).toBe("#e85a94");
		expect(toneHex("accent", false)).toBeUndefined();
		expect(toneHex("nope", true)).toBeUndefined();
	});
});

describe("normalizeColor", () => {
	it("accepts a palette name in any case and a short or full hex", () => {
		expect(isNamedColor("berry")).toBe(true);
		expect(isNamedColor("P1")).toBe(false);
		expect(isHexColor("#abc")).toBe(true);
		expect(isHexColor("#aabbcc")).toBe(true);
		expect(isHexColor("#abcd")).toBe(false);
		expect(normalizeHex("#ABC")).toBe("#aabbcc");
		expect(normalizeHex("#AABBCC")).toBe("#aabbcc");
		expect(normalizeHex("red")).toBeUndefined();
		expect(normalizeColor(" Berry ")).toBe("berry");
		expect(normalizeColor("#abc")).toBe("#aabbcc");
		expect(normalizeColor("#e5527a")).toBe("#e5527a");
		expect(normalizeColor("tomato")).toBeUndefined();
		expect(normalizeColor("")).toBeUndefined();
		expect(normalizeColor(undefined)).toBeUndefined();
	});
	it("resolves a name to its variable and a hex to itself", () => {
		expect(resolveColor("p1")).toBe("var(--tdt-p1)");
		expect(resolveColor("gray")).toBe("var(--text-faint)");
		expect(resolveColor("accent")).toBe("var(--tdt-accent)");
		expect(resolveColor("berry")).toBe("var(--tdt-c-berry)");
		expect(resolveColor("#abc")).toBe("#aabbcc");
		expect(resolveColor("tomato")).toBeUndefined();
		expect(colorAttrs("accent")).toEqual({ cls: "tdt-fcolor-accent", style: "" });
		expect(colorAttrs("berry")).toEqual({ cls: "tdt-fcolor-berry", style: "" });
		expect(colorAttrs("#abc")).toEqual({ cls: "tdt-fcolor-custom", style: "--tdt-fc: #aabbcc" });
		expect(colorAttrs(undefined)).toEqual({ cls: "", style: "" });
		expect(colorAttrs("tomato")).toEqual({ cls: "", style: "" });
	});
});

describe("saved colors", () => {
	it("keeps valid hexes, newest first, without duplicates, capped", () => {
		expect(cleanSavedColors(["#ABC", "nope", "#aabbcc", "#112233", 3])).toEqual(["#aabbcc", "#112233"]);
		expect(cleanSavedColors(null)).toEqual([]);
		const many = Array.from({ length: 30 }, (_, i) => `#${i.toString(16).padStart(6, "0")}`);
		expect(cleanSavedColors(many)).toHaveLength(SAVED_COLOR_LIMIT);
		const saved = ["#112233", "#aabbcc"];
		expect(rememberColor(saved, "#ff0000")).toEqual(["#ff0000", "#112233", "#aabbcc"]);
		expect(rememberColor(saved, "#AABBCC")).toEqual(["#aabbcc", "#112233"]);
		expect(rememberColor(saved, "#112233")).toBe(saved);
		expect(rememberColor(saved, "nope")).toBe(saved);
		expect(forgetColor(["#112233", "#aabbcc"], "#AABBCC")).toEqual(["#112233"]);
		expect(forgetColor(saved, "#ffffff")).toBe(saved);
		const capped = rememberColor(cleanSavedColors(many), "#ffffff");
		expect(capped).toHaveLength(SAVED_COLOR_LIMIT);
		expect(capped[0]).toBe("#ffffff");
	});
});
