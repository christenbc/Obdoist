import { describe, expect, it } from "vitest";
import { applyPath, matchPaths, pathToken, takenPaths } from "../src/pathsuggest";

const paths = ["Obdoist/inbox.md", "Obdoist/notes", "Obdoist/notes/files", "Obdoist/projects", "Other/projects"];

describe("path suggestions", () => {
	it("edits the whole field, or only the comma-separated entry under the caret", () => {
		expect(pathToken("Obdoist/projects/", 4, false)).toEqual({ start: 0, end: "Obdoist/projects/".length, text: "Obdoist/projects" });
		const second = pathToken("Obdoist/notes, Obdoist/ha", 16, true);
		expect(second.text).toBe("Obdoist/ha");
		expect(pathToken("Obdoist/notes, Obdoist/habits", 3, true).text).toBe("Obdoist/notes");
	});

	it("replaces the edited entry and keeps the others", () => {
		const token = pathToken("Obdoist/notes, Obdoist/ha", 20, true);
		expect(applyPath("Obdoist/notes, Obdoist/ha", token, "Obdoist/habits")).toEqual({
			value: "Obdoist/notes, Obdoist/habits",
			caret: "Obdoist/notes, Obdoist/habits".length,
		});
	});

	it("ranks a path prefix ahead of a looser match and skips entries already listed", () => {
		expect(matchPaths(paths, "Obdoist/p")).toEqual(["Obdoist/projects"]);
		expect(matchPaths(paths, "proj")).toEqual(["Other/projects", "Obdoist/projects"]);
		expect(matchPaths(paths, "", new Set(["obdoist/notes"]))).not.toContain("Obdoist/notes");
		const token = pathToken("Obdoist/notes, ", 16, true);
		expect(takenPaths("Obdoist/notes, ", token).has("obdoist/notes")).toBe(true);
	});
});
