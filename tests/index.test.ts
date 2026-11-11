import { describe, expect, it } from "vitest";
import { TaskIndex } from "../src/index";
import { DEFAULT_SETTINGS } from "../src/settings";

function makeIndex(files: Record<string, string>) {
	const settings = { ...DEFAULT_SETTINGS, inboxFile: "tasks/active.md", projectsFolder: "projects" };
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const idx = new TaskIndex({ vault: { getMarkdownFiles: () => [] } } as any, () => settings);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const priv = idx as any;
	for (const [path, content] of Object.entries(files)) priv.setFile(path, content);
	priv.relink();
	return idx;
}

describe("archived projects", () => {
	const idx = makeIndex({
		"projects/Live.md": "---\nstatus: wip\n---\n# Tasks\n- [ ] live task #a",
		"projects/Old.md": "---\nstatus: done\n---\n# Tasks\n- [ ] leftover #a",
		"projects/Shelved.md": "---\nstatus: archived\n---\n# Tasks\n- [ ] shelved",
		"tasks/active.md": "- [ ] inbox task #a",
	});

	it("collects them and keeps their tasks out of the active set", () => {
		expect([...idx.archived].sort()).toEqual(["Old", "Shelved"]);
		expect(idx.all.map((t) => t.title).sort()).toEqual(["inbox task", "leftover", "live task", "shelved"]);
		expect(idx.activeTasks.map((t) => t.title).sort()).toEqual(["inbox task", "live task"]);
	});

	it("lists only active projects unless asked, and counts labels from active tasks", () => {
		expect(idx.projectNames()).toEqual(["Live"]);
		expect(idx.projectNames(true)).toEqual(["Live", "Old", "Shelved"]);
		expect(idx.archivedProjectNames()).toEqual(["Old", "Shelved"]);
		expect(idx.labelCounts().get("a")).toBe(2);
	});

	it("restoring a project (no status) brings it back", () => {
		const back = makeIndex({ "projects/Old.md": "# Tasks\n- [ ] leftover" });
		expect(back.archived.size).toBe(0);
		expect(back.activeTasks).toHaveLength(1);
	});
});
