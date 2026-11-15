import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { linkDependencies } from "../src/deps";
import { selectTasks } from "../src/filters";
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
