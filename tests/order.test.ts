import { describe, expect, it } from "vitest";
import { moveInOrder, neighbour, sortByOrder } from "../src/order";
import { buildProjectTree, childrenMap } from "../src/projects";

describe("sortByOrder", () => {
	const id = (x: string) => x;
	it("is alphabetical until something is ordered", () => {
		expect(sortByOrder(["b", "c", "a"], [], id)).toEqual(["a", "b", "c"]);
	});
	it("puts ordered keys first, in order, then the rest alphabetically", () => {
		expect(sortByOrder(["a", "b", "c", "d"], ["c", "a"], id)).toEqual(["c", "a", "b", "d"]);
	});
	it("ignores stale keys in the saved order", () => {
		expect(sortByOrder(["a", "b"], ["gone", "b"], id)).toEqual(["b", "a"]);
	});
	it("sorts the unordered ones by label, not by key", () => {
		const items = [{ id: "1", name: "Zeta" }, { id: "2", name: "Alfa" }, { id: "3", name: "Mid" }];
		expect(sortByOrder(items, ["3"], (x) => x.id, (x) => x.name).map((x) => x.name)).toEqual(["Mid", "Alfa", "Zeta"]);
	});
});

describe("moveInOrder", () => {
	it("moves before and after a sibling, keeping the rest", () => {
		expect(moveInOrder(["a", "b", "c"], [], "c", "a", "before")).toEqual(["c", "a", "b"]);
		expect(moveInOrder(["a", "b", "c"], [], "a", "c", "after")).toEqual(["b", "c", "a"]);
		expect(moveInOrder(["a", "b", "c"], [], "a", "b", "after")).toEqual(["b", "a", "c"]);
	});
	it("does not touch other groups' relative order", () => {
		const next = moveInOrder(["x", "y"], ["p", "q", "x", "y"], "y", "x", "before");
		expect(next).toEqual(["y", "x", "p", "q"]);
		expect(sortByOrder(["p", "q"], next, (k) => k)).toEqual(["p", "q"]);
	});
	it("returns the same list when nothing changes or a key is not a sibling", () => {
		const order = ["a"];
		expect(moveInOrder(["a", "b"], order, "a", "b", "before")).toBe(order);
		expect(moveInOrder(["a", "b"], order, "a", "a", "after")).toBe(order);
		expect(moveInOrder(["a", "b"], order, "z", "a", "after")).toBe(order);
		expect(moveInOrder(["a", "b"], order, "a", "z", "after")).toBe(order);
	});
});

describe("neighbour", () => {
	it("finds the entry above or below, if any", () => {
		expect(neighbour(["a", "b", "c"], "b", -1)).toBe("a");
		expect(neighbour(["a", "b", "c"], "b", 1)).toBe("c");
		expect(neighbour(["a", "b", "c"], "a", -1)).toBeUndefined();
		expect(neighbour(["a", "b", "c"], "c", 1)).toBeUndefined();
		expect(neighbour(["a"], "z", 1)).toBeUndefined();
	});
});

describe("project tree with a saved order", () => {
	const parents: Record<string, string> = { Icons: "Web", Design: "Web" };
	const names = ["Web", "Home", "Design", "Icons"];
	const parentOf = (n: string) => parents[n];
	it("orders roots and children independently", () => {
		const tree = buildProjectTree(names, parentOf, ["Web", "Icons"]);
		expect(tree.map((n) => n.name)).toEqual(["Web", "Home"]);
		expect(tree[0].children.map((n) => n.name)).toEqual(["Icons", "Design"]);
		expect(childrenMap(names, parentOf, ["Icons"]).get("Web")).toEqual(["Icons", "Design"]);
	});
	it("keeps the alphabetical order without one", () => {
		expect(buildProjectTree(names, parentOf).map((n) => n.name)).toEqual(["Home", "Web"]);
	});
});
