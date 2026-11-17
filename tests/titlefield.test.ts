import { describe, expect, it } from "vitest";
import { collapseNewlines } from "../src/views/titlefield";

describe("collapseNewlines", () => {
	it("leaves a single line untouched", () => {
		expect(collapseNewlines("llamar a Ana", 6)).toEqual({ value: "llamar a Ana", caret: 6 });
	});
	it("turns line breaks into a space and keeps the caret", () => {
		expect(collapseNewlines("una\ndos", 7)).toEqual({ value: "una dos", caret: 7 });
		expect(collapseNewlines("una\ndos", 4)).toEqual({ value: "una dos", caret: 4 });
		expect(collapseNewlines("una\r\ndos", 4)).toEqual({ value: "una dos", caret: 4 });
		expect(collapseNewlines("a\n\nb", 3)).toEqual({ value: "a b", caret: 2 });
	});
});
