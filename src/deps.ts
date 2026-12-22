import { hash53 } from "./hash";
import type { Task } from "./model";

/** Rebuild id → task, blockers and blocks for the whole task set (cheap, O(n)). */
export function linkDependencies(tasks: Iterable<Task>): { byId: Map<string, Task>; duplicates: string[] } {
	const byId = new Map<string, Task>();
	const duplicates: string[] = [];
	const all = [...tasks];
	for (const t of all) {
		t.blockers = [];
		t.blocks = [];
		t.missingDeps = [];
		t.isBlocked = false;
		if (t.id) {
			if (byId.has(t.id)) duplicates.push(t.id);
			else byId.set(t.id, t);
		}
	}
	for (const t of all) {
		for (const id of t.blockedBy) {
			const b = byId.get(id);
			if (!b) {
				t.missingDeps.push(id);
				continue;
			}
			t.blockers.push(b);
			b.blocks.push(t);
		}
	}
	for (const t of all) t.isBlocked = t.blockers.some((b) => !b.done);
	return { byId, duplicates };
}

/** Would "a is blocked by b" create a cycle (or a self-dependency)? */
export function wouldCycle(a: Task, b: Task): boolean {
	if (a === b) return true;
	const seen = new Set<Task>();
	const stack: Task[] = [b];
	while (stack.length) {
		const cur = stack.pop()!;
		if (cur === a) return true;
		if (seen.has(cur)) continue;
		seen.add(cur);
		for (const n of cur.blockers) stack.push(n);
	}
	return false;
}

/**
 * An id that every device works out alike. Two of them can see the same new task within seconds, before Sync has passed on what
 * the other wrote, and two random ids for one line would be a conflict.
 */
export function stableId(seed: string, taken: { has(id: string): boolean }): string {
	for (let n = 0; ; n++) {
		const id = hash53(`${seed}\u0000${n}`).padStart(8, "0").slice(-8);
		if (!taken.has(id)) return id;
	}
}

export function genId(taken: { has(id: string): boolean }): string {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
	for (let n = 0; n < 50; n++) {
		let id = "";
		for (let i = 0; i < 8; i++) id += chars[Math.floor(Math.random() * chars.length)];
		if (!taken.has(id)) return id;
	}
	return Date.now().toString(36);
}
