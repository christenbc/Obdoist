import { sortByOrder } from "./order";

/**
 * Project hierarchy. A project's parent is read from its note (`parent:` in the
 * frontmatter); everything here is pure so it can be tested without Obsidian.
 * Projects are keyed by name, like everywhere else in the plugin.
 */

/** Parent of a project, by name (undefined = top level). */
export type ParentOf = (name: string) => string | undefined;

export interface ProjectNode {
	name: string;
	/** 0 = top level */
	depth: number;
	children: ProjectNode[];
}

/** Direct children of every project, in the saved order (then alphabetical). Unknown parents and self-parents are ignored (the project is then top level). */
export function childrenMap(names: string[], parentOf: ParentOf, order: string[] = []): Map<string, string[]> {
	const known = new Set(names);
	const kids = new Map<string, string[]>();
	for (const n of sortByOrder(names, order, (x) => x)) {
		const p = parentOf(n);
		if (!p || p === n || !known.has(p)) continue;
		const list = kids.get(p);
		if (list) list.push(n);
		else kids.set(p, [n]);
	}
	return kids;
}

/**
 * The project forest, in the saved order (then alphabetical) at every level. A project whose parent
 * does not exist is a root; projects caught in a cycle (A under B under A)
 * become roots too, so every project appears exactly once.
 */
export function buildProjectTree(names: string[], parentOf: ParentOf, order: string[] = []): ProjectNode[] {
	const kids = childrenMap(names, parentOf, order);
	const known = new Set(names);
	const visited = new Set<string>();
	const walk = (name: string, depth: number): ProjectNode => {
		visited.add(name);
		const children: ProjectNode[] = [];
		for (const c of kids.get(name) ?? []) if (!visited.has(c)) children.push(walk(c, depth + 1));
		return { name, depth, children };
	};
	const sorted = sortByOrder(names, order, (x) => x);
	const roots: ProjectNode[] = [];
	for (const n of sorted) {
		const p = parentOf(n);
		if (!p || p === n || !known.has(p)) roots.push(walk(n, 0));
	}
	for (const n of sorted) if (!visited.has(n)) roots.push(walk(n, 0)); // cycles
	return roots;
}

/** Depth-first list: each parent, then its children. Depth is the same as on the node. */
export function flattenProjectTree(nodes: ProjectNode[]): { name: string; depth: number }[] {
	const out: { name: string; depth: number }[] = [];
	const walk = (list: ProjectNode[]) => {
		for (const n of list) {
			out.push({ name: n.name, depth: n.depth });
			walk(n.children);
		}
	};
	walk(nodes);
	return out;
}

/** Every project below `name` (children, grandchildren...), without `name` itself. */
export function descendantsOf(name: string, names: string[], parentOf: ParentOf): string[] {
	const kids = childrenMap(names, parentOf);
	const out: string[] = [];
	const seen = new Set<string>([name]);
	const stack = [...(kids.get(name) ?? [])];
	while (stack.length) {
		const n = stack.pop()!;
		if (seen.has(n)) continue;
		seen.add(n);
		out.push(n);
		stack.push(...(kids.get(n) ?? []));
	}
	return out;
}

/** Ancestors of `name`, nearest first. Stops at a missing parent or when a cycle comes back around. */
export function ancestorsOf(name: string, names: string[], parentOf: ParentOf): string[] {
	const known = new Set(names);
	const out: string[] = [];
	const seen = new Set<string>([name]);
	for (let p = parentOf(name); p && known.has(p) && !seen.has(p); p = parentOf(p)) {
		out.push(p);
		seen.add(p);
	}
	return out;
}

/** True when making `parent` the parent of `child` would loop (a project cannot sit under itself or its own descendants). */
export function wouldCycle(child: string, parent: string, names: string[], parentOf: ParentOf): boolean {
	return child === parent || descendantsOf(child, names, parentOf).includes(parent);
}
