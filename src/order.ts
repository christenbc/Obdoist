/**
 * Manual order of sidebar entries (projects, saved filters).
 *
 * The order is one saved list of keys. Entries named in it come first, in that
 * order; the rest follow alphabetically, so nothing changes until the user
 * moves something, and new entries land in a predictable place. Only the
 * relative order inside one group of siblings matters, so a single list can
 * serve every level of the project tree.
 */

/** Sort `items` by the saved order, then alphabetically by `label` (default: the key). */
export function sortByOrder<T>(items: T[], order: string[], key: (item: T) => string, label: (item: T) => string = key): T[] {
	const at = new Map(order.map((k, i) => [k, i]));
	return [...items].sort((a, b) => {
		const ia = at.get(key(a));
		const ib = at.get(key(b));
		if (ia !== undefined && ib !== undefined) return ia - ib;
		if (ia !== undefined) return -1;
		if (ib !== undefined) return 1;
		return label(a).localeCompare(label(b));
	});
}

/**
 * New saved order after putting `moved` before/after `target`. `siblings` are the keys of that
 * group as currently shown (already in display order). Returns `order` itself when nothing changes.
 */
export function moveInOrder(siblings: string[], order: string[], moved: string, target: string, where: "before" | "after"): string[] {
	if (moved === target || !siblings.includes(moved) || !siblings.includes(target)) return order;
	const seq = siblings.filter((k) => k !== moved);
	seq.splice(seq.indexOf(target) + (where === "after" ? 1 : 0), 0, moved);
	if (seq.join("\n") === siblings.join("\n")) return order;
	return [...seq, ...order.filter((k) => !seq.includes(k))];
}

/** The sibling that `key` swaps places with when moved up (-1) or down (1), if any. */
export function neighbour(siblings: string[], key: string, dir: -1 | 1): string | undefined {
	const i = siblings.indexOf(key);
	return i < 0 ? undefined : siblings[i + dir];
}
