import { setIcon } from "obsidian";
import { buildGraph, DEFAULT_SHOW, settle, Simulation, type Graph, type GraphInput, type GraphNode, type GraphShow, type GraphTone } from "../graph";
import { t } from "../i18n";
import type { NavTarget } from "../model";
import type { AvatarEnv } from "./Avatar";
import { ownTouches } from "./drawerswipe";

/** What the Overview gives the graph; the toggles are the graph's own. */
export type GraphSource = Omit<GraphInput, "show">;

const STORE = "obdoist-graph-show";

interface View {
	x: number;
	y: number;
	k: number;
}

interface Palette {
	bg: string;
	font: string;
	text: string;
	muted: string;
	faint: string;
	line: string;
	accent: string;
	tone: Record<GraphTone, string>;
}

/** Where the last drawing of the graph was left, so a redraw of the page does not shuffle it. */
export interface GraphMemo {
	nodes?: GraphNode[];
	view?: View;
	width?: number;
	touched?: boolean;
}

function loadShow(env: AvatarEnv): GraphShow {
	try {
		const raw = env.app.loadLocalStorage(STORE) as unknown;
		const parsed = typeof raw === "string" ? (JSON.parse(raw) as Partial<GraphShow>) : {};
		return { ...DEFAULT_SHOW, ...Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === "boolean")) };
	} catch {
		return { ...DEFAULT_SHOW };
	}
}

function saveShow(env: AvatarEnv, show: GraphShow): void {
	try {
		env.app.saveLocalStorage(STORE, JSON.stringify(show));
	} catch {
		/* private mode or no storage: the choice just is not kept */
	}
}

function readPalette(el: HTMLElement): Palette {
	const cs = getComputedStyle(el);
	const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
	const accent = v("--interactive-accent", "#7c5cff");
	return {
		bg: v("--background-primary", "#1e1e1e"),
		// a canvas font cannot hold var(): resolve the theme's family here
		font: v("--font-interface", "") || "-apple-system, BlinkMacSystemFont, sans-serif",
		text: v("--text-normal", "#ddd"),
		muted: v("--text-muted", "#999"),
		faint: v("--text-faint", "#777"),
		line: v("--background-modifier-border-hover", v("--background-modifier-border", "#555")),
		accent,
		tone: {
			green: v("--tdt-green", "#058527"),
			amber: v("--tdt-orange", "#eb8909"),
			red: v("--tdt-red", "#d1453b"),
			accent,
			p1: v("--tdt-p1", "#d1453b"),
			p2: v("--tdt-p2", "#eb8909"),
			p3: v("--tdt-p3", "#246fe0"),
			p4: v("--text-faint", "#888"),
			overdue: v("--tdt-red", "#d1453b"),
			label: v("--tdt-purple", "#692fc2"),
			member: accent,
		},
	};
}

/**
 * Force graph over projects, goals, people and open tasks, drawn on a canvas.
 * Read-only: a click only navigates. The layout is deterministic and rests when it has settled.
 */
export function renderGraph(parent: HTMLElement, source: GraphSource, go: (nav: NavTarget) => void, env: AvatarEnv, memo: GraphMemo = {}): void {
	const { owner, app } = env;
	const root = parent.createDiv({ cls: "tdt-graph" });
	const bar = root.createDiv({ cls: "tdt-graph-bar" });
	const stage = root.createDiv({ cls: "tdt-graph-stage" });
	const canvas = stage.createEl("canvas", { cls: "tdt-graph-canvas", attr: { role: "img", "aria-label": t("dash.graph"), tabindex: "0" } });
	const tip = stage.createDiv({ cls: "tdt-graph-tip" });
	tip.hide();
	const note = root.createDiv({ cls: "tdt-dash-note", text: t("graph.hint") });
	const empty = stage.createDiv({ cls: "tdt-dash-note tdt-graph-empty", text: t("graph.empty") });
	empty.hide();

	ownTouches(owner, stage); // dragging the graph sideways must not open a menu

	const show = loadShow(env);
	const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;

	let graph: Graph = { nodes: [], edges: [], hidden: 0 };
	let sim = new Simulation(graph);
	let neighbors: Set<number>[] = [];
	let palette = readPalette(root);
	let view: View = { x: 0, y: 0, k: 1 };
	let width = 0;
	let height = 0;
	let hover = -1;
	let raf = 0;
	let dirty = true;
	let full = false;
	/** the viewer moved or zoomed: stop re-fitting on their behalf */
	let touched = false;

	// ---- toolbar ----
	const chips: [keyof GraphShow, string][] = [
		["tasks", t("graph.tasks")],
		["goals", t("graph.goals")],
		["people", t("graph.people")],
		["labels", t("graph.labels")],
	];
	const chipEls = new Map<keyof GraphShow, HTMLButtonElement>();
	for (const [key, label] of chips) {
		const chip = bar.createEl("button", { cls: "tdt-graph-chip", type: "button", text: label });
		chipEls.set(key, chip);
		owner.registerDomEvent(chip, "click", () => {
			show[key] = !show[key];
			saveShow(env, show);
			rebuild();
		});
	}
	bar.createSpan({ cls: "tdt-graph-spacer" });
	const iconButton = (icon: string, label: string, on: () => void): HTMLButtonElement => {
		const b = bar.createEl("button", { cls: "tdt-graph-btn", type: "button", attr: { "aria-label": label, title: label } });
		setIcon(b, icon);
		owner.registerDomEvent(b, "click", on);
		return b;
	};
	iconButton("rotate-ccw", t("graph.reset"), () => {
		rebuild();
	});
	const fullBtn = iconButton("maximize-2", t("graph.fullscreen"), () => setFull(!full));

	function setFull(on: boolean): void {
		full = on;
		root.toggleClass("is-full", on);
		setIcon(fullBtn, on ? "minimize-2" : "maximize-2");
		note.toggle(!on);
		fit();
		resize();
		if (on) root.focus();
	}
	root.tabIndex = -1;
	owner.registerDomEvent(root, "keydown", (e) => {
		if (e.key === "Escape" && full) {
			e.stopPropagation();
			setFull(false);
		}
	});

	// ---- model ----
	function rebuild(keep = false): void {
		graph = buildGraph({ ...source, show });
		neighbors = graph.nodes.map(() => new Set<number>());
		for (const e of graph.edges) {
			neighbors[e.a].add(e.b);
			neighbors[e.b].add(e.a);
		}
		const kept = keep ? new Map((memo.nodes ?? []).map((n) => [n.id, n])) : new Map<string, GraphNode>();
		if (kept.size && graph.nodes.every((n) => kept.has(n.id))) {
			// nothing new to place: everything stays where it was
			for (const n of graph.nodes) {
				const old = kept.get(n.id)!;
				n.x = old.x;
				n.y = old.y;
			}
			sim = new Simulation(graph);
			sim.alpha = 0;
		} else sim = settle(graph, reduced ? 400 : 220);
		touched = false;
		hover = -1;
		for (const [key, el] of chipEls) {
			el.toggleClass("is-on", show[key]);
			el.setAttr("aria-pressed", String(show[key]));
		}
		const none = graph.nodes.length === 0;
		empty.toggle(none);
		canvas.toggle(!none);
		fit();
		// a view the user chose stays, unless the pane changed size
		if (keep && memo.touched && memo.view && memo.width === width) {
			view = memo.view;
			touched = true;
		}
		memo.nodes = graph.nodes;
		schedule();
	}

	/** Zoom and centre so the whole graph is in view. */
	function fit(): void {
		if (!width || !height || !graph.nodes.length) return;
		let x0 = Infinity;
		let y0 = Infinity;
		let x1 = -Infinity;
		let y1 = -Infinity;
		for (const n of graph.nodes) {
			x0 = Math.min(x0, n.x - n.r);
			y0 = Math.min(y0, n.y - n.r);
			x1 = Math.max(x1, n.x + n.r);
			y1 = Math.max(y1, n.y + n.r);
		}
		const pad = 56;
		const k = Math.max(0.1, Math.min(2.2, Math.min((width - pad) / Math.max(1, x1 - x0), (height - pad) / Math.max(1, y1 - y0))));
		view = { k, x: width / 2 - ((x0 + x1) / 2) * k, y: height / 2 - ((y0 + y1) / 2) * k };
		dirty = true;
	}

	function resize(): void {
		const rect = stage.getBoundingClientRect();
		const w = Math.max(1, Math.floor(rect.width));
		const h = Math.max(1, Math.floor(rect.height));
		if (w === width && h === height) return;
		const first = width === 0;
		width = w;
		height = h;
		const dpr = window.devicePixelRatio || 1;
		canvas.width = Math.floor(w * dpr);
		canvas.height = Math.floor(h * dpr);
		canvas.style.width = `${w}px`;
		canvas.style.height = `${h}px`;
		if (first) fit();
		dirty = true;
		schedule();
	}

	// ---- drawing ----
	const toWorld = (sx: number, sy: number) => ({ x: (sx - view.x) / view.k, y: (sy - view.y) / view.k });

	/** Dots grow with the square root of the zoom: they stay readable far out and do not balloon close up. */
	const rad = (n: GraphNode): number => n.r / Math.sqrt(view.k);

	function colorOf(n: GraphNode): string {
		return n.color ?? palette.tone[n.tone];
	}

	function draw(): void {
		if (!width) return;
		const dpr = window.devicePixelRatio || 1;
		ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx!.clearRect(0, 0, width, height);
		ctx!.translate(view.x, view.y);
		ctx!.scale(view.k, view.k);
		const k = view.k;
		const lit = hover >= 0 ? neighbors[hover] : null;
		const dim = (i: number) => hover >= 0 && i !== hover && !lit!.has(i);

		for (const e of graph.edges) {
			const a = graph.nodes[e.a];
			const b = graph.nodes[e.b];
			const on = hover < 0 || e.a === hover || e.b === hover;
			ctx!.globalAlpha = on ? (hover >= 0 ? 0.9 : 0.55) : 0.07;
			ctx!.strokeStyle = e.kind === "block" ? palette.tone.amber : hover >= 0 && on ? palette.accent : palette.line;
			ctx!.lineWidth = (e.kind === "parent" ? 1.2 : 1) / k;
			ctx!.setLineDash(e.kind === "block" ? [4 / k, 3 / k] : []);
			ctx!.beginPath();
			ctx!.moveTo(a.x, a.y);
			ctx!.lineTo(b.x, b.y);
			ctx!.stroke();
		}
		ctx!.setLineDash([]);

		graph.nodes.forEach((n, i) => {
			ctx!.globalAlpha = dim(i) ? 0.18 : 1;
			ctx!.fillStyle = colorOf(n);
			ctx!.beginPath();
			ctx!.arc(n.x, n.y, rad(n), 0, Math.PI * 2);
			ctx!.fill();
			if (n.kind === "goal") {
				// ring around the goal: how far its key results are
				ctx!.lineWidth = 2 / k;
				ctx!.strokeStyle = palette.faint;
				ctx!.globalAlpha = dim(i) ? 0.1 : 0.5;
				ctx!.beginPath();
				ctx!.arc(n.x, n.y, rad(n) + 3 / k, 0, Math.PI * 2);
				ctx!.stroke();
				if (n.progress) {
					ctx!.strokeStyle = palette.tone.green;
					ctx!.globalAlpha = dim(i) ? 0.2 : 1;
					ctx!.beginPath();
					ctx!.arc(n.x, n.y, rad(n) + 3 / k, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.min(100, n.progress)) / 100);
					ctx!.stroke();
				}
			}
			if (i === hover) {
				ctx!.globalAlpha = 1;
				ctx!.lineWidth = 1.5 / k;
				ctx!.strokeStyle = palette.text;
				ctx!.beginPath();
				ctx!.arc(n.x, n.y, rad(n) + 2 / k, 0, Math.PI * 2);
				ctx!.stroke();
			}
		});

		drawLabels(lit, dim);
		ctx!.globalAlpha = 1;
	}

	const widths = new Map<string, number>();
	let widthsFont = "";

	/** Text width on screen at 11px, measured once per string. */
	function textWidth(text: string): number {
		if (widthsFont !== palette.font) {
			widths.clear();
			widthsFont = palette.font;
		}
		let w = widths.get(text);
		if (w === undefined) {
			ctx!.save();
			ctx!.setTransform(1, 0, 0, 1, 0, 0);
			ctx!.font = `11px ${palette.font}`;
			w = ctx!.measureText(text).width;
			ctx!.restore();
			widths.set(text, w);
		}
		return w;
	}

	/**
	 * Names at a constant 11px on screen with a background halo. The hovered node and its neighbours come first,
	 * then hubs (largest first), then tasks; a name that would land on one already placed is left out.
	 */
	function drawLabels(lit: Set<number> | null, dim: (i: number) => boolean): void {
		const k = view.k;
		ctx!.textAlign = "center";
		ctx!.textBaseline = "top";
		ctx!.font = `${11 / k}px ${palette.font}`;
		ctx!.lineJoin = "round";
		ctx!.lineWidth = 3 / k;
		ctx!.strokeStyle = palette.bg;
		const order = graph.nodes.map((_, i) => i).sort((a, b) => {
			const rank = (i: number) => (i === hover ? 0 : lit?.has(i) ? 1 : graph.nodes[i].kind === "task" ? 3 : 2);
			return rank(a) - rank(b) || graph.nodes[b].r - graph.nodes[a].r;
		});
		const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
		const pad = 2 / k;
		for (const i of order) {
			const n = graph.nodes[i];
			const hub = n.kind !== "task";
			const near = i === hover || (lit?.has(i) ?? false);
			if (!near && dim(i)) continue;
			const fade = hub ? Math.max(0, Math.min(1, (k - 0.2) / 0.3)) : Math.max(0, Math.min(1, (k - 0.45) / 0.35));
			const alpha = near ? 1 : fade;
			if (alpha <= 0.05) continue;
			const text = n.label.length > 30 ? `${n.label.slice(0, 29)}…` : n.label;
			const w = textWidth(text) / k;
			const x0 = n.x - w / 2 - pad;
			const y0 = n.y + rad(n) + 2 / k;
			const box = { x0, y0, x1: x0 + w + pad * 2, y1: y0 + 14 / k + pad };
			if (!near && placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue;
			placed.push(box);
			ctx!.globalAlpha = alpha;
			ctx!.strokeText(text, n.x, y0);
			ctx!.fillStyle = hub || near ? palette.text : palette.muted;
			ctx!.fillText(text, n.x, y0);
		}
		ctx!.globalAlpha = 1;
	}

	function frame(): void {
		raf = 0;
		if (!canvas.isConnected) {
			// the page was redrawn: this graph is gone
			ro.disconnect();
			return;
		}
		if (!reduced && !sim.settled) {
			sim.tick();
			dirty = true;
			if (sim.settled && !touched) fit();
		}
		if (dirty) {
			dirty = false;
			draw();
			if (!full) Object.assign(memo, { view, width, touched });
		}
		if (!reduced && !sim.settled) schedule();
	}

	function schedule(): void {
		if (!raf) raf = window.requestAnimationFrame(frame);
	}

	// ---- input ----
	function hit(sx: number, sy: number): number {
		const p = toWorld(sx, sy);
		let best = -1;
		let bestD = Infinity;
		const slop = 5 / view.k;
		graph.nodes.forEach((n, i) => {
			const d = Math.hypot(n.x - p.x, n.y - p.y);
			if (d <= rad(n) + slop && d < bestD) {
				best = i;
				bestD = d;
			}
		});
		return best;
	}

	const local = (e: PointerEvent | WheelEvent | MouseEvent) => {
		const r = canvas.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	};

	function open(n: GraphNode, newLeaf: boolean): void {
		if (n.path) void app.workspace.openLinkText(n.path, "", newLeaf);
		else if (n.nav) go(n.nav);
	}

	function showTip(i: number, sx: number, sy: number): void {
		if (i < 0) {
			tip.hide();
			return;
		}
		const n = graph.nodes[i];
		tip.empty();
		tip.createDiv({ cls: "tdt-graph-tip-t", text: n.label });
		if (n.kind !== "task") tip.createDiv({ cls: "tdt-graph-tip-s", text: n.count === 1 ? t("graph.open1") : t("graph.open", n.count) });
		tip.show();
		tip.style.left = `${Math.min(width - tip.offsetWidth - 4, sx + 12)}px`;
		tip.style.top = `${Math.min(height - tip.offsetHeight - 4, sy + 12)}px`;
	}

	const pointers = new Map<number, { x: number; y: number }>();
	let drag: { node: number; moved: boolean; sx: number; sy: number } | null = null;
	let pan: { x: number; y: number; moved: boolean } | null = null;
	let pinch = 0;

	function zoomAt(sx: number, sy: number, factor: number): void {
		touched = true;
		const k = Math.max(0.15, Math.min(6, view.k * factor));
		const p = toWorld(sx, sy);
		view = { k, x: sx - p.x * k, y: sy - p.y * k };
		dirty = true;
		schedule();
	}

	owner.registerDomEvent(canvas, "pointerdown", (e) => {
		const p = local(e);
		pointers.set(e.pointerId, p);
		canvas.setPointerCapture(e.pointerId);
		if (pointers.size === 2) {
			const [a, b] = [...pointers.values()];
			pinch = Math.hypot(a.x - b.x, a.y - b.y);
			drag = null;
			pan = null;
			return;
		}
		const i = hit(p.x, p.y);
		if (i >= 0) {
			drag = { node: i, moved: false, sx: p.x, sy: p.y };
		} else {
			pan = { x: p.x - view.x, y: p.y - view.y, moved: false };
		}
	});

	owner.registerDomEvent(canvas, "pointermove", (e) => {
		const p = local(e);
		if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
		if (pointers.size === 2) {
			const [a, b] = [...pointers.values()];
			const d = Math.hypot(a.x - b.x, a.y - b.y);
			if (pinch > 0 && d > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
			pinch = d;
			return;
		}
		if (drag) {
			if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) > 4) {
				drag.moved = true;
				graph.nodes[drag.node].fixed = true;
				tip.hide();
			}
			if (drag.moved) {
				const n = graph.nodes[drag.node];
				const w = toWorld(p.x, p.y);
				n.x = w.x;
				n.y = w.y;
				if (!reduced) sim.reheat(0.3);
				dirty = true;
				schedule();
			}
			return;
		}
		if (pan) {
			if (!pan.moved && Math.hypot(p.x - view.x - pan.x, p.y - view.y - pan.y) > 3) pan.moved = true;
			touched = true;
			view = { ...view, x: p.x - pan.x, y: p.y - pan.y };
			dirty = true;
			schedule();
			return;
		}
		const i = hit(p.x, p.y);
		canvas.style.cursor = i >= 0 ? "pointer" : "";
		if (i !== hover) {
			hover = i;
			dirty = true;
			schedule();
		}
		showTip(i, p.x, p.y);
	});

	const release = (e: PointerEvent, cancelled: boolean) => {
		pointers.delete(e.pointerId);
		if (pointers.size < 2) pinch = 0;
		if (drag) {
			const n = graph.nodes[drag.node];
			const clicked = !drag.moved && !cancelled;
			n.fixed = false;
			if (clicked) {
				if (n.nav && !(e.ctrlKey || e.metaKey)) go(n.nav);
				else open(n, e.ctrlKey || e.metaKey);
			}
			drag = null;
		}
		pan = null;
	};
	owner.registerDomEvent(canvas, "pointerup", (e) => release(e, false));
	owner.registerDomEvent(canvas, "pointercancel", (e) => release(e, true));
	owner.registerDomEvent(canvas, "pointerleave", () => {
		if (drag || pan || hover < 0) return;
		hover = -1;
		tip.hide();
		dirty = true;
		schedule();
	});

	// Page scroll stays page scroll; the wheel only zooms with a modifier (a trackpad pinch sends one) or when full screen.
	owner.registerDomEvent(
		canvas,
		"wheel",
		(e) => {
			if (!full && !(e.ctrlKey || e.metaKey)) return;
			e.preventDefault();
			const p = local(e);
			zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
		},
		{ passive: false },
	);

	owner.registerDomEvent(canvas, "dblclick", (e) => {
		const p = local(e);
		const i = hit(p.x, p.y);
		if (i < 0) fit();
		else if (graph.nodes[i].path) open(graph.nodes[i], false);
	});

	// ---- lifecycle ----
	const ro = new ResizeObserver(() => resize());
	ro.observe(stage);
	owner.register(() => {
		ro.disconnect();
		if (raf) window.cancelAnimationFrame(raf);
	});
	owner.registerEvent(
		app.workspace.on("css-change", () => {
			palette = readPalette(root);
			dirty = true;
			schedule();
		}),
	);

	resize();
	rebuild(true);
}
