import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { linkDependencies } from "../src/deps";
import { buildGraph, DEFAULT_SHOW, Simulation, settle, type GraphInput } from "../src/graph";
import type { Goal } from "../src/goals";
import type { Member } from "../src/members";
import type { Task } from "../src/model";

const TODAY = "2026-11-12";
const projectOf = (p: string) => /projects\/([^/]+)\.md$/.exec(p)?.[1];

const ana: Member = { key: "ana lopez", name: "Ana López", note: "Ana López", path: "Obdoist/members/Ana López.md" };
const goal: Goal = { key: "ship it", note: "Ship it", path: "Obdoist/goals/Ship it.md", status: "active", progress: 40, area: "", why: "" };

function tasks(entries: [string, string][]): Task[] {
	const all: Task[] = [];
	for (const [path, md] of entries) all.push(...parseFileTasks(path, md, { projectOf }));
	linkDependencies(all);
	return all;
}

function input(list: Task[], extra: Partial<GraphInput> = {}): GraphInput {
	return {
		tasks: list,
		projects: [...new Set(list.map((t) => t.project).filter((n): n is string => !!n))],
		members: [ana],
		goals: [goal],
		parentOf: () => undefined,
		today: TODAY,
		show: { ...DEFAULT_SHOW },
		...extra,
	};
}

const ids = (g: ReturnType<typeof buildGraph>) => g.nodes.map((n) => n.id);
const linked = (g: ReturnType<typeof buildGraph>, a: string, b: string) => {
	const x = g.nodes.findIndex((n) => n.id === a);
	const y = g.nodes.findIndex((n) => n.id === b);
	return g.edges.some((e) => (e.a === x && e.b === y) || (e.a === y && e.b === x));
};

describe("graph data", () => {
	const list = tasks([
		["Obdoist/inbox.md", "- [ ] loose"],
		[
			"Obdoist/projects/Web.md",
			["- [ ] parent 🆔 p1", "\t- [ ] child", "- [ ] mine 🧭 [[Ship it]] 👤 [[Ana López]] #urgent", "- [x] finished", "- [ ] waits ⛔ p1"].join("\n"),
		],
	]);
	const g = buildGraph(input(list));

	it("has a hub per project, the inbox, goal and assigned member, and a dot per open task", () => {
		expect(ids(g)).toEqual(expect.arrayContaining(["p:Web", "inbox", "g:ship it", "m:ana lopez"]));
		expect(g.nodes.filter((n) => n.kind === "task")).toHaveLength(5); // the finished one is not drawn
	});

	it("hangs tasks from their hubs, subtasks from the parent, and links blockers", () => {
		const t = (title: string) => `t:${list.find((x) => x.title === title)!.key}`;
		expect(linked(g, t("mine"), "p:Web")).toBe(true);
		expect(linked(g, t("mine"), "g:ship it")).toBe(true);
		expect(linked(g, t("mine"), "m:ana lopez")).toBe(true);
		expect(linked(g, t("loose"), "inbox")).toBe(true);
		expect(linked(g, t("child"), t("parent"))).toBe(true);
		expect(linked(g, t("child"), "p:Web")).toBe(false);
		expect(g.edges.some((e) => e.kind === "block")).toBe(true);
	});

	it("draws labels only when asked", () => {
		expect(ids(g).some((id) => id.startsWith("l:"))).toBe(false);
		expect(ids(buildGraph(input(list, { show: { ...DEFAULT_SHOW, labels: true } })))).toContain("l:urgent");
	});

	it("sizes a label hub by its open tasks, like a project", () => {
		const two = tasks([["Obdoist/projects/Web.md", ["- [ ] a #big", "- [ ] b #big", "- [ ] c #big", "- [ ] d #small", "- [x] e #small"].join("\n")]]);
		const g2 = buildGraph(input(two, { show: { ...DEFAULT_SHOW, labels: true } }));
		const big = g2.nodes.find((n) => n.id === "l:big")!;
		const small = g2.nodes.find((n) => n.id === "l:small")!;
		expect([big.count, small.count]).toEqual([3, 1]);
		expect(big.r).toBeGreaterThan(small.r);
	});

	it("sizes a person by the open tasks assigned to them", () => {
		const bob: Member = { key: "bob", name: "Bob", note: "Bob", path: "Obdoist/members/Bob.md" };
		const work = tasks([["Obdoist/projects/Web.md", ["- [ ] a 👤 [[Ana López]]", "- [ ] b 👤 [[Bob]]", "- [ ] c 👤 [[Bob]]", "- [ ] d 👤 [[Bob]]"].join("\n")]]);
		const g2 = buildGraph(input(work, { members: [ana, bob] }));
		const a = g2.nodes.find((n) => n.id === "m:ana lopez")!;
		const b = g2.nodes.find((n) => n.id === "m:bob")!;
		expect([a.count, b.count]).toEqual([1, 3]);
		expect(b.r).toBeGreaterThan(a.r);
	});

	it("names a task without its wikilink brackets", () => {
		const linked = tasks([["Obdoist/projects/Web.md", ["- [ ] Review [[Brand brief]] and [[notes/Plan|the plan]]"].join("\n")]]);
		const g2 = buildGraph(input(linked));
		expect(g2.nodes.find((n) => n.kind === "task")!.label).toBe("Review Brand brief and the plan");
	});

	it("joins sub-projects to their parent", () => {
		const nested = buildGraph(input(list, { projects: ["Web", "Web/Docs"], parentOf: (n) => (n === "Web/Docs" ? "Web" : undefined) }));
		expect(linked(nested, "p:Web/Docs", "p:Web")).toBe(true);
	});

	it("without tasks, joins the hubs that share one", () => {
		const hubs = buildGraph(input(list, { show: { ...DEFAULT_SHOW, tasks: false } }));
		expect(hubs.nodes.every((n) => n.kind !== "task")).toBe(true);
		expect(linked(hubs, "p:Web", "g:ship it")).toBe(true);
		expect(linked(hubs, "p:Web", "m:ana lopez")).toBe(true);
	});

	it("keeps the most urgent tasks past the cap and says how many are left out", () => {
		const many = tasks([["Obdoist/projects/Big.md", [...Array.from({ length: 10 }, (_, i) => `- [ ] later ${i} ⏳ 2026-12-0${i % 9 + 1}`), "- [ ] late ⏳ 2026-11-01"].join("\n")]]);
		const capped = buildGraph(input(many, { maxTasks: 3 }));
		expect(capped.nodes.filter((n) => n.kind === "task")).toHaveLength(3);
		expect(capped.hidden).toBe(8);
		expect(capped.nodes.some((n) => n.label === "late" && n.tone === "overdue")).toBe(true);
	});

	it("is empty with nothing in it", () => {
		expect(buildGraph(input([], { members: [], goals: [], projects: [] })).nodes).toHaveLength(0);
	});
});

describe("graph layout", () => {
	const list = tasks([["Obdoist/projects/Web.md", Array.from({ length: 30 }, (_, i) => `- [ ] t${i}`).join("\n")], ["Obdoist/projects/Mobile.md", "- [ ] a\n- [ ] b"]]);

	it("settles to finite, spread-out positions and is repeatable", () => {
		const a = buildGraph(input(list));
		const b = buildGraph(input(list));
		settle(a, 300);
		settle(b, 300);
		for (const n of a.nodes) {
			expect(Number.isFinite(n.x) && Number.isFinite(n.y)).toBe(true);
		}
		expect(a.nodes.map((n) => [n.x, n.y])).toEqual(b.nodes.map((n) => [n.x, n.y]));
		const web = a.nodes.find((n) => n.id === "p:Web")!;
		const mobile = a.nodes.find((n) => n.id === "p:Mobile")!;
		expect(Math.hypot(web.x - mobile.x, web.y - mobile.y)).toBeGreaterThan(20);
	});

	it("stops by itself and wakes when poked", () => {
		const g = buildGraph(input(list));
		const sim = settle(g, 2000);
		expect(sim.settled).toBe(true);
		sim.reheat();
		expect(sim.settled).toBe(false);
		expect(sim).toBeInstanceOf(Simulation);
	});

	it("leaves a pinned node where it is", () => {
		const g = buildGraph(input(list));
		const sim = settle(g, 20);
		const n = g.nodes[0];
		n.fixed = true;
		const [x, y] = [n.x, n.y];
		sim.reheat();
		for (let i = 0; i < 30; i++) sim.tick();
		expect([n.x, n.y]).toEqual([x, y]);
	});
});
