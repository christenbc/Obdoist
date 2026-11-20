/**
 * The Overview graph: which things exist and what points at what, then where they sit.
 * Nothing here touches the DOM or the vault.
 *
 * - Hubs are projects (and the inbox), goals, people and, when asked, labels.
 * - Open tasks are the small dots. Past `maxTasks` the least urgent are left out.
 * - A subtask hangs from its parent when the parent is drawn, else from its project.
 * - With tasks hidden, hubs that share a task are joined directly, so the shape survives.
 */
import type { Health } from "./dashboard";
import { goalKey, type Goal } from "./goals";
import { memberKey, memberColor, type Member } from "./members";
import type { NavTarget, Task } from "./model";
import { plainTitle } from "./parentmatch";
import { taskDate } from "./taskdates";

export type GraphKind = "project" | "inbox" | "goal" | "member" | "label" | "task";
export type GraphTone = "green" | "amber" | "red" | "accent" | "p1" | "p2" | "p3" | "p4" | "overdue" | "label" | "member";
export type EdgeKind = "link" | "parent" | "block";

export interface GraphNode {
	id: string;
	kind: GraphKind;
	label: string;
	tone: GraphTone;
	/** a plain CSS colour that wins over `tone` (a member's own colour) */
	color?: string;
	/** radius in graph units */
	r: number;
	/** open tasks behind a hub */
	count: number;
	/** 0–100, goals only */
	progress?: number;
	nav?: NavTarget;
	/** note to open on a modifier click or when there is no page for it */
	path?: string;
	x: number;
	y: number;
	vx: number;
	vy: number;
	fixed?: boolean;
}

export interface GraphEdge {
	a: number;
	b: number;
	kind: EdgeKind;
}

export interface Graph {
	nodes: GraphNode[];
	edges: GraphEdge[];
	/** open tasks left out by the cap */
	hidden: number;
}

export interface GraphShow {
	tasks: boolean;
	goals: boolean;
	people: boolean;
	labels: boolean;
}

export interface GraphInput {
	tasks: Task[];
	projects: string[];
	members: Member[];
	goals: Goal[];
	parentOf: (name: string) => string | undefined;
	today: string;
	health?: ReadonlyMap<string, Health>;
	show: GraphShow;
	/** open tasks drawn at most; default 400 */
	maxTasks?: number;
	inboxLabel?: string;
}

export const DEFAULT_SHOW: GraphShow = { tasks: true, goals: true, people: true, labels: false };
export const MAX_GRAPH_TASKS = 400;

const isOpen = (t: Task): boolean => !t.done && !t.cancelled;

/** Most urgent first: overdue, then P1, then dated, then the rest. */
function urgency(t: Task, today: string): [number, string] {
	const d = taskDate(t) ?? "";
	if (d && d < today) return [0, d];
	if (t.priority === 1) return [1, d || "9999"];
	if (d) return [2, d];
	return [3, ""];
}

export function buildGraph(input: GraphInput): Graph {
	const { show, today } = input;
	const nodes: GraphNode[] = [];
	const edges: GraphEdge[] = [];
	const index = new Map<string, number>();
	const seen = new Set<string>();

	const add = (n: Omit<GraphNode, "x" | "y" | "vx" | "vy">): number => {
		const at = nodes.length;
		nodes.push({ ...n, x: 0, y: 0, vx: 0, vy: 0 });
		index.set(n.id, at);
		return at;
	};
	const link = (a: number | undefined, b: number | undefined, kind: EdgeKind = "link"): void => {
		if (a === undefined || b === undefined || a === b) return;
		const key = a < b ? `${a}:${b}` : `${b}:${a}`;
		if (seen.has(key)) return;
		seen.add(key);
		edges.push({ a, b, kind });
	};

	const open = input.tasks.filter(isOpen);
	const perProject = new Map<string, number>();
	const perGoal = new Map<string, number>();
	const perMember = new Map<string, number>();
	const perLabel = new Map<string, number>();
	let inbox = 0;
	for (const t of open) {
		if (t.project) perProject.set(t.project, (perProject.get(t.project) ?? 0) + 1);
		else inbox++;
		if (t.goal) perGoal.set(goalKey(t.goal), (perGoal.get(goalKey(t.goal)) ?? 0) + 1);
		for (const l of t.labels) perLabel.set(l, (perLabel.get(l) ?? 0) + 1);
		if (t.assignee) perMember.set(memberKey(t.assignee), (perMember.get(memberKey(t.assignee)) ?? 0) + 1);
	}
	const hubRadius = (n: number): number => Math.min(20, 6 + 1.8 * Math.sqrt(n));

	// projects, parents before children so a sub-project is always drawn
	const names = new Set(input.projects);
	for (const t of open) if (t.project) names.add(t.project);
	for (const name of [...names]) for (let p = input.parentOf(name), guard = 0; p && guard < 16; p = input.parentOf(p), guard++) names.add(p);
	for (const name of [...names].sort((x, y) => x.localeCompare(y))) {
		const count = perProject.get(name) ?? 0;
		const tone: GraphTone = input.health?.get(name) ?? "accent";
		add({ id: `p:${name}`, kind: "project", label: name, tone, r: hubRadius(count), count, nav: { type: "project", name } });
	}
	for (const name of names) {
		const parent = input.parentOf(name);
		if (parent) link(index.get(`p:${name}`), index.get(`p:${parent}`), "parent");
	}
	if (inbox > 0) add({ id: "inbox", kind: "inbox", label: input.inboxLabel ?? "Inbox", tone: "accent", r: hubRadius(inbox), count: inbox, nav: { type: "inbox" } });

	if (show.goals) {
		for (const g of input.goals) {
			const count = perGoal.get(g.key) ?? 0;
			if ((g.status === "abandoned" || g.status === "completed") && !count) continue;
			add({ id: `g:${g.key}`, kind: "goal", label: g.note, tone: "accent", r: 8, count, progress: g.progress, nav: { type: "goal", name: g.note }, path: g.path });
		}
	}
	if (show.people) {
		for (const m of input.members) {
			const count = perMember.get(m.key) ?? 0;
			if (!count) continue;
			add({ id: `m:${m.key}`, kind: "member", label: m.name, tone: "member", color: memberColor(m), r: hubRadius(count), count, path: m.path });
		}
	}

	const shown = [...open].sort((a, b) => {
		const [ua, da] = urgency(a, today);
		const [ub, db] = urgency(b, today);
		return ua - ub || da.localeCompare(db) || a.key.localeCompare(b.key);
	});
	const cap = input.maxTasks ?? MAX_GRAPH_TASKS;
	const drawn = show.tasks ? shown.slice(0, cap) : [];
	const hidden = show.tasks ? Math.max(0, shown.length - drawn.length) : 0;
	const inDrawn = new Set(drawn);

	const labelNode = (label: string): number | undefined => {
		if (!show.labels) return undefined;
		const id = `l:${label}`;
		const count = perLabel.get(label) ?? 0;
		return index.get(id) ?? add({ id, kind: "label", label: `#${label}`, tone: "label", r: hubRadius(count), count, nav: { type: "label", name: label } });
	};
	const hubsOf = (t: Task): number[] => {
		const out: number[] = [];
		const home = t.project ? index.get(`p:${t.project}`) : index.get("inbox");
		if (home !== undefined) out.push(home);
		if (t.goal) {
			const g = index.get(`g:${goalKey(t.goal)}`);
			if (g !== undefined) out.push(g);
		}
		if (t.assignee) {
			const m = index.get(`m:${memberKey(t.assignee)}`);
			if (m !== undefined) out.push(m);
		}
		for (const l of t.labels) {
			const ln = labelNode(l);
			if (ln !== undefined) out.push(ln);
		}
		return out;
	};

	if (!show.tasks) {
		// the tasks are not drawn: hubs that share one are joined, star-shaped from its project
		for (const t of open) {
			const [home, ...rest] = hubsOf(t);
			for (const other of rest) link(home, other);
		}
		return { nodes, edges, hidden };
	}

	for (const t of drawn) {
		add({
			id: `t:${t.key}`,
			kind: "task",
			// `[[Note]]` reads as Note: brackets are for the editor, not the graph
			label: plainTitle(t.title),
			tone: taskTone(t, today),
			r: t.priority === 1 ? 3.6 : 3,
			count: 0,
			path: t.path,
		});
	}
	for (const t of drawn) {
		const me = index.get(`t:${t.key}`);
		const parent = t.parent && inDrawn.has(t.parent) ? index.get(`t:${t.parent.key}`) : undefined;
		const [home, ...rest] = hubsOf(t);
		if (parent !== undefined) link(me, parent, "parent");
		else link(me, home);
		for (const other of rest) link(me, other);
		for (const b of t.blockers) if (inDrawn.has(b)) link(me, index.get(`t:${b.key}`), "block");
	}
	return { nodes, edges, hidden };
}

function taskTone(t: Task, today: string): GraphTone {
	const d = taskDate(t);
	if (d && d < today) return "overdue";
	return (`p${t.priority}`) as GraphTone;
}

// ---- layout ----------------------------------------------------------------

export interface ForceOptions {
	/** how hard nodes push each other apart */
	repel: number;
	/** rest length of a link */
	linkDistance: number;
	linkStrength: number;
	/** pull toward the middle */
	center: number;
}

export const DEFAULT_FORCES: ForceOptions = { repel: 2600, linkDistance: 70, linkStrength: 0.9, center: 0.03 };

/** Small deterministic generator: the same graph always lands in the same shape. */
function rng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Hubs on a spiral; each task starts close to the first thing it hangs from. */
export function seedPositions(graph: Graph): void {
	const rand = rng(1337);
	const { nodes, edges } = graph;
	/** task -> what it hangs from; a hub is preferred over another task */
	const first = new Map<number, number>();
	for (const e of edges) {
		for (const [x, y] of [[e.a, e.b], [e.b, e.a]] as const) {
			if (nodes[x].kind !== "task") continue;
			const have = first.get(x);
			if (have === undefined || (nodes[have].kind === "task" && nodes[y].kind !== "task")) first.set(x, y);
		}
	}
	let h = 0;
	for (const n of nodes) {
		if (n.kind === "task") continue;
		const radius = 120 * Math.sqrt(h + 0.5);
		const angle = h * 2.399963;
		n.x = Math.cos(angle) * radius;
		n.y = Math.sin(angle) * radius;
		h++;
	}
	nodes.forEach((n, i) => {
		if (n.kind !== "task") return;
		const anchor = nodes[first.get(i) ?? -1];
		const angle = rand() * Math.PI * 2;
		const dist = 30 + rand() * 50;
		n.x = (anchor?.x ?? 0) + Math.cos(angle) * dist;
		n.y = (anchor?.y ?? 0) + Math.sin(angle) * dist;
	});
	for (const n of nodes) {
		n.vx = 0;
		n.vy = 0;
	}
}

export class Simulation {
	alpha = 1;
	private readonly degree: number[];
	private readonly bias: number[];

	constructor(
		private readonly graph: Graph,
		private readonly forces: ForceOptions = DEFAULT_FORCES,
	) {
		const { nodes, edges } = graph;
		this.degree = nodes.map(() => 0);
		for (const e of edges) {
			this.degree[e.a]++;
			this.degree[e.b]++;
		}
		this.bias = edges.map((e) => this.degree[e.a] / (this.degree[e.a] + this.degree[e.b]));
	}

	get settled(): boolean {
		return this.alpha < 0.004;
	}

	reheat(alpha = 0.6): void {
		this.alpha = Math.max(this.alpha, alpha);
	}

	tick(): void {
		const { nodes, edges } = this.graph;
		const f = this.forces;
		const a = this.alpha;
		const n = nodes.length;

		// repulsion, bounded in reach so far-apart clusters do not push for nothing
		const reach2 = 420 * 420;
		for (let i = 0; i < n; i++) {
			const p = nodes[i];
			for (let j = i + 1; j < n; j++) {
				const q = nodes[j];
				let dx = q.x - p.x;
				let dy = q.y - p.y;
				let d2 = dx * dx + dy * dy;
				if (d2 > reach2) continue;
				if (d2 < 1) {
					dx = (i % 2 ? 1 : -1) * 0.5;
					dy = (j % 2 ? 1 : -1) * 0.5;
					d2 = 1;
				}
				const d = Math.sqrt(d2);
				const k = (f.repel * a * (1 + (p.r * q.r) / 40)) / d2;
				const fx = (dx / d) * k;
				const fy = (dy / d) * k;
				if (!p.fixed) {
					p.vx -= fx;
					p.vy -= fy;
				}
				if (!q.fixed) {
					q.vx += fx;
					q.vy += fy;
				}
			}
		}

		for (let i = 0; i < edges.length; i++) {
			const e = edges[i];
			const p = nodes[e.a];
			const q = nodes[e.b];
			let dx = q.x + q.vx - p.x - p.vx;
			let dy = q.y + q.vy - p.y - p.vy;
			const d = Math.sqrt(dx * dx + dy * dy) || 1;
			const rest = f.linkDistance + p.r + q.r - 6 + (e.kind === "block" ? 18 : 0);
			const pull = ((d - rest) / d) * f.linkStrength * a * (e.kind === "block" ? 0.3 : 1);
			dx *= pull;
			dy *= pull;
			const bq = this.bias[i];
			if (!q.fixed) {
				q.vx -= dx * (1 - bq);
				q.vy -= dy * (1 - bq);
			}
			if (!p.fixed) {
				p.vx += dx * bq;
				p.vy += dy * bq;
			}
		}

		for (const p of nodes) {
			if (p.fixed) {
				p.vx = 0;
				p.vy = 0;
				continue;
			}
			p.vx -= p.x * f.center * a;
			p.vy -= p.y * f.center * a;
			p.vx *= 0.6;
			p.vy *= 0.6;
			p.x += p.vx;
			p.y += p.vy;
		}
		this.alpha += (0 - this.alpha) * 0.0228;
	}
}

/** Run the layout to rest without drawing, for a first frame that is already settled. */
export function settle(graph: Graph, ticks = 90, forces: ForceOptions = DEFAULT_FORCES): Simulation {
	seedPositions(graph);
	const sim = new Simulation(graph, forces);
	for (let i = 0; i < ticks && !sim.settled; i++) sim.tick();
	return sim;
}
