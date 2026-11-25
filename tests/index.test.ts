import { describe, expect, it } from "vitest";
import { TaskIndex } from "../src/index";
import { DEFAULT_SETTINGS, obdoistFolder, type Settings } from "../src/settings";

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

	it("reads a project's description from the paragraph under its heading", () => {
		const idx = makeIndex({
			"projects/Web.md": "# Tasks\nLaunch notes\n\n## Plan\nsection text\n- [ ] a\n",
			"projects/Home.md": "# Tasks\n- [ ] b\n",
		});
		expect(idx.projectDescription("Web")).toEqual(["Launch notes"]);
		expect(idx.projectDescription("Home")).toEqual([]);
		expect(idx.projectDescription("Missing")).toEqual([]);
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
			workspace: { onLayoutReady: () => {} },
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

describe("startup", () => {
	it("scans again once the layout is ready if the vault listed no notes when the index was built", async () => {
		const notes: { path: string; basename: string; extension: string }[] = [];
		const content: Record<string, string> = { "tasks/active.md": "- [ ] inbox task" };
		const ready: (() => void)[] = [];
		const app = {
			vault: {
				getMarkdownFiles: () => notes.slice(),
				on: () => ({}),
				cachedRead: async (f: { path: string }) => content[f.path] ?? "",
			},
			metadataCache: { on: () => ({}), getFileCache: () => null },
			workspace: { onLayoutReady: (cb: () => void) => void ready.push(cb) },
		};
		const settings = { ...DEFAULT_SETTINGS, inboxFile: "tasks/active.md", projectsFolder: "projects", habitsFolder: "habits", membersFolder: "members", notesFolder: "notes" };
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const idx = new TaskIndex(app as any, () => settings);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		idx.attach({ registerEvent: () => {} } as any);

		await idx.ensureBuilt(); // what the reminder watch does from `onload`
		expect(idx.built).toBe(true);
		expect(idx.all).toHaveLength(0);

		notes.push({ path: "tasks/active.md", basename: "active", extension: "md" });
		ready.forEach((cb) => cb());
		await new Promise((r) => setTimeout(r, 20));
		expect(idx.all.map((t) => t.title)).toEqual(["inbox task"]);
	});
});

describe("sub-projects in the index", () => {
	const idx = makeIndex({
		"projects/Web.md": "# Tasks\n- [ ] web task",
		"projects/Design.md": '---\nparent: "[[Web]]"\n---\n# Tasks\n- [ ] design task',
		"projects/Icons.md": "---\nparent: [[Design]]\n---\n# Tasks\n- [ ] icon task",
		"projects/Home.md": "# Tasks\n- [ ] home task",
	});

	it("builds the tree from the parent property", () => {
		expect(idx.parentOf("Icons")).toBe("Design");
		expect(idx.parentOf("Web")).toBeUndefined();
		expect(idx.childrenOf("Web")).toEqual(["Design"]);
		expect(idx.descendantsOf("Web").sort()).toEqual(["Design", "Icons"]);
		expect(idx.ancestorsOf("Icons")).toEqual(["Design", "Web"]);
		expect(idx.projectTree().map((n) => n.name)).toEqual(["Home", "Web"]);
		expect(idx.projectTree()[1].children[0].children[0].name).toBe("Icons");
	});

	it("archiving a project archives everything under it, and says who is responsible", () => {
		const a = makeIndex({
			"projects/Web.md": "---\nstatus: archived\n---\n# Tasks\n- [ ] w",
			"projects/Design.md": '---\nparent: "[[Web]]"\n---\n# Tasks\n- [ ] d',
			"projects/Icons.md": '---\nparent: "[[Design]]"\n---\n# Tasks\n- [ ] i',
			"projects/Home.md": "# Tasks\n- [ ] h",
		});
		expect([...a.archived].sort()).toEqual(["Design", "Icons", "Web"]);
		expect(a.activeTasks.map((t) => t.title)).toEqual(["h"]);
		expect(a.archivedBy("Icons")).toBe("Web");
		expect(a.archivedBy("Web")).toBe("Web");
		expect(a.archivedBy("Home")).toBeUndefined();
		expect(a.projectNames()).toEqual(["Home"]);
	});

	it("archiving a sub-project leaves its parent alone", () => {
		const a = makeIndex({
			"projects/Web.md": "# Tasks\n- [ ] w",
			"projects/Design.md": '---\nstatus: done\nparent: "[[Web]]"\n---\n# Tasks\n- [ ] d',
		});
		expect([...a.archived]).toEqual(["Design"]);
		expect(a.projectTree().map((n) => n.children.length)).toEqual([0]);
	});

	it("ignores a parent that does not exist", () => {
		const a = makeIndex({ "projects/Lost.md": '---\nparent: "[[Gone]]"\n---\n# Tasks\n- [ ] x' });
		expect(a.projectTree().map((n) => n.name)).toEqual(["Lost"]);
		expect(a.ancestorsOf("Lost")).toEqual([]);
	});
});

describe("project colours in the index", () => {
	it("reads the colour of each project note", () => {
		const idx = makeIndex({
			"projects/Red.md": "---\ncolor: p1\n---\n# Tasks\n- [ ] a",
			"projects/Plain.md": "# Tasks\n- [ ] b",
			"projects/Odd.md": "---\ncolor: #123456\n---\n# Tasks\n",
		});
		expect(idx.projectColor("Red")).toBe("p1");
		expect(idx.projectColor("Plain")).toBeUndefined();
		expect(idx.projectColor("Odd")).toBeUndefined();
	});
	it("follows a change of colour and clears it when the property goes", () => {
		const idx = makeIndex({ "projects/A.md": "---\ncolor: p2\n---\n# Tasks\n" });
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const priv = idx as any;
		priv.setFile("projects/A.md", "---\ncolor: gray\n---\n# Tasks\n");
		priv.relink();
		expect(idx.projectColor("A")).toBe("gray");
		priv.setFile("projects/A.md", "# Tasks\n");
		priv.relink();
		expect(idx.projectColor("A")).toBeUndefined();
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
		expect(idx.memberByName("Ana López")?.path).toBe("Obdoist/members/Ana López.md");
		expect(idx.memberByName("Nobody")).toBeUndefined();
		expect(idx.memberByName(undefined)).toBeUndefined();
	});
});

describe("filters in the index", () => {
	const files = [
		{ path: "Obdoist/filters/Urgent.md", basename: "Urgent", stat: { mtime: 5 } },
		{ path: "Obdoist/filters/Urgent 1.md", basename: "Urgent 1", stat: { mtime: 2 } },
		{ path: "Obdoist/filters/Later.md", basename: "Later", stat: { mtime: 1 } },
		{ path: "Obdoist/filters/Half.md", basename: "Half", stat: { mtime: 1 } },
		{ path: "Obdoist/filters/sub/Nested.md", basename: "Nested", stat: { mtime: 1 } },
		{ path: "Obdoist/projects/Casa.md", basename: "Casa", stat: { mtime: 1 } },
	];
	const fm: Record<string, Record<string, unknown>> = {
		"Obdoist/filters/Urgent.md": { type: "filter", id: "a", query: "p1 & today", color: "p1" },
		"Obdoist/filters/Urgent 1.md": { type: "filter", id: "a", query: "p1" },
		"Obdoist/filters/Later.md": { type: "filter", id: "b", query: "7 days" },
		"Obdoist/filters/Half.md": { type: "filter" },
		"Obdoist/filters/sub/Nested.md": { type: "filter", id: "n", query: "p2" },
		"Obdoist/projects/Casa.md": { type: "filter", id: "z", query: "p3" },
	};
	const app = { vault: { getMarkdownFiles: () => files }, metadataCache: { getFileCache: (f: { path: string }) => ({ frontmatter: fm[f.path] }) } };
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const make = () => new TaskIndex(app as any, () => DEFAULT_SETTINGS);

	it("lists the filter notes, newest note per id, and reports the other one", () => {
		const idx = make();
		idx.refreshFilters();
		expect(idx.filters.map((f) => [f.id, f.name, f.query])).toEqual([
			["b", "Later", "7 days"],
			["n", "Nested", "p2"],
			["a", "Urgent", "p1 & today"],
		]);
		expect(idx.filters[2].color).toBe("p1");
		expect(idx.filterConflicts).toEqual(["Obdoist/filters/Urgent 1.md"]);
	});

	it("shows a filter the editor just wrote, and drops one it just trashed", () => {
		const idx = make();
		idx.refreshFilters();
		idx.upsertFilter({ id: "new", name: "Fresh", query: "p4", path: "Obdoist/filters/Fresh.md" });
		expect(idx.filters.map((f) => f.id)).toEqual(["new", "b", "n", "a"]); // Fresh, Later, Nested, Urgent
		idx.dropFilter("new");
		expect(idx.filters.map((f) => f.id)).toEqual(["b", "n", "a"]);
	});

	it("keeps filter notes out of the tasks", () => {
		const idx = make();
		expect(idx.isFilterFile("Obdoist/filters/Urgent.md")).toBe(true);
		expect(idx.isFilterFile("Obdoist/projects/Casa.md")).toBe(false);
		expect(idx.isExcluded("Obdoist/filters/Urgent.md")).toBe(true);
		expect(indexWith({ ...DEFAULT_SETTINGS, filtersFolder: "" }).isFilterFile("Obdoist/filters/Urgent.md")).toBe(false);
	});
});

function indexWith(settings: Settings): TaskIndex {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return new TaskIndex({ vault: { getMarkdownFiles: () => [] } } as any, () => settings);
}

describe("folder scope", () => {
	it("defaults to the Obdoist folder and drops the rest of the vault", () => {
		expect(obdoistFolder(DEFAULT_SETTINGS)).toBe("Obdoist");
		const idx = indexWith(DEFAULT_SETTINGS);
		expect(idx.isExcluded("Bookmarks 🔖.md")).toBe(true);
		expect(idx.isExcluded("TaskNotes/Tasks/foo.md")).toBe(true);
		expect(idx.isExcluded("Obdoist/inbox.md")).toBe(false);
		expect(idx.isExcluded("Obdoist/projects/Web.md")).toBe(false);
		expect(idx.isExcluded("Obdoist/notes/idea.md")).toBe(false);
		expect(idx.isExcluded("Obdoist/habits/hb-abc123.md")).toBe(true);
		expect(idx.isExcluded("Obdoist/goals/OBJ-01.md")).toBe(true);
	});

	it("still honours excluded folders inside Obdoist", () => {
		const idx = indexWith({ ...DEFAULT_SETTINGS, excludeFolders: "Obdoist/notes" });
		expect(idx.isExcluded("Obdoist/notes/idea.md")).toBe(true);
		expect(idx.isExcluded("Obdoist/inbox.md")).toBe(false);
	});

	it("when the paths do not share a folder, only those locations count", () => {
		const split: Settings = {
			...DEFAULT_SETTINGS,
			inboxFile: "tasks/active.md",
			projectsFolder: "projects",
			membersFolder: "people",
			habitsFolder: "logs",
			notesFolder: "docs",
		};
		expect(obdoistFolder(split)).toBe("");
		const idx = indexWith(split);
		expect(idx.isExcluded("tasks/active.md")).toBe(false);
		expect(idx.isExcluded("tasks/other.md")).toBe(false);
		expect(idx.isExcluded("projects/Web.md")).toBe(false);
		expect(idx.isExcluded("people/Ana.md")).toBe(false);
		expect(idx.isExcluded("docs/note.md")).toBe(false);
		expect(idx.isExcluded("logs/hb-abc123.md")).toBe(true);
		expect(idx.isExcluded("Bookmarks.md")).toBe(true);
		expect(idx.isExcluded("Obdoist/inbox.md")).toBe(true);
	});
});
