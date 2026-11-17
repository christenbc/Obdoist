import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { linkDependencies } from "../src/deps";
import { selectTasks } from "../src/filters";
import { showsAsInProgress } from "../src/model";
import { compileFilter } from "../src/query";
import { DEFAULT_SETTINGS, DEFAULT_VIEW } from "../src/settings";
import { activeViewFilters } from "../src/viewfilters";

const TODAY = "2026-11-11";
const tasks = parseFileTasks(
	"inbox.md",
	["- [/] started 🔺", "- [/] started later ⏳ 2026-11-12", "- [ ] idle", "- [x] finished ✅ 2026-11-10", "- [ ] blocker 🆔 zz", "- [/] started and blocked ⛔ zz"].join("\n"),
);
linkDependencies(tasks);

describe("in progress filters", () => {
	const run = (q: string) => {
		const c = compileFilter(q, TODAY, {});
		if (!c.ok) throw new Error(c.error.message);
		return tasks.filter((x) => (c.includesDone || !x.done) && c.test(x)).map((x) => x.title);
	};

	it("`in progress` (and `inprogress`) match started tasks only", () => {
		expect(run("in progress")).toEqual(["started", "started later", "started and blocked"]);
		expect(run("inprogress")).toEqual(run("in progress"));
	});

	it("combines with the other keywords", () => {
		expect(run("in progress & p1")).toEqual(["started"]);
		expect(run("in progress & no date")).toEqual(["started", "started and blocked"]);
		expect(run("!in progress")).toEqual(["idle", "blocker"]);
	});
});

describe("Layout: in progress only", () => {
	const titles = (view = DEFAULT_VIEW) => selectTasks({ type: "inbox" }, tasks, TODAY, DEFAULT_SETTINGS, view).map((x) => x.title).sort();

	it("is off by default and then shows everything open", () => {
		expect(DEFAULT_VIEW.onlyInProgress).toBe(false);
		expect(titles()).toEqual(["blocker", "idle", "started", "started and blocked", "started later"]);
	});

	it("keeps only started tasks, and counts as an active filter", () => {
		const view = { ...DEFAULT_VIEW, onlyInProgress: true };
		expect(titles(view)).toEqual(["started", "started and blocked", "started later"]);
		expect(activeViewFilters(view).map((f) => f.key)).toEqual(["onlyInProgress"]);
		const [f] = activeViewFilters(view);
		expect(activeViewFilters({ ...view, ...f.clear })).toEqual([]);
	});

	it("combines with the other Layout filters", () => {
		expect(titles({ ...DEFAULT_VIEW, onlyInProgress: true, hideBlocked: true })).toEqual(["started", "started later"]);
	});
});

describe("a parent shows as in progress once a sub-task is done", () => {
	const tree = parseFileTasks(
		"inbox.md",
		[
			"- [ ] parent",
			"\t- [x] child done ✅ 2026-11-10",
			"\t- [ ] child open",
			"- [ ] grand",
			"\t- [ ] mid",
			"\t\t- [x] leaf ✅ 2026-11-10",
			"- [ ] untouched",
			"\t- [ ] only open",
			"- [ ] open parent",
			"\t- [-] cancelled child",
			"- [-] dropped",
			"\t- [x] dropped child ✅ 2026-11-10",
			"- [x] finished parent ✅ 2026-11-10",
			"\t- [x] finished child ✅ 2026-11-10",
			"- [/] started parent",
			"\t- [ ] started child",
		].join("\n"),
	);
	const byTitle = (title: string) => {
		const task = tree.find((x) => x.title === title);
		if (!task) throw new Error(title);
		return task;
	};

	it("fills every ancestor, and leaves a parent with no completed sub-task empty", () => {
		expect(showsAsInProgress(byTitle("parent"))).toBe(true);
		expect(showsAsInProgress(byTitle("grand"))).toBe(true);
		expect(showsAsInProgress(byTitle("mid"))).toBe(true);
		expect(showsAsInProgress(byTitle("untouched"))).toBe(false);
		expect(showsAsInProgress(byTitle("only open"))).toBe(false);
		expect(showsAsInProgress(byTitle("child open"))).toBe(false);
		expect(showsAsInProgress(byTitle("child done"))).toBe(false);
		expect(showsAsInProgress(byTitle("leaf"))).toBe(false);
	});

	it("keeps a started task in progress, and does not restyle a finished or cancelled one", () => {
		expect(showsAsInProgress(byTitle("started parent"))).toBe(true);
		expect(showsAsInProgress(byTitle("finished parent"))).toBe(false);
		expect(showsAsInProgress(byTitle("open parent"))).toBe(false);
		expect(showsAsInProgress(byTitle("dropped"))).toBe(false);
	});

	it("follows a sub-task toggled in the dialog before it is saved", () => {
		const parent = byTitle("untouched");
		const open = byTitle("only open");
		expect(showsAsInProgress({ ...parent, inProgress: false }, (s) => (s === open ? true : s.done))).toBe(true);
		const doneParent = byTitle("parent");
		const doneChild = byTitle("child done");
		expect(showsAsInProgress({ ...doneParent, inProgress: false }, (s) => (s === doneChild ? false : s.done))).toBe(false);
	});
});
