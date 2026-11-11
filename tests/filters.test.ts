import { beforeEach, describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { clearRecentlyDone, groupTasks, markRecentlyDone, selectTasks } from "../src/filters";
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
