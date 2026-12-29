import { beforeEach, describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { clearRecentlyDone, groupTasks, listedSubtasks, markRecentlyDone, nestedSubtasks, overdueTasks, searchTasks, selectTasks, sortTasks, taskMatchesQuery } from "../src/filters";
import { linkDependencies } from "../src/deps";
import { t as tr } from "../src/i18n";
import { DEFAULT_SETTINGS, DEFAULT_VIEW } from "../src/settings";

const TODAY = "2026-11-11";
const tasks = parseFileTasks(
	"a.md",
	[
		"- [ ] open today 📅 2026-11-11",
		"- [x] done today 📅 2026-11-11 ✅ 2026-11-11",
		"- [x] done earlier ✅ 2026-11-09",
		"- [x] done yesterday ✅ 2026-11-10",
		"- [ ] no date",
	].join("\n"),
);
const sel = (nav: Parameters<typeof selectTasks>[0], showCompleted = false) =>
	selectTasks(nav, tasks, TODAY, DEFAULT_SETTINGS, { ...DEFAULT_VIEW, showCompleted }).map((t) => t.title);

describe("custom filters", () => {
	const settings = DEFAULT_SETTINGS;
	const filters = [
		{ id: "f1", name: "Urgent", query: "p1 & (today | overdue)" },
		{ id: "f2", name: "Broken", query: "p1 &" },
	];
	const t = parseFileTasks("p.md", ["- [ ] a 🔺 📅 2026-11-11", "- [ ] b 🔺 📅 2026-11-20", "- [ ] c ⏫ 📅 2026-11-11", "- [x] d 🔺 📅 2026-11-11 ✅ 2026-11-11"].join("\n"));
	it("selects tasks with the saved query, open ones only", () => {
		expect(selectTasks({ type: "custom", id: "f1" }, t, TODAY, settings, DEFAULT_VIEW, false, filters).map((x) => x.title)).toEqual(["a"]);
	});
	it("an invalid or missing filter selects nothing", () => {
		expect(selectTasks({ type: "custom", id: "f2" }, t, TODAY, settings, DEFAULT_VIEW, false, filters)).toEqual([]);
		expect(selectTasks({ type: "custom", id: "nope" }, t, TODAY, settings, DEFAULT_VIEW, false, filters)).toEqual([]);
	});
});

describe("assignee filters and grouping", () => {
	const t = parseFileTasks("p.md", ["- [ ] a 👤 [[Ana López]]", "- [ ] b 👤 [[Carlos Ruiz]]", "- [ ] c", "- [ ] d 👤 [[Ana López]]", "- [ ] e 👤 [[Ghost]]"].join("\n"));
	const settings = { ...DEFAULT_SETTINGS, me: "ana lopez" };
	const pick = (assignee: string) =>
		selectTasks({ type: "inbox" }, t, TODAY, settings, { ...DEFAULT_VIEW, assignee }).map((x) => x.title);
	it("filters by me, me and unassigned, unassigned or a member", () => {
		expect(pick("")).toEqual(["a", "b", "c", "d", "e"]);
		expect(pick("me")).toEqual(["a", "d"]);
		expect(pick("me+none")).toEqual(["a", "c", "d"]);
		expect(pick("none")).toEqual(["c"]);
		expect(pick("carlos ruiz")).toEqual(["b"]);
	});
	it("the built-in Assigned to me filter needs a configured me", () => {
		expect(selectTasks({ type: "filter", id: "mine" }, t, TODAY, settings, DEFAULT_VIEW).map((x) => x.title)).toEqual(["a", "d"]);
		expect(selectTasks({ type: "filter", id: "mine" }, t, TODAY, { ...settings, me: "" }, DEFAULT_VIEW)).toEqual([]);
	});
	it("groups by member, naming and listing every member, unassigned last", () => {
		const members = [
			{ key: "ana lopez", name: "Ana López", note: "Ana López", path: "m/Ana López.md" },
			{ key: "carlos ruiz", name: "Carlos Ruiz", note: "Carlos Ruiz", path: "m/Carlos Ruiz.md" },
			{ key: "marta vidal", name: "Marta Vidal", note: "Marta Vidal", path: "m/Marta Vidal.md" },
		];
		const sel = selectTasks({ type: "inbox" }, t, TODAY, settings, DEFAULT_VIEW);
		const groups = groupTasks({ type: "inbox" }, sel, TODAY, { ...DEFAULT_VIEW, groupBy: "assignee" }, { members });
		expect(groups.map((g) => [g.label, g.tasks.map((x) => x.title)])).toEqual([
			["Ana López", ["a", "d"]],
			["Carlos Ruiz", ["b"]],
			["Ghost", ["e"]],
			["Marta Vidal", []], // empty group: a drop target on the board
			[tr("assignee.none"), ["c"]],
		]);
	});
});

describe("deadline filter", () => {
	it("selects open tasks that have both a date and a deadline", () => {
		const t = parseFileTasks("p.md", ["- [ ] a ⏳ 2026-11-11 📅 2026-11-15", "- [ ] b 📅 2026-11-15", "- [ ] c ⏳ 2026-11-11", "- [x] d ⏳ 2026-11-11 📅 2026-11-12 ✅ 2026-11-11", "- [ ] e 🔁 every week ⏳ 2026-11-11 📅 2026-11-15"].join("\n"));
		const r = selectTasks({ type: "filter", id: "deadline" }, t, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW).map((x) => x.title);
		expect(r).toEqual(["a"]);
	});
});

describe("in progress and cancelled filters", () => {
	it("selects started tasks and cancelled tasks, and leaves the other states out", () => {
		const t = parseFileTasks(
			"p.md",
			["- [/] started", "- [ ] parent", "\t- [x] child ✅ 2026-11-10", "- [ ] idle", "- [-] dropped", "- [x] finished ✅ 2026-11-10"].join("\n"),
		);
		const by = (id: "inprogress" | "cancelled") => selectTasks({ type: "filter", id }, t, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW).map((x) => x.title);
		expect(by("inprogress")).toEqual(["started"]);
		expect(by("cancelled")).toEqual(["dropped"]);
		const groups = groupTasks({ type: "filter", id: "cancelled" }, selectTasks({ type: "filter", id: "cancelled" }, t, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW), TODAY, DEFAULT_VIEW);
		expect(groups.map((g) => g.id)).toEqual(["all"]);
		expect(groups[0].tasks.map((x) => x.title)).toEqual(["dropped"]);
	});
});

describe("priority filters", () => {
	it("select open tasks by priority", () => {
		const t = parseFileTasks("p.md", ["- [ ] a 🔺", "- [ ] b ⏫", "- [ ] c 🔼", "- [ ] d", "- [x] e 🔺 ✅ 2026-11-10"].join("\n"));
		const by = (id: "p1" | "p2" | "p3" | "p4") =>
			selectTasks({ type: "filter", id }, t, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW).map((x) => x.title);
		expect(by("p1")).toEqual(["a"]);
		expect(by("p2")).toEqual(["b"]);
		expect(by("p3")).toEqual(["c"]);
		expect(by("p4")).toEqual(["d"]);
	});
});

describe("completed tasks", () => {
	beforeEach(() => clearRecentlyDone());

	it("are hidden by default and revealed by showCompleted", () => {
		expect(sel({ type: "inbox" })).toEqual(["open today", "no date"]);
		expect(sel({ type: "inbox" }, true)).toHaveLength(5);
		expect(sel({ type: "today" })).toEqual(["open today"]);
		expect(sel({ type: "today" }, true)).toEqual(["open today", "done today"]);
	});

	it("the Completed view lists them newest first, grouped by day", () => {
		const done = selectTasks({ type: "completed" }, tasks, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW);
		const groups = groupTasks({ type: "completed" }, done, TODAY, DEFAULT_VIEW);
		expect(groups.map((g) => g.id)).toEqual(["2026-11-11", "2026-11-10", "2026-11-09"]);
		expect(groups[0].tasks.map((t) => t.title)).toEqual(["done today"]);
	});

	it("a task completed in this session stays visible until navigation", () => {
		const t = tasks.find((x) => x.title === "done today")!;
		expect(sel({ type: "today" })).not.toContain("done today");
		markRecentlyDone(t);
		expect(sel({ type: "today" })).toContain("done today");
		// and it is not pushed to a trailing "Completed" group
		const list = selectTasks({ type: "today" }, tasks, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW);
		const groups = groupTasks({ type: "today" }, list, TODAY, DEFAULT_VIEW);
		expect(groups.map((g) => g.id)).not.toContain("done");
		clearRecentlyDone();
		expect(sel({ type: "today" })).not.toContain("done today");
	});
});

describe("cancelled tasks", () => {
	const list = parseFileTasks(
		"a.md",
		["- [ ] open", "- [x] finished ✅ 2026-11-11", "- [-] gone today ❌ 2026-11-11", "- [-] gone earlier ❌ 2026-11-09"].join("\n"),
	);
	const pick = (nav: Parameters<typeof selectTasks>[0], view: Partial<typeof DEFAULT_VIEW> = {}) =>
		selectTasks(nav, list, TODAY, DEFAULT_SETTINGS, { ...DEFAULT_VIEW, ...view }).map((t) => t.title);

	beforeEach(() => clearRecentlyDone());

	it("stay hidden until show cancelled, and are not part of show completed", () => {
		expect(pick({ type: "inbox" })).toEqual(["open"]);
		expect(pick({ type: "inbox" }, { showCompleted: true }).sort()).toEqual(["finished", "open"]);
		expect(pick({ type: "inbox" }, { showCancelled: true }).sort()).toEqual(["gone earlier", "gone today", "open"]);
		expect(pick({ type: "completed" })).toEqual(["finished"]);
	});

	it("Today shows only the ones cancelled today", () => {
		expect(pick({ type: "today" }, { showCancelled: true })).toEqual(["gone today"]);
		expect(pick({ type: "today" }, { showCompleted: true })).toEqual(["finished"]);
	});

	it("one cancelled this session stays in place; the rest sink to their own group", () => {
		const earlier = list.find((x) => x.title === "gone earlier")!;
		markRecentlyDone(earlier);
		expect(pick({ type: "inbox" })).toContain("gone earlier");
		const shown = selectTasks({ type: "inbox" }, list, TODAY, DEFAULT_SETTINGS, { ...DEFAULT_VIEW, showCancelled: true });
		const groups = groupTasks({ type: "inbox" }, shown, TODAY, DEFAULT_VIEW);
		expect(groups.map((g) => g.id)).toEqual(["all", "cancelled"]);
		expect(groups.find((g) => g.id === "all")!.tasks.map((t) => t.title)).toContain("gone earlier");
		expect(groups.find((g) => g.id === "cancelled")!.tasks.map((t) => t.title)).toEqual(["gone today"]);
	});
});

describe("sortTasks", () => {
	const titles = (lines: string[], view: Partial<typeof DEFAULT_VIEW> = {}) =>
		sortTasks(parseFileTasks("s.md", lines.join("\n")), { ...DEFAULT_VIEW, ...view }).map((t) => t.title);

	it("breaks a shared date by when the task was created", () => {
		const lines = [
			"- [ ] newer 📅 2026-11-11 ➕ 2026-11-10",
			"- [ ] older 📅 2026-11-11 ➕ 2026-11-01",
			"- [ ] none 📅 2026-11-11",
			"- [ ] sooner 📅 2026-11-09 ➕ 2026-11-12",
		];
		expect(titles(lines, { sortBy: "date", descending: false })).toEqual(["sooner", "older", "newer", "none"]);
		expect(titles(lines, { sortBy: "date", descending: true })).toEqual(["none", "newer", "older", "sooner"]);
	});

	it("keeps an earlier time ahead of an older task on the same date", () => {
		const lines = ["- [ ] afternoon 📅 2026-11-11 ⏰ 15:00 ➕ 2026-11-01", "- [ ] morning 📅 2026-11-11 ⏰ 09:00 ➕ 2026-11-10"];
		expect(titles(lines, { sortBy: "date", descending: false })).toEqual(["morning", "afternoon"]);
	});

	it("sorts by creation date, newest first when descending, with undated-creation tasks last", () => {
		const lines = ["- [ ] mid ➕ 2026-11-05", "- [ ] none", "- [ ] old ➕ 2026-11-01", "- [ ] new ➕ 2026-11-10"];
		expect(titles(lines, { sortBy: "created", descending: true })).toEqual(["new", "mid", "old", "none"]);
		expect(titles(lines, { sortBy: "created", descending: false })).toEqual(["old", "mid", "new", "none"]);
	});

	it("breaks a shared creation date by the task date", () => {
		const lines = ["- [ ] later 📅 2026-11-20 ➕ 2026-11-05", "- [ ] sooner 📅 2026-11-12 ➕ 2026-11-05"];
		expect(titles(lines, { sortBy: "created", descending: true })).toEqual(["sooner", "later"]);
	});

	it("uses the creation date after the date when sorting by priority", () => {
		const lines = ["- [ ] newer 🔺 📅 2026-11-11 ➕ 2026-11-10", "- [ ] older 🔺 📅 2026-11-11 ➕ 2026-11-01", "- [ ] low 📅 2026-11-01 ➕ 2026-11-01"];
		expect(titles(lines, { sortBy: "priority" })).toEqual(["older", "newer", "low"]);
	});
});

describe("manual sort", () => {
	it("follows the order of the lines, ignoring priority", () => {
		const list = parseFileTasks("m.md", ["- [ ] low 🔽", "- [ ] top 🔺", "- [ ] mid"].join("\n"));
		const manual = selectTasks({ type: "inbox" } as Parameters<typeof selectTasks>[0], list, TODAY, DEFAULT_SETTINGS, { ...DEFAULT_VIEW, sortBy: "manual" });
		expect(manual.map((x) => x.title)).toEqual(["low", "top", "mid"]);
	});
});

describe("taskMatchesQuery", () => {
	const list = parseFileTasks(
		"projects/Casa.md",
		["- [ ] pintar terraza #huerto", "\t- > barniz mate", "- [ ] llamar"].join("\n"),
		{ projectOf: () => "Casa" },
	);
	const pintar = list[0];
	const llamar = list.find((x) => x.title === "llamar")!;

	it("matches title, label, description and project, and ignores case", () => {
		expect(taskMatchesQuery(pintar, "terraza")).toBe(true);
		expect(taskMatchesQuery(pintar, "HUERTO")).toBe(true);
		expect(taskMatchesQuery(pintar, "barniz")).toBe(true);
		expect(taskMatchesQuery(pintar, "casa")).toBe(true);
		expect(taskMatchesQuery(llamar, "terraza")).toBe(false);
		expect(taskMatchesQuery(pintar, "  ")).toBe(true);
	});

	it("ignores diacritics in the query and in the task", () => {
		const list = parseFileTasks(
			"projects/Niñez.md",
			["- [ ] café con leche #mañana", "\t- > azúcar"].join("\n"),
			{ projectOf: () => "Niñez" },
		);
		const cafe = list[0];
		expect(taskMatchesQuery(cafe, "cafe")).toBe(true);
		expect(taskMatchesQuery(cafe, "CAFÉ")).toBe(true);
		expect(taskMatchesQuery(cafe, "manana")).toBe(true);
		expect(taskMatchesQuery(cafe, "azucar")).toBe(true);
		expect(taskMatchesQuery(cafe, "ninez")).toBe(true);
		expect(taskMatchesQuery(cafe, "niño")).toBe(false);
	});

	it("a query hides completed subtasks that do not match", () => {
		const tree = parseFileTasks("a.md", ["- [ ] parent match", "\t- [x] other done ✅ 2026-11-11", "\t- [ ] child match"].join("\n"));
		const parent = tree[0];
		const visible = new Set(tree.filter((x) => x.title.includes("match")));
		const view = { ...DEFAULT_VIEW, showCompleted: true };
		expect(nestedSubtasks(parent, visible, view).map((x) => x.title)).toEqual(["other done", "child match"]);
		expect(nestedSubtasks(parent, visible, view, "match").map((x) => x.title)).toEqual(["child match"]);
	});
});

describe("listedSubtasks", () => {
	const tree = parseFileTasks(
		"a.md",
		[
			"- [ ] parent 📅 2026-11-11",
			"\t- [ ] later 📅 2026-11-20",
			"\t\t- [ ] today child 📅 2026-11-11",
			"\t- [ ] also later",
			"\t- [x] finished ✅ 2026-11-09",
			"\t- [-] dropped ❌ 2026-11-09",
		].join("\n"),
	);
	const parent = tree[0];
	const byTitle = (title: string) => tree.find((x) => x.title === title)!;
	const visible = new Set([parent, byTitle("today child")]);

	it("lists children outside the view dimmed, and leaves a matching descendant as its own row", () => {
		expect(listedSubtasks(parent, visible, DEFAULT_VIEW).map((r) => [r.task.title, r.dimmed])).toEqual([
			["later", true],
			["also later", true],
		]);
		expect(listedSubtasks(byTitle("later"), visible, DEFAULT_VIEW)).toEqual([]);
	});

	it("keeps a matching child at full strength when its parent also matches", () => {
		const both = new Set([parent, byTitle("later")]);
		expect(listedSubtasks(parent, both, DEFAULT_VIEW).map((r) => [r.task.title, r.dimmed])).toEqual([
			["later", false],
			["also later", true],
		]);
	});

	it("shows settled children only when their switch is on, and dims them if they are outside the view", () => {
		expect(listedSubtasks(parent, visible, { ...DEFAULT_VIEW, showCompleted: true }).map((r) => [r.task.title, r.dimmed])).toEqual([
			["later", true],
			["also later", true],
			["finished", true],
		]);
		expect(listedSubtasks(parent, visible, { ...DEFAULT_VIEW, showCancelled: true }).some((r) => r.task.title === "dropped" && r.dimmed)).toBe(true);
	});

	it("a query still hides children that do not match", () => {
		expect(listedSubtasks(parent, visible, DEFAULT_VIEW, "later").map((r) => r.task.title)).toEqual(["later", "also later"]);
		expect(listedSubtasks(parent, visible, DEFAULT_VIEW, "today")).toEqual([]);
	});
});


describe("goal views and grouping", () => {
	const t = parseFileTasks("p.md", ["- [ ] gym 🧭 [[OBJ-03 - Rutina]]", "- [ ] laundry"].join("\n"));
	const goals = [{ key: "obj-03 - rutina", note: "OBJ-03 - Rutina", path: "g.md", status: "active" as const, progress: 30, area: "Salud", why: "" }];

	it("opens the tasks that point at that goal", () => {
		expect(selectTasks({ type: "goal", name: "OBJ-03 - Rutina" }, t, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW).map((x) => x.title)).toEqual(["gym"]);
	});

	it("groups by the goal note and leaves the rest last", () => {
		const groups = groupTasks({ type: "inbox" }, t, TODAY, { ...DEFAULT_VIEW, groupBy: "goal" }, { goals });
		expect(groups.map((g) => [g.id, g.tasks.map((x) => x.title)])).toEqual([
			["OBJ-03 - Rutina", ["gym"]],
			["·none", ["laundry"]],
		]);
	});

	it("a text query matches the goal name", () => {
		expect(taskMatchesQuery(t[0], "rutina")).toBe(true);
		expect(taskMatchesQuery(t[1], "rutina")).toBe(false);
	});
});

describe("project views with sub-projects", () => {
	const proj = (name: string, text: string) => parseFileTasks(`projects/${name}.md`, text, { projectOf: () => name });
	const all = [...proj("Web", "# Tasks\n- [ ] intro\n\n## Plan\n- [ ] plan it\n"), ...proj("Design", "# Tasks\n- [ ] logo\n"), ...proj("Icons", "# Tasks\n- [ ] svg set\n")];

	it("a parent project shows only its own tasks, never those of its sub-projects", () => {
		const titles = selectTasks({ type: "project", name: "Web" }, all, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW).map((x) => x.title).sort();
		expect(titles).toEqual(["intro", "plan it"]);
	});
});

describe("dashboard alert filters", () => {
	const t = parseFileTasks(
		"p.md",
		[
			"- [ ] started 🛫 2026-11-01 ⏳ 2026-11-20",
			"- [ ] starts today 🛫 2026-11-11",
			"- [x] done started 🛫 2026-11-01 ✅ 2026-11-05",
			"- [ ] a 🆔 a",
			"- [ ] b ⛔ a 🆔 b",
			"- [ ] c ⛔ b ⏳ 2026-11-11 📅 2026-11-15",
			"- [ ] far ⛔ c ⏳ 2026-11-11 📅 2027-01-01",
		].join("\n"),
	);
	linkDependencies(t);
	const by = (id: "started" | "blocking") => selectTasks({ type: "filter", id }, t, TODAY, DEFAULT_SETTINGS, DEFAULT_VIEW).map((x) => x.title);
	it("started lists open tasks whose start date has passed", () => {
		expect(by("started")).toEqual(["started"]);
	});
	it("blocking lists blockers, through the chain, of a deadline within the week", () => {
		expect(by("blocking")).toEqual(["a", "b"]);
	});
});

describe("overdueTasks", () => {
	it("lists open tasks dated before today, oldest first", () => {
		const list = parseFileTasks(
			"tasks/active.md",
			"- [ ] b 📅 2026-07-09\n- [ ] a 📅 2026-07-01\n- [x] done 📅 2026-07-01 ✅ 2026-07-02\n- [ ] today 📅 2026-07-10\n- [ ] none\n",
		);
		expect(overdueTasks(list, "2026-07-10").map((x) => x.title)).toEqual(["a", "b"]);
	});
});

describe("global search", () => {
	const found = parseFileTasks(
		"p.md",
		["- [x] Call Ana ✅ 2026-11-10", "- [ ] pay rent #calls", "- [ ] call the bank", "- [ ] other"].join("\n"),
	);
	const titles = (q: string) => searchTasks(found, q, DEFAULT_VIEW).map((x) => x.title);

	it("puts open tasks first, and title matches before the rest", () => {
		expect(titles("call")).toEqual(["call the bank", "pay rent", "Call Ana"]);
	});

	it("ignores case and accents, and finds nothing for an empty query", () => {
		expect(titles("CÁLL the")).toEqual(["call the bank"]);
		expect(titles("  ")).toEqual([]);
	});
});

describe("search words and labels", () => {
	const found = parseFileTasks("projects/Casa.md", ["- [ ] pintar la terraza #huerto", "\t- > barniz mate", "- [ ] ticket #12", "- [ ] llamar #work/urgente"].join("\n"), {
		projectOf: () => "Casa",
	});
	const titles = (q: string) => searchTasks(found, q, DEFAULT_VIEW).map((x) => x.title);

	it("needs every word, each in any field", () => {
		expect(titles("terraza barniz casa")).toEqual(["pintar la terraza"]);
		expect(titles("barniz terraza")).toEqual(["pintar la terraza"]);
		expect(titles("terraza llamar")).toEqual([]);
	});

	it("takes #name for a label that starts with it", () => {
		expect(titles("#huer")).toEqual(["pintar la terraza"]);
		expect(titles("#work casa")).toEqual(["llamar"]);
		expect(titles("#uerto")).toEqual([]);
	});
});
