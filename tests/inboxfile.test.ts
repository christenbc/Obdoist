import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, followGoalRename, inObdoistFolder, inboxFileOf, safeVaultPath } from "../src/settings";

describe("inboxFileOf", () => {
	it("makes the inbox a markdown note, whatever way it was typed", () => {
		expect(inboxFileOf("Obdoist/inbox")).toBe("Obdoist/inbox.md");
		expect(inboxFileOf("Obdoist/inbox.md")).toBe("Obdoist/inbox.md");
		expect(inboxFileOf("  Obdoist\\inbox  ")).toBe("Obdoist/inbox.md");
		expect(inboxFileOf("Inbox.MD")).toBe("Inbox.MD");
		expect(inboxFileOf("inbox")).toBe("inbox.md");
	});

	it("leaves an empty setting empty", () => {
		expect(inboxFileOf("")).toBe("");
		expect(inboxFileOf("   ")).toBe("");
		expect(inboxFileOf("Obdoist/../secret")).toBe("");
		expect(safeVaultPath("a/../../b")).toBe("");
		expect(safeVaultPath("Obdoist/projects")).toBe("Obdoist/projects");
	});

	it("counts the note as the inbox even when the setting lacks the extension", () => {
		const s = { ...DEFAULT_SETTINGS, inboxFile: "Elsewhere/inbox", projectsFolder: "P", membersFolder: "M", habitsFolder: "H", notesFolder: "N" };
		expect(inObdoistFolder("Elsewhere/inbox.md", s)).toBe(true);
	});
});

describe("followGoalRename", () => {
	it("moves the goal's own layout, its place in the manual order and the last open view to the new name", () => {
		const s = { ...DEFAULT_SETTINGS, views: { "goal:Old name": { ...DEFAULT_SETTINGS.views, mode: "list" } as never }, goalOrder: ["a", "old name", "b"], lastNav: "goal:Old name" };
		expect(followGoalRename(s, "Old name", "New name")).toBe(true);
		expect(Object.keys(s.views)).toEqual(["goal:New name"]);
		expect(s.goalOrder).toEqual(["a", "new name", "b"]);
		expect(s.lastNav).toBe("goal:New name");
	});

	it("does nothing for the same name or one it holds nothing for", () => {
		const s = { ...DEFAULT_SETTINGS, views: {}, goalOrder: ["a"], lastNav: "inbox" };
		expect(followGoalRename(s, "Same", "Same")).toBe(false);
		expect(followGoalRename(s, "Other", "New")).toBe(false);
	});
});
