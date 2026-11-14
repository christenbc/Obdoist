import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW } from "../src/settings";
import { activeViewFilters, clearAll } from "../src/viewfilters";

describe("active Layout filters", () => {
	it("lists nothing for a default view, whatever its grouping, sorting or completed option", () => {
		expect(activeViewFilters(DEFAULT_VIEW)).toEqual([]);
		expect(activeViewFilters({ ...DEFAULT_VIEW, mode: "board", groupBy: "priority", sortBy: "date", descending: false, showCompleted: true })).toEqual([]);
	});

	it("lists each filter that is set, in menu order", () => {
		const view = { ...DEFAULT_VIEW, hideBlocked: true, assignee: "me", label: "italian", priority: 1 as const };
		expect(activeViewFilters(view).map((f) => f.key)).toEqual(["priority", "label", "assignee", "hideBlocked"]);
	});

	it("each filter knows how to switch itself off", () => {
		const view = { ...DEFAULT_VIEW, priority: 1 as const, label: "italian" };
		const [p, l] = activeViewFilters(view);
		expect({ ...view, ...p.clear }).toEqual({ ...view, priority: 0 });
		expect({ ...view, ...l.clear }).toEqual({ ...view, label: "" });
	});

	it("clearing all returns the view to its default filters and leaves the rest alone", () => {
		const view = { ...DEFAULT_VIEW, mode: "board" as const, groupBy: "label" as const, priority: 2 as const, assignee: "none", hideBlocked: true };
		const next = { ...view, ...clearAll(activeViewFilters(view)) };
		expect(activeViewFilters(next)).toEqual([]);
		expect(next.mode).toBe("board");
		expect(next.groupBy).toBe("label");
	});
});
