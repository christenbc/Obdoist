import { describe, expect, it } from "vitest";
import { ancestorsOf, buildProjectTree, childrenMap, descendantsOf, flattenProjectTree, wouldCycle, type ProjectNode } from "../src/projects";

const parents: Record<string, string> = { Design: "Web", Build: "Web", Icons: "Design", Orphan: "Gone" };
const names = ["Web", "Design", "Build", "Icons", "Home", "Orphan"];
const parentOf = (n: string) => parents[n];

const shape = (nodes: ProjectNode[]): unknown => nodes.map((n) => (n.children.length ? { [n.name]: shape(n.children) } : n.name));

describe("project tree", () => {
	it("nests children under their parent, alphabetical at every level", () => {
		expect(shape(buildProjectTree(names, parentOf))).toEqual(["Home", "Orphan", { Web: ["Build", { Design: ["Icons"] }] }]);
	});

	it("lists parents before their children, indented by depth", () => {
		expect(flattenProjectTree(buildProjectTree(names, parentOf)).map((n) => `${n.depth}:${n.name}`)).toEqual([
			"0:Home",
			"0:Orphan",
			"0:Web",
			"1:Build",
			"1:Design",
			"2:Icons",
		]);
	});

	it("records the depth of each node", () => {
		const web = buildProjectTree(names, parentOf).find((n) => n.name === "Web")!;
		expect(web.depth).toBe(0);
		expect(web.children[1].depth).toBe(1);
		expect(web.children[1].children[0].depth).toBe(2);
	});

	it("treats a project whose parent does not exist, or is itself, as top level", () => {
		const t = buildProjectTree(["A", "B"], (n) => (n === "A" ? "Missing" : "B"));
		expect(t.map((n) => n.name)).toEqual(["A", "B"]);
		expect(t.every((n) => n.depth === 0 && n.children.length === 0)).toBe(true);
		expect(buildProjectTree(["Solo"], () => "Solo").map((n) => n.name)).toEqual(["Solo"]);
	});

	it("lists every project exactly once even when parents form a cycle", () => {
		const cyc: Record<string, string> = { A: "B", B: "A", C: "A" };
		const flat: string[] = [];
		const walk = (ns: ProjectNode[]) => ns.forEach((n) => (flat.push(n.name), walk(n.children)));
		walk(buildProjectTree(["A", "B", "C"], (n) => cyc[n]));
		expect(flat.sort()).toEqual(["A", "B", "C"]);
	});
});

describe("project relations", () => {
	it("finds direct children, descendants and ancestors", () => {
		expect(childrenMap(names, parentOf).get("Web")).toEqual(["Build", "Design"]);
		expect(descendantsOf("Web", names, parentOf).sort()).toEqual(["Build", "Design", "Icons"]);
		expect(descendantsOf("Home", names, parentOf)).toEqual([]);
		expect(ancestorsOf("Icons", names, parentOf)).toEqual(["Design", "Web"]);
		expect(ancestorsOf("Orphan", names, parentOf)).toEqual([]);
	});

	it("does not loop on cycles", () => {
		const cyc: Record<string, string> = { A: "B", B: "A" };
		expect(ancestorsOf("A", ["A", "B"], (n) => cyc[n])).toEqual(["B"]);
		expect(descendantsOf("A", ["A", "B"], (n) => cyc[n])).toEqual(["B"]);
	});

	it("detects moves that would create a cycle", () => {
		expect(wouldCycle("Web", "Web", names, parentOf)).toBe(true);
		expect(wouldCycle("Web", "Icons", names, parentOf)).toBe(true);
		expect(wouldCycle("Design", "Build", names, parentOf)).toBe(false);
		expect(wouldCycle("Icons", "Web", names, parentOf)).toBe(false);
	});
});
