import { describe, expect, it } from "vitest";
import { applyTag, currentTagToken, tagsIn } from "../src/tagtoken";

describe("currentTagToken", () => {
	it("finds the tag being typed after a #", () => {
		expect(currentTagToken("Call Ana #wo", 12, true)).toEqual({ start: 9, text: "wo", hasHash: true });
		expect(currentTagToken("#", 1, true)).toEqual({ start: 0, text: "", hasHash: true });
		expect(currentTagToken("a #x #yy", 8, true)).toEqual({ start: 5, text: "yy", hasHash: true });
	});
	it("inline use needs a #; the Labels field does not", () => {
		expect(currentTagToken("Call Ana wo", 11, true)).toBeNull();
		expect(currentTagToken("#work wo", 8, false)).toEqual({ start: 6, text: "wo", hasHash: false });
		expect(currentTagToken("#work ", 6, false)).toBeNull(); // nothing typed yet
		expect(currentTagToken("work,ho", 7, false)).toEqual({ start: 5, text: "ho", hasHash: false });
	});
	it("ignores links and uses only the text before the caret", () => {
		expect(currentTagToken("[[nota#sec", 10, true)).toBeNull();
		expect(currentTagToken("#work and more", 3, true)).toEqual({ start: 0, text: "wo", hasHash: true });
	});
});

describe("tagsIn and applyTag", () => {
	it("lists the other tags already present", () => {
		const tok = currentTagToken("#work #ho", 9, false)!;
		expect(tagsIn("#work #ho", tok)).toEqual(["work"]);
		expect(tagsIn("Work, home #Urgent")).toEqual(["work,", "home", "urgent"].map((x) => x.replace(",", "")));
	});
	it("replaces the token with the chosen tag", () => {
		const v = "Call Ana #wo";
		const tok = currentTagToken(v, v.length, true)!;
		expect(applyTag(v, v.length, tok, "work")).toEqual({ value: "Call Ana #work ", caret: 15 });
		const v2 = "#wo and more";
		const tok2 = currentTagToken(v2, 3, true)!;
		expect(applyTag(v2, 3, tok2, "work")).toEqual({ value: "#work and more", caret: 5 }); // no extra space before an existing one
		const v3 = "#a, ho";
		expect(applyTag(v3, 6, currentTagToken(v3, 6, false)!, "#home").value).toBe("#a, #home ");
	});
});
