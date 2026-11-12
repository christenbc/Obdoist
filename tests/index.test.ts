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

	it("relinks when an empty project note is deleted", () => {
		const notes = [{ path: "projects/Empty.md", basename: "Empty", extension: "md" }];
		let onDelete: (f: { path: string }) => void = () => {};
		const app = {
			vault: {
				getMarkdownFiles: () => notes.slice(),
				on: (ev: string, cb: (f: { path: string }) => void) => {
					if (ev === "delete") onDelete = cb;
					return {};
				},
			},
			metadataCache: { on: () => ({}) },
		};
		const settings = { ...DEFAULT_SETTINGS, inboxFile: "tasks/active.md", projectsFolder: "projects" };
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const idx = new TaskIndex(app as any, () => settings);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		idx.attach({ registerEvent: () => {} } as any);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const priv = idx as any;
		priv.built = true;
		priv.setFile("projects/Empty.md", "---\nstatus: archived\n---\n# Tasks\n");
		priv.relink();
		expect(idx.archived.has("Empty")).toBe(true);
		expect(idx.projectNames(true)).toContain("Empty");
		expect(idx.all).toHaveLength(0);

		notes.pop();
		onDelete({ path: "projects/Empty.md" });
		expect(idx.archived.has("Empty")).toBe(false);
		expect(idx.projectNames(true)).not.toContain("Empty");
	});
});

describe("members in the index", () => {
	it("lists the notes of the members folder with their frontmatter", () => {
		const settings = { ...DEFAULT_SETTINGS, membersFolder: "Obdoist/members" };
		const files = [
			{ path: "Obdoist/members/Marta Vidal.md", basename: "Marta Vidal" },
			{ path: "Obdoist/members/Ana López.md", basename: "Ana López" },
			{ path: "Obdoist/projects/Casa.md", basename: "Casa" },
		];
		const fm: Record<string, Record<string, unknown>> = { "Obdoist/members/Ana López.md": { name: "Ana López", color: "#0a0" } };
		const app = { vault: { getMarkdownFiles: () => files }, metadataCache: { getFileCache: (f: { path: string }) => ({ frontmatter: fm[f.path] }) } };
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const idx = new TaskIndex(app as any, () => settings);
		idx.refreshMembers();
		expect(idx.members.map((m) => m.name)).toEqual(["Ana López", "Marta Vidal"]);
		expect(idx.members[0].color).toBe("#0a0");
		expect(idx.memberByName("ana lopez")?.path).toBe("Obdoist/members/Ana López.md");
		expect(idx.memberByName("Nobody")).toBeUndefined();
		expect(idx.memberByName(undefined)).toBeUndefined();
	});
});
