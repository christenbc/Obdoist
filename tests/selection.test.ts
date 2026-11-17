import { describe, expect, it } from "vitest";
import { cancelTargets, completionPlan, labelState, labelsAfter, progressTargets, toggleTargets, withoutDescendants } from "../src/bulk";
import type { Task } from "../src/model";
import { Selection } from "../src/views/selection";

const mk = (title: string, extra: Partial<Task> = {}, path = "a.md"): Task => ({ path, titleRaw: title, title, labels: [], done: false, isBlocked: false, inProgress: false, ...extra }) as Task;

describe("Selection", () => {
	const a = mk("a");
	const b = mk("b");
	const c = mk("c");
	const d = mk("d", {}, "other.md");

	it("toggles tasks and reports selecting mode", () => {
		const s = new Selection();
		expect(s.selecting).toBe(false);
		s.toggle(a);
		expect(s.has(a)).toBe(true);
		expect(s.selecting).toBe(true);
		s.toggle(a);
		expect(s.has(a)).toBe(false);
		expect(s.selecting).toBe(false);
		s.active = true; // entered on purpose: stays on with nothing selected
		expect(s.selecting).toBe(true);
	});

	it("selects the range between the anchor and a Shift-click, in either direction", () => {
		const s = new Selection();
		const ids = [a, b, c, d].map((x) => Selection.id(x));
		s.toggle(a);
		s.range(ids[2], ids);
		expect([a, b, c, d].map((x) => s.has(x))).toEqual([true, true, true, false]);
		const t = new Selection();
		t.toggle(d);
		t.range(ids[1], ids);
		expect([a, b, c, d].map((x) => t.has(x))).toEqual([false, true, true, true]);
	});

	it("a Shift-click without an anchor selects just that row", () => {
		const s = new Selection();
		s.range(Selection.id(b), [a, b, c].map((x) => Selection.id(x)));
		expect(s.size).toBe(1);
		expect(s.has(b)).toBe(true);
	});

	it("tells tasks of different notes apart and survives the index rebuilding its Task objects", () => {
		const s = new Selection();
		s.toggle(a);
		const rebuilt = [mk("a", { line: 9 } as Partial<Task>), mk("a", {}, "other.md"), mk("b")];
		expect(s.resolve(rebuilt)).toEqual([rebuilt[0]]);
	});

	it("prunes tasks that no longer exist and clears everything", () => {
		const s = new Selection();
		s.toggle(a);
		s.toggle(b);
		s.prune([a, c]);
		expect(s.has(a)).toBe(true);
		expect(s.has(b)).toBe(false);
		s.active = true;
		s.clear();
		expect(s.size).toBe(0);
		expect(s.selecting).toBe(false);
	});
});

describe("bulk helpers", () => {
	it("withoutDescendants drops sub-tasks of selected tasks, at any depth", () => {
		const p = mk("p");
		const k = mk("k", { parent: p });
		const g = mk("g", { parent: k });
		const o = mk("o");
		expect(withoutDescendants([p, k, g, o])).toEqual([p, o]);
		expect(withoutDescendants([k, g, o])).toEqual([k, o]);
	});

	it("completionPlan completes a parent once and still skips a blocked task outside it", () => {
		const p = mk("p");
		const k = mk("k", { parent: p });
		const blockedChild = mk("b", { parent: p, isBlocked: true });
		const other = mk("o", { isBlocked: true });
		const plan = completionPlan([p, k, blockedChild, other]);
		expect(plan).toEqual({ mode: "complete", run: [p], blocked: [other] });
		const doneP = mk("p", { done: true });
		const doneK = mk("k", { parent: doneP, done: true });
		expect(completionPlan([doneP, doneK])).toEqual({ mode: "reopen", run: [doneP], blocked: [] });
	});

	it("complete skips blocked tasks, and reopens only when everything is done", () => {
		const open = mk("open");
		const blocked = mk("w", { isBlocked: true });
		const done = mk("d", { done: true });
		expect(toggleTargets([open, blocked, done])).toEqual({ mode: "complete", run: [open], blocked: [blocked] });
		expect(toggleTargets([done, mk("e", { done: true })]).mode).toBe("reopen");
		expect(toggleTargets([])).toEqual({ mode: "complete", run: [], blocked: [] });
	});

	it("labelState separates labels on all tasks from labels on some", () => {
		const t1 = mk("1", { labels: ["x", "y"] });
		const t2 = mk("2", { labels: ["x", "z"] });
		expect(labelState([t1, t2])).toEqual({ all: ["x"], some: ["y", "z"] });
	});

	it("labelsAfter adds and removes ignoring case, without duplicating", () => {
		expect(labelsAfter(["a", "B"], ["b", "c"], ["a"])).toEqual(["B", "c"]);
		expect(labelsAfter([], [], ["a"])).toEqual([]);
	});
});

describe("progressTargets", () => {
	it("starts the open tasks that are not started yet, ignoring finished ones", () => {
		const idle = mk("idle");
		const going = mk("going", { inProgress: true });
		const done = mk("done", { done: true });
		expect(progressTargets([idle, going, done])).toEqual({ mode: "start", run: [idle] });
	});

	it("stops only when every open task is already in progress", () => {
		const a = mk("a", { inProgress: true });
		const b = mk("b", { inProgress: true });
		expect(progressTargets([a, b, mk("d", { done: true })])).toEqual({ mode: "stop", run: [a, b] });
		expect(progressTargets([])).toEqual({ mode: "start", run: [] });
	});
});

describe("cancelTargets", () => {
	it("cancels the open tasks and leaves finished ones", () => {
		const open = mk("open");
		const going = mk("going", { inProgress: true });
		const done = mk("done", { done: true });
		const cancelled = mk("cancelled", { done: true, cancelled: true });
		expect(cancelTargets([open, going, done, cancelled])).toEqual({ mode: "cancel", run: [open, going] });
	});

	it("restores only when every task is already cancelled", () => {
		const a = mk("a", { done: true, cancelled: true });
		const b = mk("b", { done: true, cancelled: true });
		expect(cancelTargets([a, b])).toEqual({ mode: "restore", run: [a, b] });
		expect(cancelTargets([])).toEqual({ mode: "cancel", run: [] });
	});
});
