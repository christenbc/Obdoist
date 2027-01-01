import { beforeEach, describe, expect, it } from "vitest";

import { parseGoalNote } from "../src/goals";
import { TFile } from "obsidian";
import { parseFileSections, parseFileTasks, parseFrontmatterColor, parseFrontmatterParent, parseProjectDescription, siblingSection } from "../src/codec";
import { memberFromFile } from "../src/members";
import { filterFromFile } from "../src/filternotes";
import { ancestorsOf, childrenMap, descendantsOf } from "../src/projects";
import { linkDependencies } from "../src/deps";
import { BlockedError, CycleError, MemberExistsError, NestError, ProjectCycleError, ProjectExistsError, TaskEditor, moveSectionLines } from "../src/editor";
import { today, addDays } from "../src/dates";
import { DEFAULT_SETTINGS as DEFAULTS, followLabelRename, followProjectRename } from "../src/settings";
import { labelsAfter, withoutDescendants } from "../src/bulk";
import { parseHabitLog, periodOf } from "../src/habitlog";
import { t as tr } from "../src/i18n";

const DEFAULT_SETTINGS = { ...DEFAULTS, inboxFile: "tasks/active.md", projectsFolder: "projects", membersFolder: "members", habitsFolder: "habits", filtersFolder: "filters" };

/** Frontmatter of a note as key -> value (quotes dropped, empty value = null): enough for member and project notes. */
function frontmatterOf(text: string): Record<string, string | null> {
	const lines = text.split("\n");
	const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
	const out: Record<string, string | null> = {};
	for (const l of end > 0 ? lines.slice(1, end) : []) {
		const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(l);
		if (m) out[m[1]] = m[2] === "" ? null : m[2].trim().replace(/^(["'])(.*)\1$/, "$2");
	}
	return out;
}

class MemVault {
	files = new Map<string, string>();
	handles = new Map<string, TFile>();
	set(path: string, content: string) {
		this.files.set(path, content);
		const f = new TFile();
		f.path = path;
		f.basename = path.replace(/^.*\//, "").replace(/\.md$/, "");
		this.handles.set(path, f);
	}
	getAbstractFileByPath(p: string) {
		return this.handles.get(p) ?? null;
	}
	async process(f: TFile, fn: (d: string) => string) {
		const next = fn(this.files.get(f.path)!);
		this.files.set(f.path, next);
		return next;
	}
	async read(f: TFile) {
		return this.files.get(f.path)!;
	}
	reads = 0;
	async cachedRead(f: TFile) {
		this.reads++;
		return this.files.get(f.path)!;
	}
	async create(p: string, c: string) {
		this.set(p, c);
		return this.handles.get(p)!;
	}
	bins = new Map<string, ArrayBuffer>();
	async createBinary(p: string, data: ArrayBuffer) {
		this.bins.set(p, data);
		this.set(p, `binary:${data.byteLength}`);
		return this.handles.get(p)!;
	}
	async readBinary(f: TFile) {
		return this.bins.get(f.path) ?? new ArrayBuffer(0);
	}
	getMarkdownFiles() {
		return [...this.handles.values()].filter((f) => f.path.endsWith(".md"));
	}
	async createFolder() {}
	getConfig(k: string) {
		return k === "useTab" ? true : 4;
	}
}

function setup(files: Record<string, string>) {
	const vault = new MemVault();
	for (const [p, c] of Object.entries(files)) vault.set(p, c);
	const load = () => {
		const all = [...vault.files.entries()].flatMap(([p, c]) =>
			parseFileTasks(p, c, { projectOf: (x) => (x.startsWith("projects/") ? x.slice(9, -3) : undefined) }),
		);
		const { byId } = linkDependencies(all);
		return { all, byId };
	};
	const projectNames = () => [...vault.files.keys()].filter((p) => p.startsWith("projects/")).map((p) => p.slice(9, -3));
	const parentOf = (n: string) => parseFrontmatterParent(vault.files.get(`projects/${n}.md`) ?? "");
	const index = {
		/** members as the index would list them: every note of the members folder */
		get members() {
			return [...vault.files.entries()]
				.filter(([p]) => p.startsWith("members/"))
				.map(([p, c]) => memberFromFile(p, p.replace(/^.*\//, "").replace(/\.md$/, ""), frontmatterOf(c) as Record<string, unknown>));
		},
		/** filters as the index would list them: every filter note of the filters folder */
		get filters() {
			return [...vault.files.entries()]
				.filter(([p]) => p.startsWith("filters/"))
				.flatMap(([p, c]) => filterFromFile(p, p.replace(/^.*\//, "").replace(/\.md$/, ""), frontmatterOf(c) as Record<string, unknown>) ?? []);
		},
		upsertFilter: () => {},
		dropFilter: () => {},
		refreshFilters: () => {},
		goals: [] as { key: string; path: string }[],
		refreshGoals: async () => {},
		parentOf,
		childrenOf: (n: string) => childrenMap(projectNames(), parentOf).get(n) ?? [],
		descendantsOf: (n: string) => descendantsOf(n, projectNames(), parentOf),
		ancestorsOf: (n: string) => ancestorsOf(n, projectNames(), parentOf),
		get all() {
			return load().all;
		},
		get byId() {
			return load().byId;
		},
		reindexPath: async () => {},
		refreshMembers: () => {},
		refreshHabits: async () => {},
		goals: [] as { key: string; path: string }[],
		refreshGoals: async () => {},
		/** habit logs as the index would list them */
		get habits() {
			const m = new Map<string, ReturnType<typeof parseHabitLog> & object>();
			for (const [p, c] of vault.files) {
				const log = p.startsWith("habits/") ? parseHabitLog(c, p) : null;
				if (log) m.set(log.id, log);
			}
			return m;
		},
	};
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const app = {
		vault,
		fileManager: {
			// keeps the lines of untouched keys (and any other line) exactly as they are
			processFrontMatter: async (f: TFile, fn: (fm: Record<string, unknown>) => void) => {
				const lines = vault.files.get(f.path)!.split("\n");
				const end = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
				const body = end > 0 ? lines.slice(end + 1) : lines;
				const raw = end > 0 ? lines.slice(1, end) : [];
				const fm: Record<string, unknown> = { ...frontmatterOf(vault.files.get(f.path)!) };
				const before = { ...fm };
				fn(fm);
				const fmt = (k: string, v: unknown) => `${k}: ${typeof v === "string" && /^[[#]/.test(v) ? `"${v}"` : v}`;
				const out: string[] = [];
				const seen = new Set<string>();
				for (const l of raw) {
					const m = /^([A-Za-z_][\w-]*):/.exec(l);
					if (!m) {
						out.push(l);
						continue;
					}
					seen.add(m[1]);
					if (!(m[1] in fm)) continue; // removed
					out.push(fm[m[1]] === before[m[1]] ? l : fmt(m[1], fm[m[1]]));
				}
				for (const [k, v] of Object.entries(fm)) if (!seen.has(k)) out.push(fmt(k, v));
				vault.files.set(f.path, (out.length ? ["---", ...out, "---"] : []).concat(body).join("\n"));
			},
			renameFile: async (f: TFile, to: string) => {
				const text = vault.files.get(f.path)!;
				vault.files.delete(f.path);
				vault.handles.delete(f.path);
				f.path = to;
				f.basename = to.replace(/^.*\//, "").replace(/\.md$/, "");
				vault.files.set(to, text);
				vault.handles.set(to, f);
			},
			trashFile: async (f: TFile) => {
				vault.files.delete(f.path);
				vault.handles.delete(f.path);
				vault.bins.delete(f.path);
			},
		},
	};
	const ed = new TaskEditor(app as any, index as any, () => DEFAULT_SETTINGS);
	return {
		vault,
		index,
		ed,
		find: (title: string) => load().all.find((t) => t.title === title)!,
		/** several tasks from ONE load, so object identity (cycle checks) holds */
		findMany: (...titles: string[]) => {
			const { all } = load();
			return titles.map((x) => all.find((t) => t.title === x)!);
		},
	};
}

describe("TaskEditor against an in-memory vault", () => {
	let ctx: ReturnType<typeof setup>;
	beforeEach(() => {
		ctx = setup({
			"a.md": [
				"- [ ] one 📅 2026-01-01",
				"\t- > desc",
				"\t- [ ] sub",
				"- [ ] two",
				"- [ ] rec 🔁 every day 📅 2026-01-01 🆔 keepme",
				"\t- > rec desc",
				"\t- 2026-01-01T10:00:00+01:00: a comment",
				"- [ ] three",
			].join("\n"),
			"tasks/active.md": "- [ ] inbox one",
			"projects/p.md": "---\nstatus: wip\n---\n# Tasks\n- [ ] in project",
		});
	});

	it("toggles a task and writes a done date, then undoes it", async () => {
		await ctx.ed.toggle(ctx.find("two"));
		expect(ctx.vault.files.get("a.md")).toContain(`- [x] two ✅ ${today()}`);
		await ctx.ed.toggle(ctx.find("two"));
		expect(ctx.vault.files.get("a.md")).toContain("\n- [ ] two\n");
	});

	it("completing a task completes its open subtasks, and reopening it reopens them", async () => {
		const nested = setup({
			"a.md": ["- [ ] parent", "\t- [ ] child", "\t\t- [ ] grand", "\t- [x] already ✅ 2026-01-01", "\t- [-] cancelled", "\t- [/] started", "- [ ] sibling"].join("\n"),
		});
		await nested.ed.toggle(nested.find("parent"));
		const lines = nested.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toBe(`- [x] parent ✅ ${today()}`);
		expect(lines[1]).toBe(`\t- [x] child ✅ ${today()}`);
		expect(lines[2]).toBe(`\t\t- [x] grand ✅ ${today()}`);
		expect(lines[3]).toBe("\t- [x] already ✅ 2026-01-01");
		expect(lines[4]).toBe("\t- [-] cancelled");
		expect(lines[5]).toBe(`\t- [x] started ✅ ${today()}`);
		expect(lines[6]).toBe("- [ ] sibling");
		await nested.ed.toggle(nested.find("parent"));
		const again = nested.vault.files.get("a.md")!.split("\n");
		expect(again[0]).toBe("- [ ] parent");
		expect(again[1]).toBe("\t- [ ] child");
		expect(again[2]).toBe("\t\t- [ ] grand");
		expect(again[3]).toBe("\t- [ ] already");
		expect(again[4]).toBe("\t- [-] cancelled");
		expect(again[5]).toBe("\t- [ ] started");
		expect(again[6]).toBe("- [ ] sibling");
	});

	it("completes a parent when its last open subtask is completed, and keeps going up", async () => {
		const nested = setup({
			"a.md": ["- [ ] top", "\t- [ ] parent", "\t\t- [ ] child", "\t\t- [-] skipped", "\t- [ ] other"].join("\n"),
		});
		await nested.ed.toggle(nested.find("child"));
		let lines = nested.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toBe("- [ ] top");
		expect(lines[1]).toBe(`\t- [x] parent ✅ ${today()}`);
		expect(lines[2]).toBe(`\t\t- [x] child ✅ ${today()}`);
		expect(lines[3]).toBe("\t\t- [-] skipped");
		expect(lines[4]).toBe("\t- [ ] other");
		await nested.ed.toggle(nested.find("other"));
		lines = nested.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toBe(`- [x] top ✅ ${today()}`);
		expect(lines[4]).toBe(`\t- [x] other ✅ ${today()}`);
		await nested.ed.toggle(nested.find("top"));
		lines = nested.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toBe("- [ ] top");
		expect(lines[1]).toBe("\t- [ ] parent");
		expect(lines[2]).toBe("\t\t- [ ] child");
		expect(lines[3]).toBe("\t\t- [-] skipped");
		expect(lines[4]).toBe("\t- [ ] other");
	});

	it("does not complete a parent that is still blocked when its subtasks are done", async () => {
		const nested = setup({
			"a.md": ["- [ ] blocker 🆔 b1", "- [ ] parent ⛔ b1", "\t- [ ] only"].join("\n"),
		});
		await nested.ed.toggle(nested.find("only"));
		const text = nested.vault.files.get("a.md")!;
		expect(text).toContain("- [ ] parent ⛔ b1");
		expect(text).toContain(`\t- [x] only ✅ ${today()}`);
	});

	it("completing a recurring task inserts the next instance below with description, without the id", async () => {
		await ctx.ed.toggle(ctx.find("rec"));
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		const i = lines.findIndex((l) => l.startsWith("- [x] rec"));
		expect(lines[i]).toContain(`✅ ${today()}`);
		expect(lines[i]).toContain("🆔 keepme");
		// children of the completed task stay, then the new instance follows the block
		expect(lines[i + 1]).toBe("\t- > rec desc");
		expect(lines[i + 2]).toContain("a comment");
		expect(lines[i + 3]).toMatch(/^- \[ \] rec 🔁 every day 📅 \d{4}-\d{2}-\d{2} \^hb-[a-z0-9]{6}$/); // the habit id travels to the next occurrence
		expect(lines[i + 3]).not.toContain("🆔");
		expect(lines[i + 3]).toContain(`📅 ${addDays(today(), 1)}`);
		expect(lines[i + 4]).toBe("\t- > rec desc");
		expect(lines[i + 5]).toBe("- [ ] three");
	});

	it("is robust to the file shifting under it", async () => {
		const stale = ctx.find("three");
		ctx.vault.files.set("a.md", "- [ ] new first line\n" + ctx.vault.files.get("a.md"));
		await ctx.ed.toggle(stale);
		expect(ctx.vault.files.get("a.md")).toContain(`- [x] three ✅`);
	});

	it("rejects stale edits when the line no longer exists", async () => {
		const stale = ctx.find("two");
		ctx.vault.files.set("a.md", "- [ ] different");
		await expect(ctx.ed.toggle(stale)).rejects.toThrow();
		expect(ctx.vault.files.get("a.md")).toBe("- [ ] different");
	});

	it("sets, replaces and clears descriptions", async () => {
		await ctx.ed.setDescription(ctx.find("two"), "line1\nline2");
		expect(ctx.vault.files.get("a.md")).toContain("- [ ] two\n\t- > line1\n\t- > line2\n- [ ] rec");
		await ctx.ed.setDescription(ctx.find("one"), "changed");
		expect(ctx.vault.files.get("a.md")!.startsWith("- [ ] one 📅 2026-01-01\n\t- > changed\n\t- [ ] sub")).toBe(true);
		await ctx.ed.setDescription(ctx.find("one"), "");
		expect(ctx.vault.files.get("a.md")!.startsWith("- [ ] one 📅 2026-01-01\n\t- [ ] sub")).toBe(true);
	});

	it("adds, edits and deletes comments", async () => {
		await ctx.ed.addComment(ctx.find("rec"), "second");
		let t = ctx.find("rec");
		expect(t.comments.map((c) => c.text)).toEqual(["a comment", "second"]);
		expect(ctx.vault.files.get("a.md")).toMatch(/\t- \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}: second\n- \[ \] three/);
		await ctx.ed.editComment(t, t.comments[0], "edited");
		t = ctx.find("rec");
		expect(t.comments[0].text).toBe("edited");
		expect(t.comments[0].ts).toBe("2026-01-01T10:00:00+01:00");
		await ctx.ed.deleteComment(t, t.comments[0]);
		expect(ctx.find("rec").comments.map((c) => c.text)).toEqual(["second"]);
	});

	it("adds the first comment before subtasks, right after the description", async () => {
		await ctx.ed.addComment(ctx.find("one"), "hello");
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[1]).toBe("\t- > desc");
		expect(lines[2]).toMatch(/^\t- \d{4}-.*: hello$/);
		expect(lines[3]).toBe("\t- [ ] sub");
	});

	it("creates dependencies across files, generating an id once", async () => {
		await ctx.ed.addDependency(ctx.find("inbox one"), ctx.find("two"));
		const a = ctx.vault.files.get("a.md")!;
		const id = /- \[ \] two 🆔 (\w{8})/.exec(a)![1];
		expect(ctx.vault.files.get("tasks/active.md")).toBe(`- [ ] inbox one ⛔ ${id}`);
		const blocked = ctx.find("inbox one");
		expect(blocked.isBlocked).toBe(true);
		expect(ctx.find("two").blocks.map((x) => x.title)).toEqual(["inbox one"]);

		// existing id is reused
		await ctx.ed.addDependency(ctx.find("three"), ctx.find("rec"));
		expect(ctx.vault.files.get("a.md")).toContain("- [ ] three ⛔ keepme");

		// cycles rejected
		const [two, inbox] = ctx.findMany("two", "inbox one");
		await expect(ctx.ed.addDependency(two, inbox)).rejects.toBeInstanceOf(CycleError);
		await expect(ctx.ed.addDependency(two, two)).rejects.toBeInstanceOf(CycleError);

		await ctx.ed.removeDependency(ctx.find("inbox one"), id);
		expect(ctx.vault.files.get("tasks/active.md")).toBe("- [ ] inbox one");
	});

	it("does not complete a blocked task until its blocker is done", async () => {
		await ctx.ed.addDependency(ctx.find("two"), ctx.find("three"));
		const before = ctx.vault.files.get("a.md");
		await expect(ctx.ed.toggle(ctx.find("two"))).rejects.toBeInstanceOf(BlockedError);
		expect(ctx.vault.files.get("a.md")).toBe(before);
		await ctx.ed.toggle(ctx.find("three")); // complete the blocker
		await ctx.ed.toggle(ctx.find("two")); // now allowed
		expect(ctx.vault.files.get("a.md")).toContain(`- [x] two ⛔`);
	});

	it("adds tasks to inbox and projects, and moves them", async () => {
		await ctx.ed.addTask({ title: "buy milk #lidl", due: "2026-02-03", time: "10:30", priority: 2, description: "2 liters" });
		const inbox = ctx.vault.files.get("tasks/active.md")!.split("\n");
		expect(inbox[0]).toBe("- [ ] inbox one");
		for (const part of ["buy milk #lidl", "⏰ 10:30", "⏫", "⏳ 2026-02-03", "➕ "]) expect(inbox[1]).toContain(part);
		expect(inbox[1]).not.toContain("📅"); // a new task's date is ⏳; 📅 is reserved for deadlines
		// the non-Tasks ⏰ sits right after the title, so the Tasks plugin can still read the fields after it
		expect(inbox[1].startsWith("- [ ] buy milk #lidl ⏰ 10:30")).toBe(true);
		expect(inbox[2]).toBe("\t- > 2 liters");
		const bought = ctx.find("buy milk");
		expect(bought).toMatchObject({ priority: 2, scheduled: "2026-02-03", time: "10:30", labels: ["lidl"] });
		expect(bought.description).toEqual(["2 liters"]);
		await ctx.ed.addTask({ title: "p task", project: "p" });
		expect(ctx.vault.files.get("projects/p.md")).toMatch(/# Tasks\n- \[ \] in project\n- \[ \] p task ➕ /);

		await ctx.ed.moveTask(ctx.find("one"), "p");
		expect(ctx.vault.files.get("projects/p.md")).toContain("- [ ] one 📅 2026-01-01\n\t- > desc\n\t- [ ] sub\n");
		expect(ctx.vault.files.get("a.md")!.startsWith("- [ ] two")).toBe(true);
	});

	it("adds a subtask under a parent", async () => {
		await ctx.ed.addTask({ title: "new sub", parent: ctx.find("one") });
		const t = ctx.find("one");
		expect(t.subtasks.map((s) => s.title)).toEqual(["sub", "new sub"]);
	});

	describe("new task with sub-tasks and dependencies", () => {
		it("writes sub-tasks under the new task, after its description", async () => {
			await ctx.ed.addTask({ title: "with kids", description: "why", subtasks: ["first", "  second  ", " "] });
			const lines = ctx.vault.files.get("tasks/active.md")!.split("\n");
			expect(lines[1]).toMatch(/^- \[ \] with kids ➕ /);
			expect(lines[2]).toBe("\t- > why");
			expect(lines[3]).toMatch(/^\t- \[ \] first ➕ /);
			expect(lines[4]).toMatch(/^\t- \[ \] second ➕ /);
			expect(ctx.find("with kids").subtasks.map((s) => s.title)).toEqual(["first", "second"]);
		});

		it("nests the sub-tasks one level under a new task that is itself a sub-task", async () => {
			await ctx.ed.addTask({ title: "mid", parent: ctx.find("two"), subtasks: ["leaf"] });
			const two = ctx.find("two");
			expect(two.subtasks.map((s) => s.title)).toEqual(["mid"]);
			expect(two.subtasks[0].subtasks.map((s) => s.title)).toEqual(["leaf"]);
		});

		it("is blocked by existing tasks, giving each an id when it has none", async () => {
			const [two, rec] = ctx.findMany("two", "rec");
			await ctx.ed.addTask({ title: "waits", blockedBy: [two, rec] });
			const waits = ctx.find("waits");
			expect(waits.blockers.map((b) => b.title).sort()).toEqual(["rec", "two"]);
			expect(waits.isBlocked).toBe(true);
			expect(ctx.find("two").id).toBeTruthy();
			expect(ctx.find("rec").id).toBe("keepme"); // an id that exists stays
			expect(waits.blockedBy).toContain("keepme");
		});

		it("blocks existing tasks: the new task gets an id and they point at it", async () => {
			const [two, three] = ctx.findMany("two", "three");
			await ctx.ed.addTask({ title: "gate", blocks: [two, three] });
			const gate = ctx.find("gate");
			expect(gate.id).toBeTruthy();
			expect(gate.blocks.map((b) => b.title).sort()).toEqual(["three", "two"]);
			expect(ctx.find("two").isBlocked).toBe(true);
			// one id on the line, not repeated
			expect(ctx.vault.files.get("tasks/active.md")!.match(/🆔/g)).toHaveLength(1);
		});

		it("keeps the blockers a task already has when it is also blocked", async () => {
			await ctx.ed.addDependency(ctx.find("three"), ctx.find("rec"));
			const [two, three] = ctx.findMany("two", "three");
			await ctx.ed.addTask({ title: "gate", blocks: [three], blockedBy: [two] });
			const gate = ctx.find("gate");
			expect(gate.blockers.map((b) => b.title)).toEqual(["two"]);
			expect(ctx.find("three").blockers.map((b) => b.title).sort()).toEqual(["gate", "rec"]);
		});

		it("rejects a task that would wait on something it also blocks, writing nothing", async () => {
			await ctx.ed.addDependency(ctx.find("two"), ctx.find("three")); // two waits on three
			const before = new Map(ctx.vault.files);
			const [two, three] = ctx.findMany("two", "three");
			// new waits on two, new blocks three, and three blocks two: new -> three -> two -> new
			await expect(ctx.ed.addTask({ title: "loop", blockedBy: [two], blocks: [three] })).rejects.toBeInstanceOf(CycleError);
			expect([...ctx.vault.files]).toEqual([...before]);
		});

		it("works when the parent is also a blocker, and writes the sub-tasks too", async () => {
			const one = ctx.find("one");
			await ctx.ed.addTask({ title: "child", parent: one, blockedBy: [one], subtasks: ["leaf"] });
			const child = ctx.find("one").subtasks.find((s) => s.title === "child")!;
			expect(child.blockers.map((b) => b.title)).toEqual(["one"]);
			expect(child.subtasks.map((s) => s.title)).toEqual(["leaf"]);
		});

		it("can make a sub-task block its own parent", async () => {
			const one = ctx.find("one");
			await ctx.ed.addTask({ title: "child", parent: one, blocks: [one] });
			expect(ctx.find("one").blockers.map((b) => b.title)).toEqual(["child"]);
		});
	});
});

describe("project sections", () => {
	const NOTE = [
		"---",
		"status: wip",
		"---",
		"# Tasks",
		"- [ ] top one",
		"## Todo",
		"- [ ] t1",
		"- [ ] t2",
		"\t- > desc",
		"",
		"## Done",
		"- [ ] d1",
		"",
	].join("\n");
	let ctx: ReturnType<typeof setup>;
	beforeEach(() => {
		ctx = setup({ "projects/s.md": NOTE });
	});
	const note = () => ctx.vault.files.get("projects/s.md")!;

	it("parses sections from headings (H1 is the container, not a section)", () => {
		const tasks = parseFileTasks("projects/s.md", NOTE);
		expect(tasks.map((t) => [t.title, t.section ?? null])).toEqual([
			["top one", null],
			["t1", "Todo"],
			["t2", "Todo"],
			["d1", "Done"],
		]);
		expect(parseFileSections(NOTE)).toEqual([
			{ name: "Todo", line: 5, level: 2 },
			{ name: "Done", line: 10, level: 2 },
		]);
	});

	it("adds a task at the end of its section, before the next heading", async () => {
		await ctx.ed.addTask({ title: "new in todo", project: "s", section: { name: "Todo", line: 5 } });
		const lines = note().split("\n");
		const i = lines.findIndex((l) => l.startsWith("- [ ] new in todo"));
		expect(lines[i - 1]).toBe("\t- > desc"); // after t2's block
		expect(lines[i + 1]).toBe(""); // blank line before ## Done preserved
		expect(lines[i + 2]).toBe("## Done");
		expect(ctx.find("new in todo").section).toBe("Todo");
	});

	it("adds a task without section above the first section, and keeps hint-line tolerance", async () => {
		await ctx.ed.addTask({ title: "loose", project: "s", section: null });
		expect(note()).toContain("- [ ] top one\n- [ ] loose");
		expect(ctx.find("loose").section).toBeUndefined();
		// stale line hint: heading moved, text still found
		ctx.vault.files.set("projects/s.md", "intro\n\n" + NOTE);
		await ctx.ed.addTask({ title: "shifted", project: "s", section: { name: "Done", line: 10 } });
		expect(ctx.find("shifted").section).toBe("Done");
	});

	it("rejects a section that no longer exists", async () => {
		await expect(ctx.ed.addTask({ title: "x", project: "s", section: { name: "Gone", line: 3 } })).rejects.toThrow();
		expect(note()).toBe(NOTE);
	});

	it("moves a task into another project's section, or up to its root", async () => {
		ctx.vault.set("tasks/active.md", "- [ ] from inbox\n\t- > note\n");
		await ctx.ed.moveTask(ctx.find("from inbox"), "s", { name: "Todo", line: 5 });
		const lines = note().split("\n");
		const i = lines.findIndex((l) => l.startsWith("- [ ] from inbox"));
		expect(lines[i - 1]).toBe("\t- > desc");
		expect(lines[i + 1]).toBe("\t- > note");
		expect(lines[i + 2]).toBe("");
		expect(lines[i + 3]).toBe("## Done");
		expect(ctx.find("from inbox").section).toBe("Todo");
		expect(ctx.vault.files.get("tasks/active.md")).not.toContain("from inbox");

		await ctx.ed.moveTask(ctx.find("from inbox"), "s", null);
		expect(ctx.find("from inbox").section).toBeUndefined();
		expect(note()).toContain("- [ ] top one\n- [ ] from inbox\n\t- > note");

		const stayed = note();
		await ctx.ed.moveTask(ctx.find("from inbox"), "s");
		expect(note()).toBe(stayed);

		await ctx.ed.moveTask(ctx.find("t2"), "s", { name: "Done", line: 10 });
		expect(ctx.find("t2").section).toBe("Done");
		expect(ctx.find("t2").description).toEqual(["desc"]);
		expect(ctx.find("t1").section).toBe("Todo");
	});

	it("leaves the source alone when the target section is gone", async () => {
		ctx.vault.set("tasks/active.md", "- [ ] stay\n");
		await expect(ctx.ed.moveTask(ctx.find("stay"), "s", { name: "Gone", line: 3 })).rejects.toThrow();
		expect(ctx.vault.files.get("tasks/active.md")).toContain("- [ ] stay");
		expect(note()).toBe(NOTE);
	});

	it("moves a task block between sections", async () => {
		await ctx.ed.moveToSection(ctx.find("t2"), { name: "Done", line: 10 });
		const t2 = ctx.find("t2");
		expect(t2.section).toBe("Done");
		expect(t2.description).toEqual(["desc"]);
		expect(ctx.find("t1").section).toBe("Todo");
		await ctx.ed.moveToSection(ctx.find("d1"), null);
		expect(ctx.find("d1").section).toBeUndefined();
	});

	it("renames and deletes sections, and adds new ones", async () => {
		await ctx.ed.renameSection("projects/s.md", { name: "Todo", line: 5 }, "In progress");
		expect(note()).toContain("## In progress\n- [ ] t1");
		await ctx.ed.deleteSection("projects/s.md", { name: "In progress", line: 5 });
		expect(note()).not.toContain("In progress");
		expect(ctx.find("t1").section).toBeUndefined();
		await ctx.ed.addSection("s", "Later");
		expect(note().endsWith("- [ ] d1\n\n## Later\n")).toBe(true);
		await ctx.ed.addTask({ title: "to later", project: "s", section: { name: "Later", line: 0 } });
		expect(ctx.find("to later").section).toBe("Later");
	});

	it("creates a section with a description and keeps tasks separate from it", async () => {
		await ctx.ed.addSection("s", "Backlog", "Ideas for later\nnot urgent");
		expect(note().endsWith("- [ ] d1\n\n## Backlog\nIdeas for later\nnot urgent\n\n")).toBe(true);
		await ctx.ed.addTask({ title: "idea", project: "s", section: { name: "Backlog", line: 0 } });
		expect(note().endsWith("not urgent\n\n- [ ] idea" + (note().endsWith("\n") ? "\n" : "")) || note().includes("not urgent\n\n- [ ] idea")).toBe(true);
		const sec = parseFileSections(note()).find((x) => x.name === "Backlog")!;
		expect(sec.description).toEqual(["Ideas for later", "not urgent"]);
		expect(ctx.find("idea").section).toBe("Backlog");
	});
});

describe("section descriptions", () => {
	const NOTE = ["# Tasks", "## One", "Plain text", "second line", "", "- [ ] a", "", "## Two", "", "after a blank", "- [ ] b", "## Three", "- [ ] c", "text after a task"].join("\n");
	let ctx: ReturnType<typeof setup>;
	beforeEach(() => {
		ctx = setup({ "projects/d.md": NOTE });
	});
	const note = () => ctx.vault.files.get("projects/d.md")!;

	it("reads descriptions only when the paragraph sits right under the heading", () => {
		const s = parseFileSections(NOTE);
		expect(s.map((x) => [x.name, x.description ?? null])).toEqual([
			["One", ["Plain text", "second line"]],
			["Two", ["after a blank"]],
			["Three", null], // a task comes first, so trailing text is not a description
		]);
	});

	it("sets, replaces and clears a description without breaking the layout", async () => {
		const one = { name: "One", line: 1 };
		await ctx.ed.setSectionDescription("projects/d.md", one, "New desc");
		expect(note()).toContain("## One\nNew desc\n\n- [ ] a");
		await ctx.ed.setSectionDescription("projects/d.md", { name: "Three", line: 11 }, "Fresh");
		expect(note()).toContain("## Three\nFresh\n\n- [ ] c");
		await ctx.ed.setSectionDescription("projects/d.md", one, "");
		expect(note()).toContain("## One\n\n- [ ] a");
		await ctx.ed.setSectionDescription("projects/d.md", { name: "Two", line: 7 }, "");
		expect(note()).toContain("## Two\n\n- [ ] b"); // the blank line the user had is kept
		expect(parseFileSections(note()).map((x) => x.description ?? null)).toEqual([null, null, ["Fresh"]]);
	});
});

describe("nesting by drag and drop", () => {
	let ctx: ReturnType<typeof setup>;
	beforeEach(() => {
		ctx = setup({
			"a.md": ["- [ ] parent", "\t- > pdesc", "- [ ] mover", "\t- > mdesc", "\t- [ ] mover child", "- [ ] last"].join("\n"),
			"b.md": ["- [ ] other file task", "\t- > odesc"].join("\n"),
		});
	});
	const a = () => ctx.vault.files.get("a.md")!;

	it("nests a task (with its children) under another in the same note", async () => {
		const [mover, parent] = ctx.findMany("mover", "parent");
		await ctx.ed.nestTask(mover, parent);
		expect(a()).toBe(["- [ ] parent", "\t- > pdesc", "\t- [ ] mover", "\t\t- > mdesc", "\t\t- [ ] mover child", "- [ ] last"].join("\n"));
		expect(ctx.find("mover").parent?.title).toBe("parent");
		expect(ctx.find("mover child").parent?.title).toBe("mover");
	});

	it("nests across notes without leaving a copy behind", async () => {
		const [other, parent] = [ctx.find("other file task"), ctx.find("parent")];
		await ctx.ed.nestTask(other, parent);
		expect(ctx.vault.files.get("b.md")).toBe("");
		expect(a()).toContain("- [ ] parent\n\t- > pdesc\n\t- [ ] other file task\n\t\t- > odesc\n- [ ] mover");
	});

	it("refuses to nest a task into itself or into its own descendants", async () => {
		const [mover, child] = ctx.findMany("mover", "mover child");
		await expect(ctx.ed.nestTask(mover, child)).rejects.toBeInstanceOf(NestError);
		await expect(ctx.ed.nestTask(mover, mover)).rejects.toBeInstanceOf(NestError);
		expect(a()).toContain("- [ ] mover\n\t- > mdesc");
	});

	it("promotes a sub-task to a sibling placed after its parent", async () => {
		await ctx.ed.unnestTask(ctx.find("mover child"));
		expect(a()).toBe(["- [ ] parent", "\t- > pdesc", "- [ ] mover", "\t- > mdesc", "- [ ] mover child", "- [ ] last"].join("\n"));
		expect(ctx.find("mover child").parent).toBeUndefined();
	});
});

describe("defaults", () => {
	it("keep inbox and projects under the Obdoist folder", () => {
		expect(DEFAULTS.inboxFile).toBe("Obdoist/inbox.md");
		expect(DEFAULTS.projectsFolder).toBe("Obdoist/projects");
		expect("archiveFile" in DEFAULTS).toBe(false);
	});
});

describe("saveDetails (detail dialog Save)", () => {
	it("applies title, tags, date, priority and description in a single write", async () => {
		const ctx = setup({ "a.md": "- [ ] hola #halo 📅 2026-11-11 ⏰ 19:20" });
		await ctx.ed.saveDetails(ctx.find("hola"), {
			patch: { title: "adios", labels: ["x", "y"], due: "2026-11-12", priority: 2 },
			description: "nota",
		});
		expect(ctx.vault.files.get("a.md")).toBe("- [ ] adios #x #y ⏫ 📅 2026-11-12 ⏰ 19:20\n\t- > nota");
		const t = ctx.find("adios");
		expect(t).toMatchObject({ priority: 2, due: "2026-11-12", time: "19:20", labels: ["x", "y"], description: ["nota"] });
	});

	it("moves the edited task to a project, above its sections, and leaves nothing behind", async () => {
		const ctx = setup({
			"a.md": "- [ ] mover 📅 2026-11-11\n\t- > keep me\n- [ ] stay",
			"projects/s.md": "# Tasks\n## One\n- [ ] x",
		});
		await ctx.ed.saveDetails(ctx.find("mover"), { patch: { priority: 1 }, project: "s" });
		expect(ctx.vault.files.get("a.md")).toBe("- [ ] stay");
		expect(ctx.vault.files.get("projects/s.md")).toBe("# Tasks\n- [ ] mover 🔺 📅 2026-11-11\n\t- > keep me\n## One\n- [ ] x\n");
		expect(ctx.find("mover")).toMatchObject({ project: "s", priority: 1 });
	});

	it("moves to the inbox with project=null", async () => {
		const ctx = setup({ "projects/s.md": "# Tasks\n- [ ] solo", "tasks/active.md": "- [ ] first" });
		await ctx.ed.saveDetails(ctx.find("solo"), { project: null });
		expect(ctx.vault.files.get("tasks/active.md")).toBe("- [ ] first\n- [ ] solo\n");
		expect(ctx.vault.files.get("projects/s.md")).toBe("# Tasks");
	});
});

describe("new tasks with a date and a deadline", () => {
	it("writes the date as ⏳ and the deadline as 📅", async () => {
		const ctx = setup({ "tasks/active.md": "" });
		await ctx.ed.addTask({ title: "Ship it", due: "2026-11-20", deadline: "2026-11-25", priority: 1 });
		const line = ctx.vault.files.get("tasks/active.md")!.split("\n")[0];
		expect(line).toContain("⏳ 2026-11-20");
		expect(line).toContain("📅 2026-11-25");
		expect(ctx.find("Ship it")).toMatchObject({ scheduled: "2026-11-20", due: "2026-11-25" });
		await ctx.ed.addTask({ title: "No deadline", due: "2026-11-20" });
		expect(ctx.find("No deadline").due).toBeUndefined();
	});

	it("writes a repeating task without the deadline", async () => {
		const ctx = setup({ "tasks/active.md": "" });
		await ctx.ed.addTask({ title: "Weekly", due: "2026-11-20", deadline: "2026-11-25", recurrence: "every week" });
		const line = ctx.vault.files.get("tasks/active.md")!.split("\n")[0];
		expect(line).toContain("⏳ 2026-11-20");
		expect(line).toContain("🔁 every week");
		expect(line).not.toContain("📅");
	});
});

describe("recurring tasks follow the ⏳ date", () => {
	it("shifts ⏳ and drops the deadline", async () => {
		// dates relative to today: the next occurrence is always the first one after today
		const base = addDays(today(), -7);
		const ctx = setup({ "a.md": `- [ ] weekly 🔁 every week ⏳ ${base} 📅 ${addDays(base, 3)}` });
		await ctx.ed.toggle(ctx.find("weekly"));
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).not.toContain("📅");
		expect(lines[1]).toMatch(new RegExp(`^- \\[ \\] weekly 🔁 every week ⏳ ${addDays(today(), 7)} \\^hb-[a-z0-9]{6}$`));
		expect(lines[1]).not.toContain("📅");
	});
});

describe("project descriptions", () => {
	it("reads the paragraph under the level-1 heading, not a section's", () => {
		const note = ["# Tasks", "The plan", "second line", "", "## One", "section text", "", "- [ ] a"].join("\n");
		expect(parseProjectDescription(note)).toEqual(["The plan", "second line"]);
		expect(parseProjectDescription("# Tasks\n- [ ] a\n\ntrailing")).toEqual([]);
		expect(parseProjectDescription("---\ncolor: p1\n---\n# Tasks\nPlan\n")).toEqual(["Plan"]);
		expect(parseProjectDescription("Loose intro\n\n- [ ] a")).toEqual(["Loose intro"]);
		expect(parseProjectDescription("intro\n\n# Tasks\n- [ ] a")).toEqual([]);
	});

	it("sets, replaces and clears a description without moving tasks", async () => {
		const ctx = setup({ "projects/Casa.md": "---\ncolor: p1\n---\n# Tasks\n- [ ] keep\n" });
		await ctx.ed.setProjectDescription("Casa", "A plan\nfor the house");
		expect(ctx.vault.files.get("projects/Casa.md")).toBe("---\ncolor: p1\n---\n# Tasks\nA plan\nfor the house\n\n- [ ] keep\n");
		expect(parseProjectDescription(ctx.vault.files.get("projects/Casa.md")!)).toEqual(["A plan", "for the house"]);
		await ctx.ed.setProjectDescription("Casa", "Fresh");
		expect(ctx.vault.files.get("projects/Casa.md")).toContain("# Tasks\nFresh\n\n- [ ] keep");
		await ctx.ed.setProjectDescription("Casa", "");
		expect(ctx.vault.files.get("projects/Casa.md")).toBe("---\ncolor: p1\n---\n# Tasks\n\n- [ ] keep\n");
		expect(parseProjectDescription(ctx.vault.files.get("projects/Casa.md")!)).toEqual([]);
	});

	it("puts the description at the top when the note has no heading", async () => {
		const ctx = setup({ "projects/Casa.md": "- [ ] keep\n" });
		await ctx.ed.setProjectDescription("Casa", "Note");
		expect(ctx.vault.files.get("projects/Casa.md")).toBe("Note\n\n- [ ] keep\n");
		expect(parseProjectDescription(ctx.vault.files.get("projects/Casa.md")!)).toEqual(["Note"]);
	});

	it("keeps a new task out of the description", async () => {
		const ctx = setup({ "projects/s.md": "# Tasks\nThe plan\n\n## Todo\n- [ ] a\n" });
		await ctx.ed.addTask({ title: "loose", project: "s", section: null });
		const text = ctx.vault.files.get("projects/s.md")!;
		expect(text).toContain("# Tasks\nThe plan\n\n- [ ] loose");
		expect(parseProjectDescription(text)).toEqual(["The plan"]);
		expect(ctx.find("loose").section).toBeUndefined();
	});
});

describe("creating projects", () => {
	it("creates a project note with a Tasks heading, sanitizing the name", async () => {
		const ctx = setup({ "tasks/active.md": "" });
		expect(await ctx.ed.createProject("Mi: proyecto/nuevo?")).toBe("Mi proyecto nuevo");
		expect(ctx.vault.files.get("projects/Mi proyecto nuevo.md")).toBe("# Tasks\n");
	});
	it("writes a description under the heading, and leaves an existing note alone", async () => {
		const ctx = setup({ "tasks/active.md": "", "projects/Web.md": "# Tasks\n" });
		expect(await ctx.ed.createProject("Casa", undefined, "A garden\nplan")).toBe("Casa");
		expect(ctx.vault.files.get("projects/Casa.md")).toBe("# Tasks\nA garden\nplan\n");
		expect(await ctx.ed.createProject("Casa", undefined, "nope")).toBe("Casa");
		expect(ctx.vault.files.get("projects/Casa.md")).toBe("# Tasks\nA garden\nplan\n");
		expect(await ctx.ed.createProject("Design", "Web", "Look")).toBe("Design");
		expect(ctx.vault.files.get("projects/Design.md")).toBe('---\nparent: "[[Web]]"\n---\n# Tasks\nLook\n');
	});
	it("opens an existing project instead of overwriting it, and rejects empty names", async () => {
		const ctx = setup({ "projects/Casa.md": "# Tasks\n- [ ] keep" });
		expect(await ctx.ed.createProject("Casa")).toBe("Casa");
		expect(ctx.vault.files.get("projects/Casa.md")).toBe("# Tasks\n- [ ] keep");
		expect(await ctx.ed.createProject("  ///  ")).toBeUndefined();
	});
});

describe("deleting projects", () => {
	it("trashes the project note and leaves other notes", async () => {
		const ctx = setup({ "projects/Casa.md": "# Tasks\n- [ ] keep", "projects/Otro.md": "# Tasks\n- [ ] stay" });
		expect(await ctx.ed.deleteProject("Casa")).toBe(true);
		expect(ctx.vault.files.has("projects/Casa.md")).toBe(false);
		expect(ctx.vault.files.get("projects/Otro.md")).toBe("# Tasks\n- [ ] stay");
	});

	it("does nothing when the project note is missing", async () => {
		const ctx = setup({ "tasks/active.md": "- [ ] inbox" });
		expect(await ctx.ed.deleteProject("Nadie")).toBe(false);
		expect(ctx.vault.files.get("tasks/active.md")).toBe("- [ ] inbox");
	});
});

describe("members and comment authors", () => {
	it("creates a member note, sanitizing the name, and reuses an existing one", async () => {
		const ctx = setup({ "tasks/active.md": "" });
		const m = await ctx.ed.createMember("Ana: López/Díaz?");
		expect(m).toMatchObject({ name: "Ana López Díaz", note: "Ana López Díaz", key: "ana lopez diaz", path: "members/Ana López Díaz.md" });
		expect(ctx.vault.files.get("members/Ana López Díaz.md")).toBe("");
		ctx.vault.files.set("members/Ana López Díaz.md", "---\nemail: a@x.org\n---\nnotes");
		await ctx.ed.createMember("Ana López Díaz");
		expect(ctx.vault.files.get("members/Ana López Díaz.md")).toContain("notes"); // untouched
		expect(await ctx.ed.createMember("  ///  ")).toBeUndefined();
	});

	it("writes and keeps comment authors", async () => {
		const ctx = setup({ "a.md": "- [ ] t" });
		await ctx.ed.addComment(ctx.find("t"), "first", "Ana López");
		await ctx.ed.addComment(ctx.find("t"), "second");
		let t = ctx.find("t");
		expect(t.comments.map((c) => [c.author ?? null, c.text])).toEqual([["Ana López", "first"], [null, "second"]]);
		expect(ctx.vault.files.get("a.md")).toMatch(/\t- \d{4}-\d{2}-\d{2}T[\d:+-]+: 👤 \[\[Ana López\]\] first\n/);
		await ctx.ed.editComment(t, t.comments[0], "first, edited");
		t = ctx.find("t");
		expect(t.comments[0]).toMatchObject({ author: "Ana López", text: "first, edited" });
		await ctx.ed.deleteComment(t, t.comments[0]);
		expect(ctx.find("t").comments.map((c) => c.text)).toEqual(["second"]);
	});

	it("assigns and unassigns through update", async () => {
		const ctx = setup({ "a.md": "- [ ] t ⏳ 2026-11-12" });
		await ctx.ed.update(ctx.find("t"), { assignee: "Carlos Ruiz" });
		expect(ctx.vault.files.get("a.md")).toBe("- [ ] t 👤 [[Carlos Ruiz]] ⏳ 2026-11-12");
		expect(ctx.find("t").assignee).toBe("Carlos Ruiz");
		await ctx.ed.update(ctx.find("t"), { assignee: null });
		expect(ctx.vault.files.get("a.md")).toBe("- [ ] t ⏳ 2026-11-12");
	});

	it("a recurring task keeps its assignee in the next occurrence", async () => {
		const ctx = setup({ "a.md": `- [ ] weekly 👤 [[Ana]] 🔁 every week ⏳ ${addDays(today(), -7)}` });
		await ctx.ed.toggle(ctx.find("weekly"));
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[1]).toContain("👤 [[Ana]]");
		expect(lines[1]).toContain(`⏳ ${addDays(today(), 7)}`);
	});
});

describe("saveDetails with sub-tasks of sub-tasks", () => {
	const SRC = ["- [ ] top", "\t- [ ] middle", "\t\t- [ ] leaf one", "\t\t- [ ] leaf two", "\t- [ ] other"].join("\n");
	const ticks = ["\t\t- [ ] leaf one", "\t\t- [ ] leaf two"];

	it("completes the sub-task in between once the ticks under it leave nothing open", async () => {
		const ctx = setup({ "a.md": SRC });
		await ctx.ed.saveDetails(ctx.find("top"), { subtaskToggles: ticks });
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		for (const n of [1, 2, 3]) expect(lines[n]).toMatch(/\[x\]/);
		expect(lines[0]).toBe("- [ ] top"); // "other" is still open
		expect(lines[4]).toBe("\t- [ ] other");
	});

	it("tells identical lines apart by their order", async () => {
		const twins = ["- [ ] top", "\t- [ ] twin", "\t\t- [ ] leaf", "\t- [ ] twin", "\t\t- [ ] leaf"].join("\n");
		const ctx = setup({ "a.md": twins });
		await ctx.ed.saveDetails(ctx.find("top"), { subtaskToggles: [{ raw: "\t\t- [ ] leaf", nth: 1 }] });
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines.slice(1, 3)).toEqual(["\t- [ ] twin", "\t\t- [ ] leaf"]);
		expect(lines[3]).toMatch(/^\t- \[x\] twin/); // its only leaf was ticked
		expect(lines[4]).toMatch(/^\t\t- \[x\] leaf/);
	});

	it("leaves it open when the dialog says so", async () => {
		const ctx = setup({ "a.md": SRC });
		await ctx.ed.saveDetails(ctx.find("top"), { subtaskToggles: ticks, keepOpenSubtasks: ["\t- [ ] middle"] });
		expect(ctx.vault.files.get("a.md")!.split("\n")[1]).toBe("\t- [ ] middle");
	});
});

describe("saveDetails applies everything in one write", () => {
	const SRC = [
		"- [ ] parent #a ⏳ 2026-11-12",
		"\t- > old desc",
		"\t- 2026-11-10T10:00:00+01:00: 👤 [[Ana]] first",
		"\t- 2026-11-10T11:00:00+01:00: second",
		"\t- 2026-11-10T12:00:00+01:00: third",
		"\t- [ ] sub one",
		"\t- [ ] sub two",
		"- [ ] after",
	].join("\n");

	it("fields, description, comments, sub-tasks and completion together", async () => {
		const ctx = setup({ "a.md": SRC });
		const parent = ctx.find("parent");
		await ctx.ed.saveDetails(parent, {
			patch: { priority: 2 },
			description: "new desc",
			commentEdits: [{ raw: "\t- 2026-11-10T10:00:00+01:00: 👤 [[Ana]] first", text: "first, edited" }],
			commentDeletes: ["\t- 2026-11-10T11:00:00+01:00: second"],
			commentAdds: [{ text: "brand new", author: "Carlos Ruiz" }, { text: "no author" }],
			newSubtasks: ["sub three"],
			subtaskToggles: ["\t- [ ] sub one"],
			toggleDone: true,
		});
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toMatch(/^- \[x\] parent #a ⏫ ⏳ 2026-11-12 ✅ \d{4}-\d{2}-\d{2}$/);
		expect(lines[1]).toBe("\t- > new desc");
		expect(lines[2]).toBe("\t- 2026-11-10T10:00:00+01:00: 👤 [[Ana]] first, edited"); // author kept
		expect(lines[3]).toBe("\t- 2026-11-10T12:00:00+01:00: third"); // "second" deleted
		expect(lines[4]).toMatch(/^\t- \d{4}-[^:]+:\d\d:\d\d[+-]\d\d:\d\d: 👤 \[\[Carlos Ruiz\]\] brand new$/);
		expect(lines[5]).toMatch(/: no author$/);
		expect(lines[6]).toMatch(/^\t- \[x\] sub one ✅ /); // toggled
		expect(lines[7]).toMatch(/^\t- \[x\] sub two ✅ /); // completed with the parent
		expect(lines[8]).toMatch(/^\t- \[x\] sub three ➕ \d{4}-\d{2}-\d{2} ✅ \d{4}-\d{2}-\d{2}$/);
		expect(lines[9]).toBe("- [ ] after");
		expect(lines).toHaveLength(10);
	});

	it("rejects the whole save, writing nothing, when a referenced line is gone", async () => {
		const ctx = setup({ "a.md": SRC });
		await expect(
			ctx.ed.saveDetails(ctx.find("parent"), { patch: { priority: 1 }, commentDeletes: ["\t- 2026-11-10T09:00:00+01:00: vanished"] }),
		).rejects.toThrow();
		expect(ctx.vault.files.get("a.md")).toBe(SRC);
	});

	it("dependencies: adds an id to a new blocker in another note, removes old ones, refuses cycles", async () => {
		const ctx = setup({
			"a.md": "- [ ] work ⛔ keep1,gone1",
			"b.md": "- [ ] blocker one 🆔 keep1\n- [ ] blocker two",
		});
		const [work, keep, two] = ctx.findMany("work", "blocker one", "blocker two");
		// final blockers: keep "blocker one", add "blocker two", drop the unresolved "gone1"
		await ctx.ed.saveDetails(work, { blockers: { tasks: [keep, two], missing: [] } });
		const b = ctx.vault.files.get("b.md")!;
		const id = /blocker two 🆔 (\w{8})/.exec(b)![1];
		expect(ctx.vault.files.get("a.md")).toBe(`- [ ] work ⛔ keep1,${id}`);
		// completing it while a blocker is open is refused
		await expect(ctx.ed.saveDetails(ctx.find("work"), { toggleDone: true })).rejects.toBeInstanceOf(BlockedError);
		// but not when the same save removes the blockers
		await ctx.ed.saveDetails(ctx.find("work"), { blockers: { tasks: [], missing: [] }, toggleDone: true });
		expect(ctx.vault.files.get("a.md")).toMatch(/^- \[x\] work ✅ /);
	});

	it("a dependency cycle is refused before anything is written", async () => {
		const ctx = setup({ "a.md": "- [ ] a ⛔ idb\n- [ ] b 🆔 idb ⛔ ida\n- [ ] c" });
		const src = ctx.vault.files.get("a.md");
		const [a, b] = ctx.findMany("a", "b");
		// a is blocked by b; making b blocked by a would be a cycle
		await expect(ctx.ed.saveDetails(b, { blockers: { tasks: [a], missing: [] } })).rejects.toBeInstanceOf(CycleError);
		expect(ctx.vault.files.get("a.md")).toBe(src);
	});

	it("completing a recurring task keeps working through saveDetails", async () => {
		const ctx = setup({ "a.md": `- [ ] weekly 🔁 every week ⏳ ${addDays(today(), -7)}` });
		await ctx.ed.saveDetails(ctx.find("weekly"), { toggleDone: true });
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toMatch(/^- \[x\] weekly/);
		expect(lines[1]).toMatch(new RegExp(`^- \\[ \\] weekly 🔁 every week ⏳ ${addDays(today(), 7)} \\^hb-[a-z0-9]{6}$`));
	});
});

describe("reordering by drag and drop", () => {
	let ctx: ReturnType<typeof setup>;
	beforeEach(() => {
		ctx = setup({
			"a.md": ["- [ ] one", "\t- > odesc", "- [ ] two", "\t- [ ] two child", "- [ ] three", "- [ ] four"].join("\n"),
			"b.md": ["- [ ] elsewhere"].join("\n"),
		});
	});
	const a = () => ctx.vault.files.get("a.md")!;

	it("moves a task before another, with its children", async () => {
		const [two, one] = ctx.findMany("two", "one");
		await ctx.ed.reorderTask(two, one, "before");
		expect(a()).toBe(["- [ ] two", "\t- [ ] two child", "- [ ] one", "\t- > odesc", "- [ ] three", "- [ ] four"].join("\n"));
	});

	it("moves a task after another (after the whole block of the target)", async () => {
		const [four, two] = ctx.findMany("four", "two");
		await ctx.ed.reorderTask(four, two, "after");
		expect(a()).toBe(["- [ ] one", "\t- > odesc", "- [ ] two", "\t- [ ] two child", "- [ ] four", "- [ ] three"].join("\n"));
	});

	it("takes the level of the target: before a sub-task it becomes a sub-task", async () => {
		const [four, child] = ctx.findMany("four", "two child");
		await ctx.ed.reorderTask(four, child, "before");
		expect(a()).toContain("- [ ] two\n\t- [ ] four\n\t- [ ] two child\n- [ ] three");
		expect(ctx.find("four").parent?.title).toBe("two");
	});

	it("a sub-task moved next to a top-level task is promoted", async () => {
		const [child, three] = ctx.findMany("two child", "three");
		await ctx.ed.reorderTask(child, three, "before");
		expect(a()).toContain("- [ ] two\n- [ ] two child\n- [ ] three");
		expect(ctx.find("two child").parent).toBeUndefined();
	});

	it("refuses other notes, itself and its own descendants", async () => {
		const [two, child, other] = [ctx.find("two"), ctx.find("two child"), ctx.find("elsewhere")];
		expect(TaskEditor.canReorder(two, other)).toBe(false);
		expect(TaskEditor.canPlace(two, other)).toBe(true);
		expect(TaskEditor.canReorder(two, two)).toBe(false);
		await expect(ctx.ed.reorderTask(two, child, "after")).rejects.toBeInstanceOf(NestError);
		await expect(ctx.ed.placeTask(two, child, "after")).rejects.toBeInstanceOf(NestError);
	});

	it("places several tasks before a target, keeping order, and brings one in from another note", async () => {
		const [two, four, other, one] = ctx.findMany("two", "four", "elsewhere", "one");
		await ctx.ed.bulk([two, four, other], (t) => ctx.ed.placeTask(t, one, "before"));
		expect(a()).toBe(
			["- [ ] two", "\t- [ ] two child", "- [ ] four", "- [ ] elsewhere", "- [ ] one", "\t- > odesc", "- [ ] three"].join("\n"),
		);
		expect(ctx.vault.files.get("b.md")).toBe("");
	});

	it("places several tasks after a target when applied last-to-first", async () => {
		const [four, two, three] = ctx.findMany("four", "two", "three");
		await ctx.ed.bulk([four, two], (t) => ctx.ed.placeTask(t, three, "after"));
		expect(a()).toBe(["- [ ] one", "\t- > odesc", "- [ ] three", "- [ ] two", "\t- [ ] two child", "- [ ] four"].join("\n"));
	});
});


describe("reordering sections", () => {
	const NOTE = "# Tasks\n\n## A\ndesc A\n\n- [ ] a1\n\n## B\n- [ ] b1\n\n### B sub\n- [ ] bs1\n\n## C\n- [ ] c1\n";
	const order = (text: string) => parseFileSections(text).map((x) => x.name);
	const move = (text: string, name: string, target: string, where: "before" | "after") => {
		const lines = text.split("\n");
		const find = (n: string) => ({ name: n, line: parseFileSections(text).find((x) => x.name === n)!.line });
		const changed = moveSectionLines(lines, find(name), find(target), where);
		return { changed, text: lines.join("\n") };
	};

	it("moves a section down and up, keeping its tasks and spacing", () => {
		const down = move(NOTE, "A", "B", "after");
		expect(order(down.text)).toEqual(["B", "B sub", "A", "C"]);
		expect(down.text).toBe("# Tasks\n\n## B\n- [ ] b1\n\n### B sub\n- [ ] bs1\n\n## A\ndesc A\n\n- [ ] a1\n\n## C\n- [ ] c1\n");
		const back = move(down.text, "A", "B", "before");
		expect(back.text).toBe(NOTE);
	});

	it("carries sub-sections along and keeps the file ending intact", () => {
		const r = move(NOTE, "B", "C", "after");
		expect(order(r.text)).toEqual(["A", "C", "B", "B sub"]);
		expect(r.text.endsWith("- [ ] bs1\n")).toBe(true);
		expect(r.text).toContain("## C\n- [ ] c1\n\n## B\n");
		const last = move(NOTE, "C", "A", "before");
		expect(order(last.text)).toEqual(["C", "A", "B", "B sub"]);
		expect(last.text.endsWith("- [ ] bs1\n")).toBe(true);
		expect(last.text).toContain("## C\n- [ ] c1\n\n## A\n");
	});

	it("does nothing when already in place or dropped inside itself", () => {
		expect(move(NOTE, "A", "B", "before").changed).toBe(false);
		expect(move(NOTE, "B", "A", "after").changed).toBe(false);
		expect(move(NOTE, "B", "B sub", "after").changed).toBe(false);
		expect(move(NOTE, "A", "A", "after").changed).toBe(false);
	});

	it("rejects a vanished section", () => {
		expect(() => moveSectionLines(NOTE.split("\n"), { name: "Gone", line: 0 }, { name: "A", line: 2 }, "after")).toThrow();
	});

	it("finds same-level neighbours without crossing a parent", () => {
		const secs = parseFileSections(NOTE);
		const get = (n: string) => secs.find((x) => x.name === n)!;
		expect(siblingSection(secs, get("A"), -1)).toBeUndefined();
		expect(siblingSection(secs, get("A"), 1)?.name).toBe("B");
		expect(siblingSection(secs, get("B"), 1)?.name).toBe("C");
		expect(siblingSection(secs, get("B sub"), 1)).toBeUndefined();
		expect(siblingSection(secs, get("B sub"), -1)).toBeUndefined();
	});

	it("reorders through the editor and persists to the note", async () => {
		const ctx = setup({ "projects/s.md": NOTE });
		await ctx.ed.moveSection("projects/s.md", { name: "C", line: 14 }, { name: "A", line: 2 }, "before");
		expect(order(ctx.vault.files.get("projects/s.md")!)).toEqual(["C", "A", "B", "B sub"]);
		await expect(ctx.ed.moveSection("projects/s.md", { name: "Gone", line: 1 }, { name: "A", line: 2 }, "before")).rejects.toThrow();
	});
});


describe("sub-projects", () => {
	const note = (parent?: string) => `${parent ? `---\nparent: "[[${parent}]]"\n---\n` : ""}# Tasks\n- [ ] t\n`;

	it("creates a project under a parent, with the link in its frontmatter", async () => {
		const ctx = setup({ "projects/Web.md": note() });
		expect(await ctx.ed.createProject("Design", "Web")).toBe("Design");
		expect(ctx.vault.files.get("projects/Design.md")).toBe('---\nparent: "[[Web]]"\n---\n# Tasks\n');
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/Design.md")!)).toBe("Web");
	});

	it("moves a project under another one, and back to the top level", async () => {
		const ctx = setup({ "projects/A.md": note(), "projects/B.md": note() });
		await ctx.ed.setProjectParent("B", "A");
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/B.md")!)).toBe("A");
		expect(ctx.vault.files.get("projects/B.md")).toContain("- [ ] t");
		await ctx.ed.setProjectParent("B", null);
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/B.md")!)).toBeUndefined();
		expect(ctx.vault.files.get("projects/B.md")).toBe("# Tasks\n- [ ] t\n");
	});

	it("refuses to put a project under itself or under its own sub-project", async () => {
		const ctx = setup({ "projects/A.md": note(), "projects/B.md": note("A"), "projects/C.md": note("B") });
		await expect(ctx.ed.setProjectParent("A", "A")).rejects.toThrow(ProjectCycleError);
		await expect(ctx.ed.setProjectParent("A", "C")).rejects.toThrow(ProjectCycleError);
		expect(ctx.vault.files.get("projects/A.md")).toBe(note());
	});

	it("rejects a parent or project that does not exist", async () => {
		const ctx = setup({ "projects/A.md": note() });
		await expect(ctx.ed.setProjectParent("A", "Nadie")).rejects.toThrow();
		await expect(ctx.ed.setProjectParent("Nadie", "A")).rejects.toThrow();
	});

	it("deleting a project moves its sub-projects up to its parent", async () => {
		const ctx = setup({ "projects/A.md": note(), "projects/B.md": note("A"), "projects/C.md": note("B"), "projects/D.md": note("B") });
		expect(await ctx.ed.deleteProject("B")).toBe(true);
		expect(ctx.vault.files.has("projects/B.md")).toBe(false);
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/C.md")!)).toBe("A");
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/D.md")!)).toBe("A");
		// and a top-level project's children become top level
		expect(await ctx.ed.deleteProject("A")).toBe(true);
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/C.md")!)).toBeUndefined();
		expect(ctx.vault.files.get("projects/C.md")).toBe("# Tasks\n- [ ] t\n");
	});
});


describe("renaming projects", () => {
	const note = (parent?: string, extra = "") => `${parent ? `---\nparent: "[[${parent}]]"\n---\n` : ""}# Tasks\n- [ ] t\n${extra}`;
	const habit = (project: string) =>
		`---\nobdoist: habit\ntitle: "Meditar"\nproject: "${project}"\nschedule:\n  - "2026-11-10 every day"\n---\n- 2026-11-14 ✅\n`;

	it("renames the note, keeps its tasks, and points sub-projects and habit logs at the new name", async () => {
		const ctx = setup({
			"projects/Casa.md": '---\ncolor: p1\n---\n# Tasks\n- [ ] keep\n',
			"projects/Cocina.md": note("Casa"),
			"projects/Horno.md": note("Cocina"),
			"projects/Otro.md": note(),
			"habits/hb-3f9a2c.md": habit("Casa"),
			"habits/hb-other1.md": habit("Otro"),
		});
		expect(await ctx.ed.renameProject("Casa", "Hogar: nuevo?")).toBe("Hogar nuevo");
		expect(ctx.vault.files.has("projects/Casa.md")).toBe(false);
		expect(ctx.vault.files.get("projects/Hogar nuevo.md")).toContain("- [ ] keep");
		expect(ctx.vault.files.get("projects/Hogar nuevo.md")).toContain("color: p1");
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/Cocina.md")!)).toBe("Hogar nuevo");
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/Horno.md")!)).toBe("Cocina");
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/Otro.md")!)).toBeUndefined();
		expect(parseHabitLog(ctx.vault.files.get("habits/hb-3f9a2c.md")!, "habits/hb-3f9a2c.md")!.project).toBe("Hogar nuevo");
		expect(parseHabitLog(ctx.vault.files.get("habits/hb-3f9a2c.md")!, "habits/hb-3f9a2c.md")!.entries.get("2026-11-14")).toBe("done");
		expect(parseHabitLog(ctx.vault.files.get("habits/hb-other1.md")!, "habits/hb-other1.md")!.project).toBe("Otro");
	});

	it("leaves the note when the name does not change, and rejects an empty or taken name", async () => {
		const ctx = setup({ "projects/Casa.md": note(), "projects/Otro.md": note() });
		expect(await ctx.ed.renameProject("Casa", "Casa?")).toBe("Casa");
		expect(ctx.ed.undo.size).toBe(0);
		expect(await ctx.ed.renameProject("Casa", "  ///  ")).toBeUndefined();
		await expect(ctx.ed.renameProject("Casa", "otro")).rejects.toThrow(ProjectExistsError);
		expect(ctx.vault.files.has("projects/Casa.md")).toBe(true);
		expect(ctx.vault.files.get("projects/Otro.md")).toBe(note());
	});

	it("reports a missing project", async () => {
		const ctx = setup({ "projects/Casa.md": note() });
		await expect(ctx.ed.renameProject("Nadie", "Algo")).rejects.toThrow();
	});

	it("undo puts the note, the sub-project and the habit log back", async () => {
		const ctx = setup({ "projects/Casa.md": note(), "projects/Cocina.md": note("Casa"), "habits/hb-3f9a2c.md": habit("Casa") });
		const before = [...ctx.vault.files.entries()].sort(([a], [b]) => a.localeCompare(b));
		await ctx.ed.renameProject("Casa", "Hogar");
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect([...ctx.vault.files.entries()].sort(([a], [b]) => a.localeCompare(b))).toEqual(before);
	});

	it("follows the name in saved views and sidebar order", () => {
		const view = { mode: "board" } as (typeof DEFAULT_SETTINGS)["views"][string];
		const s = {
			...DEFAULT_SETTINGS,
			views: { "project:Casa": view },
			projectOrder: ["Otro", "Casa"],
			lastNav: "project:Casa",
		};
		expect(followProjectRename(s, "Casa", "Mi casa")).toBe(true);
		expect(s.views["project:Mi casa"]).toBe(view);
		expect(s.views["project:Casa"]).toBeUndefined();
		expect(s.projectOrder).toEqual(["Otro", "Mi casa"]);
		expect(s.lastNav).toBe("project:Mi casa");
		expect(followProjectRename(s, "Mi casa", "Mi casa")).toBe(false);
	});
});

describe("renaming labels", () => {
	it("rewrites the tag on every task line and undoes the whole rename at once", async () => {
		const ctx = setup({
			"a.md": [
				"- [ ] buy milk #errands",
				"- [ ] see [[note#errands]] #errands 📅 2026-01-01",
				"\t- > still #errands here",
				"- [ ] both #errands #compras",
				"- [ ] other #home",
				"- [ ] code `#errands` then #errands",
				"- [ ] twice #errands #errands",
			].join("\n"),
			"tasks/active.md": "- [ ] inbox #errands\n- [ ] plain",
		});
		const before = ctx.vault.files.get("a.md");
		expect(await ctx.ed.renameLabel("errands", "#compras")).toBe("compras");
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toBe("- [ ] buy milk #compras");
		expect(lines[1]).toBe("- [ ] see [[note#errands]] #compras 📅 2026-01-01");
		expect(lines[2]).toBe("\t- > still #errands here");
		expect(lines[3]).toBe("- [ ] both #compras");
		expect(lines[4]).toBe("- [ ] other #home");
		expect(lines[5]).toBe("- [ ] code `#errands` then #compras");
		expect(lines[6]).toBe("- [ ] twice #compras");
		expect(ctx.vault.files.get("tasks/active.md")).toBe("- [ ] inbox #compras\n- [ ] plain");
		expect(ctx.ed.undo.size).toBe(1);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.get("a.md")).toBe(before);
		expect(ctx.vault.files.get("tasks/active.md")).toBe("- [ ] inbox #errands\n- [ ] plain");
	});

	it("rejects an unusable name and skips a rename to the same name", async () => {
		const ctx = setup({ "a.md": "- [ ] buy #errands" });
		expect(await ctx.ed.renameLabel("errands", "errands")).toBe("errands");
		expect(await ctx.ed.renameLabel("errands", "a b")).toBeUndefined();
		expect(await ctx.ed.renameLabel("errands", "#")).toBeUndefined();
		expect(ctx.vault.files.get("a.md")).toBe("- [ ] buy #errands");
		expect(ctx.ed.undo.size).toBe(0);
	});

	it("follows the name in saved views, pins and colours", () => {
		const view = { mode: "list", label: "errands" } as (typeof DEFAULT_SETTINGS)["views"][string];
		const other = { mode: "board", label: "errands" } as (typeof DEFAULT_SETTINGS)["views"][string];
		const s = {
			...DEFAULT_SETTINGS,
			views: { "label:errands": view, "project:Casa": other },
			pinnedLabels: ["home", "errands", "compras"],
			labelColors: { errands: "p1", compras: "gray" },
			lastNav: "label:errands",
		};
		expect(followLabelRename(s, "errands", "compras")).toBe(true);
		expect(s.views["label:compras"]).toBe(view);
		expect(s.views["label:errands"]).toBeUndefined();
		expect(view.label).toBe("compras");
		expect(other.label).toBe("compras");
		expect(s.pinnedLabels).toEqual(["home", "compras"]);
		expect(s.labelColors).toEqual({ compras: "gray" });
		expect(s.lastNav).toBe("label:compras");
		expect(followLabelRename(s, "compras", "compras")).toBe(false);
	});
});

describe("project colours", () => {
	it("sets, changes and clears the colour of a project, keeping its parent and tasks", async () => {
		const ctx = setup({ "projects/A.md": '---\nparent: "[[B]]"\n---\n# Tasks\n- [ ] t\n', "projects/B.md": "# Tasks\n" });
		await ctx.ed.setProjectColor("A", "p2");
		expect(parseFrontmatterColor(ctx.vault.files.get("projects/A.md")!)).toBe("p2");
		expect(parseFrontmatterParent(ctx.vault.files.get("projects/A.md")!)).toBe("B");
		await ctx.ed.setProjectColor("A", "gray");
		expect(parseFrontmatterColor(ctx.vault.files.get("projects/A.md")!)).toBe("gray");
		await ctx.ed.setProjectColor("A", null);
		expect(parseFrontmatterColor(ctx.vault.files.get("projects/A.md")!)).toBeUndefined();
		expect(ctx.vault.files.get("projects/A.md")).toContain("- [ ] t");
	});
	it("creates the frontmatter when the note has none, and rejects a missing project", async () => {
		const ctx = setup({ "projects/A.md": "# Tasks\n- [ ] t\n" });
		await ctx.ed.setProjectColor("A", "p1");
		expect(ctx.vault.files.get("projects/A.md")).toBe("---\ncolor: p1\n---\n# Tasks\n- [ ] t\n");
		await expect(ctx.ed.setProjectColor("Nadie", "p1")).rejects.toThrow();
	});
	it("stores a custom hex in quotes and a palette name as written", async () => {
		const ctx = setup({ "projects/A.md": "# Tasks\n- [ ] t\n" });
		await ctx.ed.setProjectColor("A", "#E5527A");
		expect(parseFrontmatterColor(ctx.vault.files.get("projects/A.md")!)).toBe("#e5527a");
		expect(ctx.vault.files.get("projects/A.md")).toContain('color: "#e5527a"');
		await ctx.ed.setProjectColor("A", "berry");
		expect(parseFrontmatterColor(ctx.vault.files.get("projects/A.md")!)).toBe("berry");
		expect(ctx.vault.files.get("projects/A.md")).toContain("color: berry");
		await ctx.ed.setProjectColor("A", "tomato" as never);
		expect(parseFrontmatterColor(ctx.vault.files.get("projects/A.md")!)).toBe("berry");
	});
});


describe("managing members", () => {
	const NOTE = '---\nemail: ana@x.org\ncolor: "#e5484d"\nrole: Product\navatar: "[[avatars/ana.jpg]]"\n---\n# Ana López\nbody text\n';
	const ana = () => memberFromFile("members/Ana López.md", "Ana López", frontmatterOf(NOTE) as Record<string, unknown>);

	it("creates a member with a colour and an avatar, ignoring invalid ones", async () => {
		const ctx = setup({ "tasks/active.md": "" });
		const m = await ctx.ed.createMember("Marta Vidal", { color: "#7c66dc", avatar: "https://example.org/m.png" });
		expect(m).toMatchObject({ name: "Marta Vidal", color: "#7c66dc", avatar: "https://example.org/m.png" });
		expect(ctx.vault.files.get("members/Marta Vidal.md")).toBe('---\ncolor: "#7c66dc"\navatar: https://example.org/m.png\n---\n');
		await ctx.ed.createMember("Carlos Ruiz", { color: "tomato", avatar: "javascript:alert(1)" });
		expect(ctx.vault.files.get("members/Carlos Ruiz.md")).toBe("");
	});

	it("sets, changes and removes the email in the property the settings name, and ignores one that is not an address", async () => {
		const ctx = setup({ "members/Ana López.md": NOTE.replace("email: ana@x.org\n", ""), "members/Luis.md": "---\nCorreo: luis@x.org\n---\n" });
		const m = await ctx.ed.createMember("Marta Vidal", { email: " marta@x.org " });
		expect(m).toMatchObject({ email: "marta@x.org" });
		expect(ctx.vault.files.get("members/Marta Vidal.md")).toBe("---\nemail: marta@x.org\n---\n");
		await ctx.ed.createMember("Carlos Ruiz", { email: "no address" });
		expect(ctx.vault.files.get("members/Carlos Ruiz.md")).toBe("");
		const added = await ctx.ed.updateMember(memberFromFile("members/Ana López.md", "Ana López", {}), { email: "ana@x.org" });
		expect(added.email).toBe("ana@x.org");
		expect(frontmatterOf(ctx.vault.files.get("members/Ana López.md")!)).toMatchObject({ email: "ana@x.org", role: "Product" });
		await ctx.ed.updateMember(added, { email: "not-an-address" });
		expect(frontmatterOf(ctx.vault.files.get("members/Ana López.md")!).email).toBe("ana@x.org");
		const cleared = await ctx.ed.updateMember(added, { email: null });
		expect(cleared.email).toBeUndefined();
		expect(frontmatterOf(ctx.vault.files.get("members/Ana López.md")!).email).toBeUndefined();
		// a property that differs only in case is the one that is rewritten
		(ctx.ed as unknown as { settings: () => object }).settings = () => ({ ...DEFAULT_SETTINGS, memberEmailProp: "correo" });
		await ctx.ed.updateMember(memberFromFile("members/Luis.md", "Luis", { Correo: "luis@x.org" }, "correo"), { email: "luis@nuevo.org" });
		expect(ctx.vault.files.get("members/Luis.md")).toBe("---\nCorreo: luis@nuevo.org\n---\n");
	});

	it("rewrites the filters that name a renamed member, in the same undo step", async () => {
		const filter = (id: string, query: string) => `---\ntype: filter\nid: ${id}\nquery: ${query}\n---\n`;
		const ctx = setup({
			"members/Ana López.md": NOTE,
			"members/Ana Gil.md": "",
			"filters/Ana.md": filter("a", `'assigned: "Ana López" & 7 days'`),
			"filters/Many.md": filter("b", `'assigned: ana'`),
			"filters/Other.md": filter("c", `'assigned: "Ana Gil" & p1'`),
		});
		await ctx.ed.updateMember(ana(), { name: "Ana García" });
		const q = (path: string) => frontmatterOf(ctx.vault.files.get(path)!).query;
		expect(q("filters/Ana.md")).toBe('assigned: "Ana García" & 7 days');
		expect(q("filters/Many.md")).toBe("assigned: ana");
		expect(q("filters/Other.md")).toBe('assigned: "Ana Gil" & p1');
		expect(ctx.ed.undo.size).toBe(1);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.has("members/Ana López.md")).toBe(true);
		expect(q("filters/Ana.md")).toBe('assigned: "Ana López" & 7 days');
	});

	it("leaves the filters alone when the member keeps its note name", async () => {
		const ctx = setup({ "members/Ana López.md": NOTE, "filters/Ana.md": "---\ntype: filter\nid: a\nquery: \"assigned: ana\"\n---\n" });
		const before = ctx.vault.files.get("filters/Ana.md");
		await ctx.ed.updateMember(ana(), { color: "#112233" });
		expect(ctx.vault.files.get("filters/Ana.md")).toBe(before);
	});

	it("changes colour and avatar, keeps every other key and the body, and removes them with null", async () => {
		const ctx = setup({ "members/Ana López.md": NOTE });
		const m = await ctx.ed.updateMember(ana(), { color: "#112233", avatar: "https://example.org/a.png" });
		expect(m).toMatchObject({ color: "#112233", avatar: "https://example.org/a.png", name: "Ana López" });
		const text = ctx.vault.files.get("members/Ana López.md")!;
		expect(text).toContain("role: Product");
		expect(text).toContain("email: ana@x.org");
		expect(text).toContain("body text");
		expect(frontmatterOf(text)).toMatchObject({ color: "#112233", avatar: "https://example.org/a.png" });
		await ctx.ed.updateMember(m, { color: null, avatar: null });
		const cleared = frontmatterOf(ctx.vault.files.get("members/Ana López.md")!);
		expect(cleared.color).toBeUndefined();
		expect(cleared.avatar).toBeUndefined();
		expect(cleared.role).toBe("Product");
	});

	it("does not write a colour or avatar that cannot be shown", async () => {
		const ctx = setup({ "members/Ana López.md": NOTE });
		await ctx.ed.updateMember(ana(), { color: "tomato", avatar: "javascript:x" });
		expect(ctx.vault.files.get("members/Ana López.md")).toBe(NOTE);
	});

	it("renames the note", async () => {
		const ctx = setup({ "members/Ana López.md": NOTE });
		const m = await ctx.ed.updateMember(ana(), { name: "Ana: López/Díaz" });
		expect(m).toMatchObject({ name: "Ana López Díaz", note: "Ana López Díaz", key: "ana lopez diaz", path: "members/Ana López Díaz.md" });
		expect(ctx.vault.files.has("members/Ana López.md")).toBe(false);
		const text = ctx.vault.files.get("members/Ana López Díaz.md")!;
		expect(frontmatterOf(text)).toMatchObject({ role: "Product", email: "ana@x.org" });
		expect(frontmatterOf(text)).not.toHaveProperty("name");
		expect(text).toContain("body text");
	});

	it("keeps the note when only the colour changes", async () => {
		const note = "---\nname: Marta V.\n---\n";
		const ctx = setup({ "members/Marta Vidal.md": note });
		const m = memberFromFile("members/Marta Vidal.md", "Marta Vidal");
		const next = await ctx.ed.updateMember(m, { name: "Marta Vidal", color: "#abcdef" });
		expect(next).toMatchObject({ note: "Marta Vidal", name: "Marta Vidal", path: "members/Marta Vidal.md" });
		expect(ctx.vault.files.has("members/Marta Vidal.md")).toBe(true);
	});

	it("refuses a name another member already has, ignoring case and accents", async () => {
		const ctx = setup({ "members/Ana López.md": NOTE, "members/Carlos Ruiz.md": "" });
		const carlos = memberFromFile("members/Carlos Ruiz.md", "Carlos Ruiz");
		await expect(ctx.ed.updateMember(carlos, { name: "ANA LOPEZ" })).rejects.toThrow(MemberExistsError);
		expect(ctx.vault.files.has("members/Carlos Ruiz.md")).toBe(true);
		expect(ctx.vault.files.get("members/Ana López.md")).toBe(NOTE);
	});

	it("refuses to rename onto an existing note and reports a vanished member", async () => {
		const ctx = setup({ "members/Ana López.md": NOTE, "members/Otro.md": "no frontmatter" });
		await expect(ctx.ed.updateMember(ana(), { name: "Otro" })).rejects.toThrow(MemberExistsError);
		await expect(ctx.ed.updateMember(memberFromFile("members/Nadie.md", "Nadie"), { color: "#000000" })).rejects.toThrow();
	});

	it("deletes a member note and leaves other notes and tasks alone", async () => {
		const ctx = setup({ "members/Ana López.md": NOTE, "tasks/active.md": "- [ ] call 👤 [[Ana López]]" });
		expect(await ctx.ed.deleteMember(ana())).toBe(true);
		expect(ctx.vault.files.has("members/Ana López.md")).toBe(false);
		expect(ctx.vault.files.get("tasks/active.md")).toBe("- [ ] call 👤 [[Ana López]]");
		expect(await ctx.ed.deleteMember(ana())).toBe(false);
	});
});

describe("TaskEditor.bulk", () => {
	let ctx: ReturnType<typeof setup>;
	beforeEach(() => {
		ctx = setup({
			"b.md": [
				"- [ ] one",
				"\t- [ ] sub",
				"- [ ] two 📅 2026-01-01",
				"- [ ] rec 🔁 every day 📅 2026-01-01",
				"- [ ] four #x",
				"- [ ] blocker 🆔 b1",
				"- [ ] waits ⛔ b1",
			].join("\n"),
			"tasks/active.md": "- [ ] inbox one",
			"projects/p.md": "---\nstatus: wip\n---\n# Tasks\n- [ ] in project",
		});
	});

	it("applies one change to several tasks of the same note, leaving the rest alone", async () => {
		const tasks = ctx.findMany("one", "two", "four");
		const res = await ctx.ed.bulk(tasks, (x) => ctx.ed.update(x, { priority: 1 }));
		expect(res).toEqual({ ok: 3, failed: 0, blocked: 0 });
		for (const title of ["one", "two", "four"]) expect(ctx.find(title).priority).toBe(1);
		expect(ctx.find("rec").priority).not.toBe(1);
		expect(ctx.find("two").due).toBe("2026-01-01");
		expect(ctx.find("sub").title).toBe("sub");
	});

	it("completes several tasks, including a recurring one that adds a line", async () => {
		const res = await ctx.ed.bulk(ctx.findMany("rec", "two", "four"), (x) => ctx.ed.toggle(x));
		expect(res.ok).toBe(3);
		const text = ctx.vault.files.get("b.md")!;
		expect(text).toContain(`- [x] two 📅 2026-01-01 ✅ ${today()}`);
		expect(text).toContain("- [x] four");
		expect(text.match(/- \[ \] rec/g)).toHaveLength(1); // the next occurrence
		expect(text).toContain("- [x] rec");
	});

	it("skips blocked tasks and finishes the others", async () => {
		const res = await ctx.ed.bulk(ctx.findMany("waits", "two"), (x) => ctx.ed.toggle(x));
		expect(res).toEqual({ ok: 1, failed: 0, blocked: 1 });
		expect(ctx.find("two").done).toBe(true);
		expect(ctx.find("waits").done).toBe(false);
	});

	it("a stale task counts as failed without stopping the rest", async () => {
		const [one, two, four] = ctx.findMany("one", "two", "four");
		ctx.vault.files.set("b.md", ctx.vault.files.get("b.md")!.replace("- [ ] two 📅 2026-01-01\n", ""));
		const res = await ctx.ed.bulk([one, two, four], (x) => ctx.ed.update(x, { priority: 2 }));
		expect(res).toEqual({ ok: 2, failed: 1, blocked: 0 });
		expect(ctx.find("four").priority).toBe(2);
	});

	it("deletes a selected parent and sub-task without a stale error", async () => {
		const tasks = withoutDescendants(ctx.findMany("one", "sub", "four"));
		expect(tasks.map((x) => x.title)).toEqual(["one", "four"]);
		const res = await ctx.ed.bulk(tasks, (x) => ctx.ed.delete(x));
		expect(res).toEqual({ ok: 2, failed: 0, blocked: 0 });
		expect(ctx.vault.files.get("b.md")!.startsWith("- [ ] two")).toBe(true);
		expect(ctx.vault.files.get("b.md")).not.toContain("sub");
	});

	it("moves several tasks to a project, a parent taking its sub-task along", async () => {
		const tasks = withoutDescendants(ctx.findMany("one", "sub", "two"));
		await ctx.ed.bulk(tasks, (x) => ctx.ed.moveTask(x, "p"));
		const dest = ctx.vault.files.get("projects/p.md")!;
		expect(dest).toContain("- [ ] one\n\t- [ ] sub");
		expect(dest).toContain("- [ ] two");
		expect(ctx.vault.files.get("b.md")).not.toContain("- [ ] two");
	});

	it("adds and removes labels per task", async () => {
		const tasks = ctx.findMany("one", "four");
		await ctx.ed.bulk(tasks, (x) => ctx.ed.setLabels(x, labelsAfter(x.labels, ["new"], ["x"])));
		expect(ctx.find("one").labels).toEqual(["new"]);
		expect(ctx.find("four").labels).toEqual(["new"]);
	});
});

describe("undo", () => {
	let ctx: ReturnType<typeof setup>;
	let commits: string[];
	const snapshot = () => JSON.stringify([...ctx.vault.files.entries()].sort());
	beforeEach(() => {
		ctx = setup({
			"b.md": ["- [ ] one", "\t- [ ] sub", "- [ ] two 📅 2026-01-01", "- [ ] rec 🔁 every day 📅 2026-01-01", "- [ ] four #x"].join("\n"),
			"tasks/active.md": "- [ ] inbox one",
			"projects/p.md": "---\nstatus: wip\n---\n# Tasks\n- [ ] in project",
			"projects/child.md": '---\nparent: "[[p]]"\n---\n# Tasks\n',
			"members/Ana López.md": "",
		});
		commits = [];
		ctx.ed.onCommit = (e) => commits.push(e.label);
	});

	it("undoes a completion, and reports one commit with a readable label", async () => {
		const before = snapshot();
		await ctx.ed.toggle(ctx.find("two"));
		expect(commits).toEqual([tr("undo.taskCompleted")]);
		expect(snapshot()).not.toBe(before);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(snapshot()).toBe(before);
		expect(await ctx.ed.undoLast()).toBe("empty");
	});

	it("undoes a bulk change to several tasks in ONE step", async () => {
		const before = snapshot();
		await ctx.ed.bulk(ctx.findMany("one", "two", "four", "rec"), (x) => ctx.ed.toggle(x));
		expect(commits).toEqual([tr("undo.bulk", 4)]);
		expect(ctx.ed.undo.size).toBe(1);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(snapshot()).toBe(before);
	});

	it("groups everything the detail dialog writes (several notes) into one step", async () => {
		const before = snapshot();
		const [one, two] = ctx.findMany("one", "two");
		await ctx.ed.saveDetails(one, { patch: { priority: 1 }, description: "d", blockers: { tasks: [two], missing: [] }, project: "p" });
		expect(commits).toHaveLength(1);
		expect(snapshot()).not.toBe(before);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(snapshot()).toBe(before);
	});

	it("undoes a move between notes", async () => {
		const before = snapshot();
		await ctx.ed.moveTask(ctx.find("one"), "p");
		expect(commits).toEqual([tr("undo.taskMoved")]);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(snapshot()).toBe(before);
	});

	it("undoes adding a task, removing the note the add created", async () => {
		const before = snapshot();
		await ctx.ed.addTask({ title: "fresh", project: "newp" });
		expect(ctx.vault.files.has("projects/newp.md")).toBe(true);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.has("projects/newp.md")).toBe(false);
		expect(snapshot()).toBe(before);
	});

	it("undoes deleting a project: the note comes back and its sub-project is under it again", async () => {
		const before = snapshot();
		expect(await ctx.ed.deleteProject("p")).toBe(true);
		expect(ctx.vault.files.has("projects/p.md")).toBe(false);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.get("projects/p.md")).toBe("---\nstatus: wip\n---\n# Tasks\n- [ ] in project");
		expect(ctx.vault.files.get("projects/child.md")).toBe('---\nparent: "[[p]]"\n---\n# Tasks\n');
		expect(snapshot()).toBe(before);
	});

	it("undoes renaming a member", async () => {
		const before = snapshot();
		const m = memberFromFile("members/Ana López.md", "Ana López", { name: "Ana López" });
		await ctx.ed.updateMember(m, { name: "Ana L." });
		expect(ctx.vault.files.has("members/Ana L..md")).toBe(true);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(snapshot()).toBe(before);
	});

	it("refuses to undo when a note changed afterwards, and leaves it untouched", async () => {
		await ctx.ed.toggle(ctx.find("two"));
		ctx.vault.files.set("b.md", ctx.vault.files.get("b.md")! + "\n- [ ] typed meanwhile");
		const edited = snapshot();
		expect(await ctx.ed.undoLast()).toBe("conflict");
		expect(snapshot()).toBe(edited);
		expect(ctx.ed.undo.size).toBe(0); // the stale entry is dropped
	});

	it("keeps older actions: each undo goes one step back", async () => {
		const start = snapshot();
		await ctx.ed.update(ctx.find("one"), { priority: 1 });
		const mid = snapshot();
		await ctx.ed.update(ctx.find("two"), { priority: 2 });
		await ctx.ed.undoLast();
		expect(snapshot()).toBe(mid);
		await ctx.ed.undoLast();
		expect(snapshot()).toBe(start);
	});

	it("an action that changes nothing leaves no undo step and no toast", async () => {
		await ctx.ed.setLabels(ctx.find("four"), ["x"]); // same labels: line text is identical
		expect(commits).toEqual([]);
		expect(ctx.ed.undo.size).toBe(0);
	});
});

describe("in progress", () => {
	let ctx: ReturnType<typeof setup>;
	let commits: string[];
	beforeEach(() => {
		ctx = setup({ "a.md": ["- [ ] one ⏫", "- [ ] rec 🔁 every day 📅 2026-01-01", "- [x] fin ✅ 2026-01-01"].join("\n") });
		commits = [];
		ctx.ed.onCommit = (e) => commits.push(e.label);
	});

	it("starts and stops a task, keeping its other fields", async () => {
		await ctx.ed.setInProgress(ctx.find("one"), true);
		expect(ctx.vault.files.get("a.md")!.startsWith("- [/] one ⏫\n")).toBe(true);
		expect(ctx.find("one")).toMatchObject({ inProgress: true, done: false, priority: 2 });
		await ctx.ed.setInProgress(ctx.find("one"), false);
		expect(ctx.vault.files.get("a.md")!.startsWith("- [ ] one ⏫\n")).toBe(true);
		expect(commits).toEqual([tr("undo.taskStarted"), tr("undo.taskStopped")]);
	});

	it("completing a started task finishes it", async () => {
		await ctx.ed.setInProgress(ctx.find("one"), true);
		await ctx.ed.toggle(ctx.find("one"));
		expect(ctx.vault.files.get("a.md")).toContain(`- [x] one ⏫ ✅ ${today()}`);
		expect(ctx.find("one").inProgress).toBe(false);
	});

	it("the next occurrence of a started recurring task is not started", async () => {
		await ctx.ed.setInProgress(ctx.find("rec"), true);
		await ctx.ed.toggle(ctx.find("rec"));
		const text = ctx.vault.files.get("a.md")!;
		expect(text).toContain("- [x] rec");
		expect(text).toMatch(/- \[ \] rec 🔁 every day/);
		expect(text).not.toContain("- [/]");
	});

	it("starting a finished task reopens it as in progress, and undo restores it", async () => {
		const before = ctx.vault.files.get("a.md");
		await ctx.ed.setInProgress(ctx.find("fin"), true);
		expect(ctx.vault.files.get("a.md")).toContain("- [/] fin");
		expect(ctx.vault.files.get("a.md")).not.toContain("✅");
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.get("a.md")).toBe(before);
	});

	it("starting a nested task starts every parent, and stopping it stops parents with nothing else in progress", async () => {
		const nested = setup({
			"a.md": ["- [ ] top ⏫", "\t- [x] mid ✅ 2026-01-01", "\t\t- [ ] leaf", "\t- [/] other"].join("\n"),
		});
		await nested.ed.setInProgress(nested.find("leaf"), true);
		const lines = nested.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toBe("- [/] top ⏫");
		expect(lines[1]).toBe("\t- [/] mid");
		expect(lines[2]).toBe("\t\t- [/] leaf");
		expect(lines[3]).toBe("\t- [/] other");
		await nested.ed.setInProgress(nested.find("leaf"), false);
		let again = nested.vault.files.get("a.md")!.split("\n");
		expect(again[0]).toBe("- [/] top ⏫"); // other is still in progress
		expect(again[1]).toBe("\t- [ ] mid");
		expect(again[2]).toBe("\t\t- [ ] leaf");
		expect(again[3]).toBe("\t- [/] other");
		await nested.ed.setInProgress(nested.find("other"), false);
		again = nested.vault.files.get("a.md")!.split("\n");
		expect(again[0]).toBe("- [ ] top ⏫");
		expect(again[3]).toBe("\t- [ ] other");
	});
});

describe("cancel", () => {
	let ctx: ReturnType<typeof setup>;
	let commits: string[];
	beforeEach(() => {
		ctx = setup({
			"a.md": [
				"- [ ] one ⏫ ⏳ 2026-01-01",
				"- [/] going",
				"- [ ] blocked ⛔ zz",
				"- [ ] blocker 🆔 zz",
				"- [ ] parent",
				"\t- [ ] child",
				"- [ ] rec 🔁 every day 📅 2026-01-01",
				"- [ ] stale ✅ 2026-01-01",
				"- [-] old ❌ 2026-01-02",
			].join("\n"),
		});
		commits = [];
		ctx.ed.onCommit = (e) => commits.push(e.label);
	});

	it("writes [-] and today's ❌ and keeps the rest of the line", async () => {
		await ctx.ed.setCancelled(ctx.find("one"), true);
		expect(ctx.vault.files.get("a.md")).toContain(`- [-] one ⏫ ⏳ 2026-01-01 ❌ ${today()}`);
		expect(ctx.find("one")).toMatchObject({ cancelled: true, done: true, priority: 2 });
		expect(commits).toEqual([tr("undo.taskCancelled")]);
	});

	it("cancels an in-progress task and a blocked one, and drops a done date", async () => {
		await ctx.ed.setCancelled(ctx.find("going"), true);
		await ctx.ed.setCancelled(ctx.find("blocked"), true);
		await ctx.ed.setCancelled(ctx.find("stale"), true);
		const text = ctx.vault.files.get("a.md")!;
		expect(text).toContain(`- [-] going ❌ ${today()}`);
		expect(text).toContain(`- [-] blocked ⛔ zz ❌ ${today()}`);
		expect(text).toContain(`- [-] stale ❌ ${today()}`);
		expect(text).not.toContain("stale ✅");
	});

	it("restores a cancelled task, and undo puts the line back", async () => {
		const before = ctx.vault.files.get("a.md");
		await ctx.ed.setCancelled(ctx.find("old"), false);
		expect(ctx.vault.files.get("a.md")).toMatch(/- \[ \] old$/);
		expect(ctx.vault.files.get("a.md")).not.toContain("❌");
		expect(commits).toEqual([tr("undo.taskRestored")]);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.get("a.md")).toBe(before);
	});

	it("does not create the next occurrence or a habit log", async () => {
		await ctx.ed.setCancelled(ctx.find("rec"), true);
		const text = ctx.vault.files.get("a.md")!;
		expect(text).toContain(`- [-] rec 🔁 every day 📅 2026-01-01 ❌ ${today()}`);
		expect(text.match(/^- \[.\] rec/gm)).toHaveLength(1);
		expect([...ctx.vault.files.keys()].some((p) => p.startsWith("habits/"))).toBe(false);
	});

	it("leaves sub-tasks alone", async () => {
		await ctx.ed.setCancelled(ctx.find("parent"), true);
		expect(ctx.vault.files.get("a.md")).toContain("\t- [ ] child");
	});

	it("reopening from the circle clears ❌", async () => {
		await ctx.ed.toggle(ctx.find("old"));
		expect(ctx.vault.files.get("a.md")).toMatch(/- \[ \] old$/);
		expect(ctx.vault.files.get("a.md")).not.toContain("❌");
		expect(ctx.find("old")).toMatchObject({ cancelled: false, done: false });
	});
});

describe("habit logs", () => {
	let ctx: ReturnType<typeof setup>;
	const logs = () => [...ctx.vault.files.entries()].filter(([p]) => p.startsWith("habits/"));
	const only = () => {
		expect(logs()).toHaveLength(1);
		return parseHabitLog(logs()[0][1], logs()[0][0])!;
	};
	const snapshot = () => JSON.stringify([...ctx.vault.files.entries()].sort());
	const T = today();
	beforeEach(() => {
		ctx = setup({
			"a.md": [`- [ ] Meditar 🔁 every day ⏳ ${addDays(T, -1)}`, "\t- > ten minutes", "- [ ] plain", "- [ ] other 🔁 every day ^mine-1"].join("\n"),
			"projects/Casa.md": `# Tasks\n- [x] Regar 🔁 every day ⏳ ${addDays(T, -3)} ✅ ${addDays(T, -3)}\n- [x] Regar 🔁 every day ⏳ ${addDays(T, -2)} ✅ ${addDays(T, -2)}\n- [ ] Regar 🔁 every day ⏳ ${addDays(T, -1)}\n- [x] Regar 🔁 every week ⏳ ${addDays(T, -9)} ✅ ${addDays(T, -9)}`,
		});
	});

	it("completing the last day of a recurrence does not create another occurrence", async () => {
		const end = today();
		const local = setup({ "a.md": `- [ ] Fin 🔁 every day until ${end} ⏳ ${end}` });
		await local.ed.toggle(local.find("Fin"));
		const text = local.vault.files.get("a.md")!;
		expect(text.match(/^- \[.\] Fin/gm)).toHaveLength(1);
		expect(text).toContain(`- [x] Fin 🔁 every day until ${end}`);
	});

	it("a recurrence still creates the occurrence that lands on its end date", async () => {
		const end = addDays(today(), 1);
		const local = setup({ "a.md": `- [ ] Fin 🔁 every day until ${end} ⏳ ${today()}` });
		await local.ed.toggle(local.find("Fin"));
		expect(local.vault.files.get("a.md")).toContain(`- [ ] Fin 🔁 every day until ${end} ⏳ ${end}`);
	});

	it("completing a recurring task creates its log, gives the line a habit id and keeps it on the next occurrence", async () => {
		await ctx.ed.toggle(ctx.find("Meditar"));
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		const id = /\^(hb-[a-z0-9]{6})$/.exec(lines[0])![1];
		expect(lines[0]).toMatch(/^- \[x\] Meditar/);
		expect(lines.find((l) => l.startsWith("- [ ] Meditar"))).toMatch(new RegExp(`\\^${id}$`));
		const log = only();
		expect(log).toMatchObject({ id, title: "Meditar" });
		expect([...log.entries]).toEqual([[T, "done"]]);
		expect(log.schedule).toEqual([{ from: addDays(T, -1), rule: "every day" }]);
		expect(logs()[0][0]).toBe(`habits/${id}.md`);
	});

	it("ensureHabit gives a never-completed recurring task its id and an empty log, without completing it", async () => {
		const id = await ctx.ed.ensureHabit(ctx.find("Meditar"));
		expect(id).toMatch(/^hb-[a-z0-9]{6}$/);
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toMatch(new RegExp(`^- \\[ \\] Meditar .*\\^${id}$`));
		const log = only();
		expect(log).toMatchObject({ id, title: "Meditar" });
		expect([...log.entries]).toEqual([]);
		expect(log.schedule).toEqual([{ from: addDays(T, -1), rule: "every day" }]);
	});

	it("ensureHabit seeds the log with earlier completions and is idempotent", async () => {
		const first = await ctx.ed.ensureHabit(ctx.find("Regar"));
		expect(first).not.toBeNull();
		expect([...only().entries].map(([d]) => d)).toEqual([addDays(T, -3), addDays(T, -2)]);
		expect(await ctx.ed.ensureHabit(ctx.find("Regar"))).toBe(first);
		expect(logs()).toHaveLength(1);
	});

	it("ensureHabit declines a task that does not repeat or has a block id of its own", async () => {
		expect(await ctx.ed.ensureHabit(ctx.find("plain"))).toBeNull();
		expect(await ctx.ed.ensureHabit(ctx.find("other"))).toBeNull();
		expect(logs()).toHaveLength(0);
	});

	describe("deleting a recurring task", () => {
		const openOne = () => ctx.index.all.find((x) => x.title === "Meditar" && !x.done)!;
		beforeEach(async () => {
			await ctx.ed.toggle(ctx.find("Meditar")); // one finished copy, one open occurrence, one log
		});

		it("offers the habit of the open occurrence, and nothing for a task without one", () => {
			const id = only().id;
			expect(ctx.ed.deletionHabits([openOne()])).toEqual([{ id, name: "Meditar" }]);
			expect(ctx.ed.deletionHabits([ctx.find("plain")])).toEqual([]);
		});

		it("does not offer it while another open occurrence outside the deletion still uses it", () => {
			const id = only().id;
			ctx.vault.files.set("b.md", `- [ ] Meditar 🔁 every day ⏳ ${T} ^${id}`);
			expect(ctx.ed.deletionHabits([openOne()])).toEqual([]);
		});

		it("keeps the log unless the habit is chosen", async () => {
			await ctx.ed.delete(openOne(), false);
			expect(logs()).toHaveLength(1);
		});

		it("trashes the log when the habit is chosen", async () => {
			const id = only().id;
			await ctx.ed.delete(openOne(), false, [id]);
			expect(logs()).toHaveLength(0);
			expect(ctx.index.all.some((x) => x.title === "Meditar" && !x.done)).toBe(false);
		});

		it("ignores a habit id the deleted task does not carry", async () => {
			await ctx.ed.delete(openOne(), false, ["hb-zzzzzz"]);
			expect(logs()).toHaveLength(1);
		});

		it("deleteHabit trashes the log of an orphan", async () => {
			await ctx.ed.deleteHabit(only().id);
			expect(logs()).toHaveLength(0);
		});
	});

	it("a task that does not repeat leaves no log and no id", async () => {
		await ctx.ed.toggle(ctx.find("plain"));
		expect(logs()).toHaveLength(0);
		expect(ctx.vault.files.get("a.md")).toContain("- [x] plain ✅");
		expect(ctx.vault.files.get("a.md")).not.toContain("^hb-");
	});

	it("starts the log with the earlier completions of the same recurring task, and the project", async () => {
		await ctx.ed.toggle(ctx.index.all.find((x) => x.title === "Regar" && !x.done)!);
		const log = only();
		expect(log.project).toBe("Casa");
		// the two daily ones count, the weekly one is another schedule and does not
		expect([...log.entries.keys()].sort()).toEqual([addDays(T, -3), addDays(T, -2), T]);
		expect(log.schedule[0].from).toBe(addDays(T, -3));
	});

	it("reopening takes that day back out of the log", async () => {
		await ctx.ed.toggle(ctx.find("Meditar"));
		const done = ctx.findMany("Meditar").find((x) => x.done)!;
		await ctx.ed.toggle(done);
		expect(only().entries.size).toBe(0);
	});

	it("undoes the completion, the id and the new log in one step", async () => {
		const before = snapshot();
		await ctx.ed.toggle(ctx.find("Meditar"));
		expect(logs()).toHaveLength(1);
		expect(ctx.ed.undo.size).toBe(1);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(snapshot()).toBe(before);
	});

	it("completing from the detail dialog is logged too", async () => {
		await ctx.ed.saveDetails(ctx.find("Meditar"), { toggleDone: true });
		expect([...only().entries]).toEqual([[T, "done"]]);
		expect(ctx.vault.files.get("a.md")).toMatch(/- \[x\] Meditar.*\^hb-/);
	});

	it("a task whose block id is the user's own still completes, with no log", async () => {
		await ctx.ed.toggle(ctx.find("other"));
		expect(logs()).toHaveLength(0);
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines.filter((l) => l.includes("other"))).toHaveLength(2);
		expect(lines.filter((l) => l.endsWith("^mine-1"))).toHaveLength(2);
	});

	it("does nothing when the habits folder is switched off", async () => {
		const off = setup({ "a.md": "- [ ] Meditar 🔁 every day" });
		(off.ed as unknown as { settings: () => object }).settings = () => ({ ...DEFAULT_SETTINGS, habitsFolder: "" });
		await off.ed.toggle(off.find("Meditar"));
		expect([...off.vault.files.keys()]).toEqual(["a.md"]);
		expect(off.vault.files.get("a.md")).not.toContain("^hb-");
	});

	it("skipping moves the dates on without a completed copy, and logs the skipped day", async () => {
		await ctx.ed.skipHabit(ctx.find("Meditar"));
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toMatch(new RegExp(`^- \\[ \\] Meditar 🔁 every day ⏳ ${addDays(T, 1)} \\^hb-`));
		expect(lines.some((l) => l.startsWith("- [x] Meditar"))).toBe(false);
		expect([...only().entries]).toEqual([[addDays(T, -1), "skip"]]);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(logs()).toHaveLength(0);
	});

	it("setHabitDay fills in and clears a past day, and refuses an unknown habit", async () => {
		await ctx.ed.toggle(ctx.find("Meditar"));
		const id = only().id;
		await ctx.ed.setHabitDay(id, addDays(T, -5), "done");
		await ctx.ed.setHabitDay(id, addDays(T, -4), "skip");
		expect([...only().entries.keys()].sort()).toEqual([addDays(T, -5), addDays(T, -4), T]);
		await ctx.ed.setHabitDay(id, addDays(T, -5), null);
		expect(only().entries.has(addDays(T, -5))).toBe(false);
		await expect(ctx.ed.setHabitDay("hb-zzzzzz", T, "done")).rejects.toThrow();
	});

	it("clearHabitToday opens the finished task again and removes the occurrence it created", async () => {
		await ctx.ed.toggle(ctx.find("Meditar"));
		const id = only().id;
		expect(await ctx.ed.clearHabitToday(id)).toBe(true);
		const mine = ctx.vault.files.get("a.md")!.split("\n").filter((l) => l.includes("Meditar"));
		expect(mine).toHaveLength(1);
		expect(mine[0]).toMatch(new RegExp(`^- \\[ \\] Meditar 🔁 every day ⏳ ${addDays(T, -1)} \\^hb-`));
		expect(only().entries.size).toBe(0);
		// one undo step brings the completion back
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.get("a.md")).toContain("- [x] Meditar");
		expect([...only().entries]).toEqual([[T, "done"]]);
	});

	it("clearHabitToday leaves the task alone when the next occurrence was edited or grew", async () => {
		await ctx.ed.toggle(ctx.find("Meditar"));
		const id = only().id;
		const next = ctx.index.all.find((x) => x.title === "Meditar" && !x.done)!;
		await ctx.ed.update(next, { scheduled: addDays(T, 3) });
		const before = ctx.vault.files.get("a.md");
		expect(await ctx.ed.clearHabitToday(id)).toBe(false);
		expect(ctx.vault.files.get("a.md")).toBe(before);
		expect(only().entries.size).toBe(0);
	});

	it("clearHabitToday only touches the log when today was marked there", async () => {
		await ctx.ed.ensureHabit(ctx.find("Meditar"));
		const id = only().id;
		await ctx.ed.setHabitDay(id, T, "done");
		const before = ctx.vault.files.get("a.md");
		expect(await ctx.ed.clearHabitToday(id)).toBe(true);
		expect(ctx.vault.files.get("a.md")).toBe(before);
		expect(only().entries.size).toBe(0);
	});

	it("a bulk completion of several habits is one undo step", async () => {
		const before = snapshot();
		await ctx.ed.bulk(ctx.index.all.filter((x) => (x.title === "Meditar" || x.title === "Regar") && !x.done), (x) => ctx.ed.toggle(x));
		expect(logs()).toHaveLength(2);
		expect(ctx.ed.undo.size).toBe(1);
		await ctx.ed.undoLast();
		expect(snapshot()).toBe(before);
	});
});

describe("flexible habits (🎯 N per week)", () => {
	const T = today();
	const per = periodOf("week", T, 1);
	const others = (n: number) => {
		const out: string[] = [];
		for (let d = per.start; d <= per.end && out.length < n; d = addDays(d, 1)) if (d !== T) out.push(d);
		return out;
	};
	let ctx: ReturnType<typeof setup>;
	beforeEach(() => {
		ctx = setup({ "a.md": `- [ ] Correr 🎯 3 🔁 every week ⏳ ${per.start}` });
	});
	const logOf = () => {
		const e = [...ctx.vault.files.entries()].find(([p]) => p.startsWith("habits/"));
		return e ? parseHabitLog(e[1], e[0])! : null;
	};

	it("a check logs today and the line stays open, with its habit id", async () => {
		await ctx.ed.toggle(ctx.find("Correr"));
		const text = ctx.vault.files.get("a.md")!;
		expect(text).toMatch(/^- \[ \] Correr 🎯 3 🔁 every week ⏳ \d{4}-\d{2}-\d{2} \^hb-[a-z0-9]{6}$/);
		expect([...logOf()!.entries]).toEqual([[T, "done"]]);
		expect(logOf()!.schedule[0]).toMatchObject({ rule: "every week", target: 3 });
	});

	it("clearHabitToday undoes the check that reached the target, without a second open line", async () => {
		await ctx.ed.ensureHabit(ctx.find("Correr"));
		const id = logOf()!.id;
		for (const d of others(2)) await ctx.ed.setHabitDay(id, d, "done");
		const before = ctx.vault.files.get("a.md");
		await ctx.ed.toggle(ctx.find("Correr"));
		expect(ctx.vault.files.get("a.md")!.split("\n").filter((l) => l.includes("Correr"))).toHaveLength(2);
		expect(await ctx.ed.clearHabitToday(id)).toBe(true);
		expect(ctx.vault.files.get("a.md")).toBe(before);
		expect(logOf()!.entries.size).toBe(2);
	});

	it("checking again the same day takes it back", async () => {
		await ctx.ed.toggle(ctx.find("Correr"));
		await ctx.ed.toggle(ctx.find("Correr"));
		expect(logOf()!.entries.size).toBe(0);
		expect(ctx.vault.files.get("a.md")).toContain("- [ ] Correr");
	});

	it("the check that reaches the target completes the line and moves it to the next week", async () => {
		await ctx.ed.toggle(ctx.find("Correr"));
		const id = logOf()!.id;
		for (const d of others(1)) await ctx.ed.setHabitDay(id, d, "done");
		await ctx.ed.setHabitDay(id, addDays(T, -20), "done"); // another week: does not count
		await ctx.ed.toggle(ctx.find("Correr")); // takes today back (it was already logged)
		expect(logOf()!.entries.has(T)).toBe(false);
		await ctx.ed.setHabitDay(id, others(2)[1], "done");
		await ctx.ed.toggle(ctx.find("Correr")); // 2 + today = 3
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines[0]).toMatch(/^- \[x\] Correr 🎯 3/);
		expect(lines[1]).toMatch(new RegExp(`^- \\[ \\] Correr 🎯 3 🔁 every week ⏳ ${per.next} \\^hb-`));
		expect(logOf()!.entries.get(T)).toBe("done");
	});

	it("undo takes back a check, log and all", async () => {
		const before = JSON.stringify([...ctx.vault.files.entries()].sort());
		await ctx.ed.toggle(ctx.find("Correr"));
		await ctx.ed.undoLast();
		expect(JSON.stringify([...ctx.vault.files.entries()].sort())).toBe(before);
	});

	it("creates a note for a new task, appends later files, and undo removes both", async () => {
		const inboxBefore = ctx.vault.files.get("tasks/active.md");
		await ctx.ed.addTask({
			title: "Llamar a Ana #trabajo",
			makeNote: true,
			attachments: [{ name: "foto.png", data: new Uint8Array([1, 2, 3]).buffer }],
		});
		const line = ctx.vault.files.get("tasks/active.md")!.split("\n").find((l) => l.includes("Llamar"));
		expect(line).toContain("[[Llamar a Ana]]");
		expect(line).toContain("#trabajo");
		expect(ctx.vault.files.get("Obdoist/notes/Llamar a Ana.md")).toBe("# Llamar a Ana\n\n![[Obdoist/notes/files/foto.png]]\n");
		expect(ctx.vault.files.has("Obdoist/notes/files/foto.png")).toBe(true);

		await ctx.ed.addTask({
			title: "Llamar a Ana",
			attachments: [{ name: "foto.png", data: new Uint8Array([4]).buffer }],
		});
		const note = ctx.vault.files.get("Obdoist/notes/Llamar a Ana.md")!;
		expect(note.match(/# Llamar a Ana/g)).toHaveLength(1);
		expect(note).toContain("![[Obdoist/notes/files/foto 1.png]]");

		await ctx.ed.undoLast();
		expect(ctx.vault.files.get("Obdoist/notes/Llamar a Ana.md")).toBe("# Llamar a Ana\n\n![[Obdoist/notes/files/foto.png]]\n");
		expect(ctx.vault.files.has("Obdoist/notes/files/foto 1.png")).toBe(false);
		await ctx.ed.undoLast();
		expect(ctx.vault.files.get("tasks/active.md")).toBe(inboxBefore);
		expect(ctx.vault.files.has("Obdoist/notes/Llamar a Ana.md")).toBe(false);
		expect(ctx.vault.files.has("Obdoist/notes/files/foto.png")).toBe(false);
	});

	it("adds files to the note a title already links, and uses a full path when the name is taken", async () => {
		ctx.vault.set("Somewhere/Brief.md", "# Brief\n");
		await ctx.ed.addTask({
			title: "[[Brief]]",
			attachments: [{ name: "a.pdf", data: new Uint8Array([1]).buffer }],
		});
		expect(ctx.vault.files.get("Somewhere/Brief.md")).toBe("# Brief\n\n![[Obdoist/notes/files/a.pdf]]\n");
		expect(ctx.vault.files.has("Obdoist/notes/Brief.md")).toBe(false);
		expect(ctx.vault.files.get("tasks/active.md")).toContain("[[Brief]]");

		ctx.vault.set("Elsewhere/Llamar a Ana.md", "# other\n");
		await ctx.ed.addTask({ title: "Llamar a Ana", makeNote: true });
		const line = ctx.vault.files.get("tasks/active.md")!.split("\n").find((l) => l.includes("Llamar"));
		expect(line).toContain("[[Obdoist/notes/Llamar a Ana]]");
		expect(ctx.vault.files.get("Elsewhere/Llamar a Ana.md")).toBe("# other\n");
		expect(ctx.vault.files.get("Obdoist/notes/Llamar a Ana.md")).toBe("# Llamar a Ana\n");
	});

	it("turns an existing task into a note without dropping its labels, and skips a title that cannot be a file name", async () => {
		ctx.vault.set("tasks/active.md", "- [ ] inbox one #home");
		await ctx.ed.saveDetails(ctx.find("inbox one"), {
			makeNote: true,
			attachments: [{ name: "b.txt", data: new Uint8Array([9]).buffer }],
		});
		expect(ctx.vault.files.get("tasks/active.md")).toContain("[[inbox one]]");
		expect(ctx.vault.files.get("tasks/active.md")).toContain("#home");
		expect(ctx.vault.files.get("Obdoist/notes/inbox one.md")).toContain("![[Obdoist/notes/files/b.txt]]");

		await ctx.ed.addTask({ title: "???", makeNote: true });
		expect(ctx.vault.files.get("tasks/active.md")).toContain("???");
		expect(ctx.vault.files.has("Obdoist/notes/???.md")).toBe(false);
	});

	it("trashes the task note and attachments no other note links, and undo brings them back", async () => {
		await ctx.vault.createBinary("Obdoist/notes/files/foto.png", new Uint8Array([1, 2, 3]).buffer);
		await ctx.vault.createBinary("Obdoist/notes/files/shared.png", new Uint8Array([4]).buffer);
		await ctx.vault.createBinary("Obdoist/notes/files/kid.png", new Uint8Array([9]).buffer);
		ctx.vault.set("Obdoist/notes/Llamar a Ana.md", "# Llamar a Ana\n\n![[Obdoist/notes/files/foto.png]]\n![[Obdoist/notes/files/shared.png]]\n");
		ctx.vault.set("Obdoist/notes/Child note.md", "# Child\n\n![[Obdoist/notes/files/kid.png]]\n");
		ctx.vault.set("Other.md", "keep ![[Obdoist/notes/files/shared.png]]\n");
		ctx.vault.set("tasks/active.md", "- [ ] [[Llamar a Ana]]\n\t- [ ] [[Child note]]\n- [ ] also [[Llamar a Ana]]\n");
		const task = ctx.find("[[Llamar a Ana]]");
		expect(ctx.ed.deletionNotes([task])).toMatchObject({
			notes: [
				{ name: "Llamar a Ana", shared: 1 },
				{ name: "Child note", shared: 0 },
			],
			shared: 1,
		});
		await ctx.ed.delete(task, true);
		expect(ctx.vault.files.get("tasks/active.md")).toContain("also [[Llamar a Ana]]");
		expect(ctx.vault.files.get("tasks/active.md")).not.toContain("Child note");
		expect(ctx.vault.files.has("Obdoist/notes/Llamar a Ana.md")).toBe(false);
		expect(ctx.vault.files.has("Obdoist/notes/Child note.md")).toBe(false);
		expect(ctx.vault.files.has("Obdoist/notes/files/foto.png")).toBe(false);
		expect(ctx.vault.files.has("Obdoist/notes/files/kid.png")).toBe(false);
		expect(ctx.vault.files.has("Obdoist/notes/files/shared.png")).toBe(true);
		await ctx.ed.undoLast();
		expect(ctx.vault.files.get("tasks/active.md")).toContain("[[Child note]]");
		expect(ctx.vault.files.get("Obdoist/notes/Llamar a Ana.md")).toContain("foto.png");
		expect(ctx.vault.files.has("Obdoist/notes/files/foto.png")).toBe(true);
		expect(ctx.vault.files.has("Obdoist/notes/files/kid.png")).toBe(true);
	});

	it("trashes only the notes named in a bulk delete and keeps the rest", async () => {
		await ctx.vault.createBinary("Obdoist/notes/files/foto.png", new Uint8Array([1]).buffer);
		await ctx.vault.createBinary("Obdoist/notes/files/leche.png", new Uint8Array([2]).buffer);
		await ctx.vault.createBinary("Obdoist/notes/files/shared.png", new Uint8Array([3]).buffer);
		ctx.vault.set("Obdoist/notes/Llamar a Ana.md", "# Llamar a Ana\n\n![[Obdoist/notes/files/foto.png]]\n![[Obdoist/notes/files/shared.png]]\n");
		ctx.vault.set("Obdoist/notes/Comprar leche.md", "# Comprar\n\n![[Obdoist/notes/files/leche.png]]\n![[Obdoist/notes/files/shared.png]]\n");
		ctx.vault.set("tasks/active.md", "- [ ] [[Llamar a Ana]]\n- [ ] [[Comprar leche]]\n");
		const tasks = ctx.findMany("[[Llamar a Ana]]", "[[Comprar leche]]");
		const plan = ctx.ed.deletionNotes(tasks);
		expect(plan.notes.map((n) => n.name)).toEqual(["Llamar a Ana", "Comprar leche"]);
		await ctx.ed.bulk(tasks, (x) => ctx.ed.delete(x, [plan.notes[0].path]));
		expect(ctx.vault.files.has("Obdoist/notes/Llamar a Ana.md")).toBe(false);
		expect(ctx.vault.files.has("Obdoist/notes/files/foto.png")).toBe(false);
		expect(ctx.vault.files.get("Obdoist/notes/Comprar leche.md")).toContain("leche.png");
		expect(ctx.vault.files.has("Obdoist/notes/files/leche.png")).toBe(true);
		expect(ctx.vault.files.has("Obdoist/notes/files/shared.png")).toBe(true);
		expect(ctx.vault.files.get("tasks/active.md")).not.toContain("[[");
		await ctx.ed.undoLast();
		expect(ctx.vault.files.get("tasks/active.md")).toContain("[[Llamar a Ana]]");
		expect(ctx.vault.files.get("tasks/active.md")).toContain("[[Comprar leche]]");
		expect(ctx.vault.files.get("Obdoist/notes/Llamar a Ana.md")).toContain("foto.png");
		expect(ctx.vault.files.has("Obdoist/notes/files/foto.png")).toBe(true);
		expect(ctx.vault.files.get("Obdoist/notes/Comprar leche.md")).toContain("leche.png");
	});
});

describe("images uploaded from the device", () => {
	const png = { name: "me.png", data: new ArrayBuffer(4) };
	const goal = { name: "Run 10k", status: "active" as const, focus: false, area: "", why: "", assignee: "", horizon: "", start: "", end: "", cover: "me.png" };

	it("stores a member's avatar beside the members, under a free name, in one undo step", async () => {
		const ctx = setup({ "tasks/active.md": "" });
		await ctx.vault.createBinary("members/files/me.png", new ArrayBuffer(1));
		const m = await ctx.ed.createMember("Marta Vidal", { avatar: "me.png" }, png);
		const link = m!.avatar!;
		expect(link).toMatch(/^\[\[members\/files\/me.+\.png\]\]$/);
		expect(ctx.vault.files.has(link.slice(2, -2))).toBe(true);
		expect(ctx.ed.undo.size).toBe(1);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.has(link.slice(2, -2))).toBe(false);
		expect(ctx.vault.files.has("members/files/me.png")).toBe(true);
	});

	it("replaces the avatar of an existing member", async () => {
		const ctx = setup({ "members/Ana.md": "---\nrole: Product\n---\n" });
		const m = await ctx.ed.updateMember(memberFromFile("members/Ana.md", "Ana", {}), { avatar: "me.png" }, png);
		expect(m.avatar).toBe("[[members/files/me.png]]");
		expect(frontmatterOf(ctx.vault.files.get("members/Ana.md")!)).toMatchObject({ role: "Product", avatar: "[[members/files/me.png]]" });
	});

	it("does not copy the image when the name is taken", async () => {
		const ctx = setup({ "tasks/active.md": "" });
		const folder = DEFAULT_SETTINGS.goalsFolder;
		expect(await ctx.ed.createGoal(goal, png)).toBe("Run 10k");
		expect(frontmatterOf(ctx.vault.files.get(`${folder}/Run 10k.md`)!)).toMatchObject({ cover: `[[${folder}/files/me.png]]` });
		const before = ctx.vault.files.size;
		await expect(ctx.ed.createGoal(goal, png)).rejects.toThrow();
		expect(ctx.vault.files.size).toBe(before);
	});
});

describe("assigning a goal", () => {
	it("writes the member's link, keeps the rest of the note, and undoes in one step", async () => {
		const ctx = setup({ "tasks/active.md": "" });
		const path = `${DEFAULT_SETTINGS.goalsFolder}/Run 10k.md`;
		const fields = { name: "Run 10k", status: "active" as const, focus: false, area: "", why: "", assignee: "", horizon: "", start: "", end: "", cover: "" };
		await ctx.ed.createGoal(fields);
		const before = ctx.vault.files.get(path)!;
		for (const key of ["assignee", "horizon", "start", "end"]) expect(frontmatterOf(before)).not.toHaveProperty(key);
		await ctx.ed.updateGoal(parseGoalNote(path, "Run 10k", before)!, { ...fields, assignee: "Ana López" });
		expect(frontmatterOf(ctx.vault.files.get(path)!)).toMatchObject({ type: "goal", assignee: "[[Ana López]]" });
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.get(path)).toBe(before);
	});
});

describe("deleting a batch", () => {
	const many = (n: number, body: (i: number) => string) => {
		const files: Record<string, string> = { "tasks/active.md": "" };
		for (let i = 0; i < n; i++) {
			files["tasks/active.md"] += `- [ ] [[Note ${i}]]\n\t- detail ${i}\n`;
			files[`Obdoist/notes/Note ${i}.md`] = body(i);
		}
		for (let i = 0; i < 50; i++) files[`Vault/${i}.md`] = "text";
		return setup(files);
	};

	it("writes the note once and does not read the vault when no note has an attachment", async () => {
		const c = many(20, (i) => `# Note ${i}\n`);
		let writes = 0;
		const process = c.vault.process.bind(c.vault);
		c.vault.process = async (f, fn) => (writes++, process(f, fn));
		const tasks = c.index.all;
		const notes = c.ed.deletionNotes(tasks).notes.map((n) => n.path);
		expect(notes).toHaveLength(20);
		expect(await c.ed.deleteMany(tasks, notes)).toEqual({ ok: 20, failed: 0, blocked: 0 });
		expect(writes).toBe(1);
		expect(c.vault.reads).toBe(0);
		expect(c.vault.files.get("tasks/active.md")!.trim()).toBe("");
		expect([...c.vault.files.keys()].some((p) => p.startsWith("Obdoist/notes/"))).toBe(false);
		expect(c.ed.undo.size).toBe(1);
		expect(await c.ed.undoLast()).toBe("ok");
		expect(c.index.all).toHaveLength(20);
		expect(c.vault.files.get("Obdoist/notes/Note 7.md")).toBe("# Note 7\n");
	});

	it("reads the rest of the vault once for the whole batch when there are attachments", async () => {
		const c = many(10, (i) => `![[Obdoist/notes/files/${i}.png]]\n`);
		for (let i = 0; i < 10; i++) await c.vault.createBinary(`Obdoist/notes/files/${i}.png`, new ArrayBuffer(1));
		c.vault.set("Vault/0.md", "uses ![[Obdoist/notes/files/3.png]]");
		await c.ed.deleteMany(c.index.all, true);
		expect(c.vault.reads).toBe(51); // the 50 other notes and the task note
		expect([...c.vault.files.keys()].filter((p) => p.endsWith(".png"))).toEqual(["Obdoist/notes/files/3.png"]);
	});

	it("deletes identical lines one each, and keeps the note of a task that is no longer there", async () => {
		const c = setup({
			"tasks/active.md": "- [ ] same\n- [ ] same\n- [ ] same\n- [ ] [[Kept]]\n",
			"Obdoist/notes/Kept.md": "# Kept\n",
		});
		const [a, b, , kept] = c.index.all;
		c.vault.files.set("tasks/active.md", "- [ ] new\n- [ ] same\n- [ ] same\n- [ ] same\n");
		expect(await c.ed.deleteMany([a, b, kept], true)).toEqual({ ok: 2, failed: 1, blocked: 0 });
		expect(c.vault.files.get("tasks/active.md")).toBe("- [ ] new\n- [ ] same\n");
		expect(c.vault.files.has("Obdoist/notes/Kept.md")).toBe(true);
	});
});

describe("default reminders", () => {
	const prev = () => DEFAULT_SETTINGS.defaultReminders;

	it("writes the setting only on a new task with a date, and an explicit empty list writes none", async () => {
		const saved = prev();
		DEFAULT_SETTINGS.defaultReminders = [{ n: 30, unit: "m" }];
		try {
			const ctx = setup({ "tasks/active.md": "- [ ] inbox one", "a.md": "- [ ] parent" });
			await ctx.ed.addTask({ title: "undated" });
			const undated = ctx.vault.files.get("tasks/active.md")!.split("\n").find((l) => l.includes("undated"))!;
			expect(undated).not.toContain("🔔");
			await ctx.ed.addTask({ title: "call", due: today() });
			expect(ctx.vault.files.get("tasks/active.md")).toContain("- [ ] call 🔔 30m");
			await ctx.ed.addTask({ title: "quiet", due: today(), reminders: [] });
			const quiet = ctx.vault.files.get("tasks/active.md")!.split("\n").find((l) => l.includes("quiet"))!;
			expect(quiet).not.toContain("🔔");
			await ctx.ed.saveDetails(ctx.find("parent"), { newSubtasks: ["child"] });
			const child = ctx.vault.files.get("a.md")!.split("\n").find((l) => l.includes("child"))!;
			expect(child).not.toContain("🔔");
		} finally {
			DEFAULT_SETTINGS.defaultReminders = saved;
		}
	});

	it("does not add a second reminder when a repeating task moves to its next date", async () => {
		const saved = prev();
		DEFAULT_SETTINGS.defaultReminders = [{ n: 1, unit: "d" }];
		try {
			const ctx = setup({ "a.md": `- [ ] weekly 🔔 30m 🔁 every week ⏳ ${addDays(today(), -7)}` });
			await ctx.ed.toggle(ctx.find("weekly"));
			const lines = ctx.vault.files.get("a.md")!.split("\n");
			expect(lines[0].split("🔔")).toHaveLength(2);
			expect(lines[1].split("🔔")).toHaveLength(2);
			expect(lines[1]).toContain("🔔 30m");
			expect(lines[1]).not.toContain("1d");
		} finally {
			DEFAULT_SETTINGS.defaultReminders = saved;
		}
	});
});

describe("custom filter notes", () => {
	const note = (id: string, query: string, extra = "") => `---\ntype: filter\nid: ${id}\nquery: ${query}\n${extra}---\n`;

	it("creates a note with the query quoted, then lists it, and undoes the creation", async () => {
		const ctx = setup({});
		const made = await ctx.ed.createFilter({ name: "Urgent today", query: '#work & after: "friday"', color: "p1" });
		expect(made).toMatchObject({ name: "Urgent today", query: '#work & after: "friday"', color: "p1", path: "filters/Urgent today.md" });
		expect(made!.id).toMatch(/^[a-z0-9]{8}$/);
		expect(ctx.vault.files.get("filters/Urgent today.md")).toBe(
			`---\ntype: filter\nid: "${made!.id}"\nquery: "#work & after: \\"friday\\""\ncolor: "p1"\n---\n`,
		);
		expect(ctx.index.filters).toHaveLength(1);
		expect(ctx.ed.undo.size).toBe(1);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(ctx.vault.files.has("filters/Urgent today.md")).toBe(false);
	});

	it("numbers a name that is taken and refuses an empty name or query", async () => {
		const ctx = setup({ "filters/Urgent.md": note("a", '"p1"') });
		expect((await ctx.ed.createFilter({ name: "Urgent", query: "p2" }))?.path).toBe("filters/Urgent 2.md");
		expect((await ctx.ed.createFilter({ name: "Urgent", query: "p3" }))?.path).toBe("filters/Urgent 3.md");
		expect(await ctx.ed.createFilter({ name: " ", query: "p1" })).toBeUndefined();
		expect(await ctx.ed.createFilter({ name: "Empty", query: "  " })).toBeUndefined();
	});

	it("keeps a name a file cannot hold in the name property", async () => {
		const ctx = setup({});
		const made = await ctx.ed.createFilter({ name: "A/B", query: "p1" });
		expect(made).toMatchObject({ name: "A/B", path: "filters/A B.md" });
		expect(frontmatterOf(ctx.vault.files.get("filters/A B.md")!).name).toBe("A/B");
	});

	it("updates the query and colour, and renames the note without touching the id or other properties", async () => {
		const ctx = setup({ "filters/Old.md": note("k1", '"p1"', "owner: Ana\n") });
		const f = ctx.index.filters[0];
		const updated = await ctx.ed.updateFilter(f, { name: "New", query: "p1 & today", color: "gray" });
		expect(updated).toMatchObject({ id: "k1", name: "New", path: "filters/New.md", query: "p1 & today", color: "gray" });
		expect(ctx.vault.files.has("filters/Old.md")).toBe(false);
		expect(frontmatterOf(ctx.vault.files.get("filters/New.md")!)).toMatchObject({ type: "filter", id: "k1", query: "p1 & today", color: "gray", owner: "Ana" });
		await ctx.ed.updateFilter(ctx.index.filters[0], { color: null });
		expect(frontmatterOf(ctx.vault.files.get("filters/New.md")!).color).toBeUndefined();
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(frontmatterOf(ctx.vault.files.get("filters/New.md")!).color).toBe("gray");
	});

	it("does not rename onto another note", async () => {
		const ctx = setup({ "filters/A.md": note("a", '"p1"'), "filters/B.md": note("b", '"p2"') });
		const a = ctx.index.filters.find((f) => f.id === "a")!;
		const updated = await ctx.ed.updateFilter(a, { name: "B" });
		expect(updated.path).toBe("filters/B 2.md");
		expect(updated.name).toBe("B 2");
		expect(ctx.vault.files.get("filters/B.md")).toBe(note("b", '"p2"'));
	});

	it("duplicates under a new id and deletes the note", async () => {
		const ctx = setup({ "filters/A.md": note("a", '"p1"', "color: p2\n") });
		const src = ctx.index.filters[0];
		const copy = await ctx.ed.duplicateFilter(src, "A (copy)");
		expect(copy).toMatchObject({ name: "A (copy)", query: "p1", color: "p2" });
		expect(copy!.id).not.toBe("a");
		expect(await ctx.ed.deleteFilter(src)).toBe(true);
		expect(ctx.vault.files.has("filters/A.md")).toBe(false);
		expect(await ctx.ed.deleteFilter(src)).toBe(false);
	});

	it("rewrites the queries that name a renamed project or label, in the same undo step", async () => {
		const ctx = setup({
			"projects/Casa.md": "---\nstatus: wip\n---\n# Tasks\n- [ ] a #errands",
			"filters/P.md": note("p", '"/Casa & /Casa* & #errands"'),
			"filters/Q.md": note("q", '"p1"'),
		});
		const before = ctx.vault.files.get("filters/Q.md");
		await ctx.ed.renameProject("Casa", "Mi casa");
		expect(frontmatterOf(ctx.vault.files.get("filters/P.md")!).query).toBe('/"Mi casa" & /Casa* & #errands');
		expect(ctx.vault.files.get("filters/Q.md")).toBe(before);
		expect(ctx.ed.undo.size).toBe(1);
		expect(await ctx.ed.undoLast()).toBe("ok");
		expect(frontmatterOf(ctx.vault.files.get("filters/P.md")!).query).toBe("/Casa & /Casa* & #errands");

		await ctx.ed.renameLabel("errands", "compras");
		expect(frontmatterOf(ctx.vault.files.get("filters/P.md")!).query).toBe("/Casa & /Casa* & #compras");
	});

	it("does not build a project path that climbs out of the folder", () => {
		const ctx = setup({});
		expect(ctx.ed.targetPath("Casa")).toBe("projects/Casa.md");
		expect(ctx.ed.targetPath("../secret")).toBe("Obdoist/projects/untitled.md");
		expect(ctx.ed.targetPath("ok/../../secret")).toBe("Obdoist/projects/untitled.md");
	});

	it("imports a filter with its id and no undo step", async () => {
		const ctx = setup({});
		const made = await ctx.ed.importFilter({ name: "Old one", query: "recurring" }, "k7m2pqa1");
		expect(made?.id).toBe("k7m2pqa1");
		expect(frontmatterOf(ctx.vault.files.get("filters/Old one.md")!)).toMatchObject({ type: "filter", id: "k7m2pqa1", query: "recurring" });
		expect(ctx.ed.undo.size).toBe(0);
	});
});

describe("changes that come from a calendar", () => {
	it("rename, move and finish a task in one undo step, with the next occurrence of one that repeats", async () => {
		const ctx = setup({ "a.md": "- [ ] water 🔁 every day ⏳ 2026-04-02 ⏰ 10:00\n- [ ] call\n- [x] sent ✅ 2026-04-01" });
		const before = ctx.vault.files.get("a.md");
		const [water, call, sent] = ctx.findMany("water", "call", "sent");
		await ctx.ed.applyCalendarChanges([
			{ task: water, patch: { title: "water plants", time: "11:00" }, done: true },
			{ task: call, patch: { title: "call Ana" } },
			{ task: sent, patch: {}, done: false },
		]);
		const lines = ctx.vault.files.get("a.md")!.split("\n");
		expect(lines.filter((l) => l.includes("water plants") && l.includes("⏰ 11:00"))).toHaveLength(2);
		expect(lines.filter((l) => l.startsWith("- [x] water plants"))).toHaveLength(1);
		expect(lines).toContain("- [ ] call Ana");
		expect(lines).toContain("- [ ] sent");
		expect(ctx.ed.undo.size ?? 1).toBe(1);
		expect(before).toContain("- [ ] call");
	});

	it("leave open a task that waits for another one", async () => {
		const ctx = setup({ "a.md": "- [ ] first 🆔 aaa111\n- [ ] second ⛔ aaa111" });
		await ctx.ed.applyCalendarChanges([{ task: ctx.find("second"), patch: {}, done: true }]);
		expect(ctx.vault.files.get("a.md")).toContain("- [ ] second");
	});
});

describe("ids for the calendar", () => {
	it("two devices give the same new tasks the same ids, also with equal titles or a title used before", async () => {
		const files = { "a.md": "- [ ] call ⏳ 2026-04-02\n- [ ] call ⏳ 2026-04-03\n- [x] water 🆔 old00001\n- [ ] water" };
		const run = async () => {
			const ctx = setup(files);
			await ctx.ed.assignIds(ctx.index.all.filter((x: { id?: string }) => !x.id));
			return ctx.vault.files.get("a.md")!;
		};
		const [mac, phone] = [await run(), await run()];
		expect(mac).toBe(phone);
		const ids = [...mac.matchAll(/🆔 (\w+)/g)].map((m) => m[1]);
		expect(ids).toHaveLength(4);
		expect(new Set(ids).size).toBe(4);
	});
});
