/** A task `/name` can nest under. `done` includes cancelled. */
export interface ParentCandidate {
	key: string;
	title: string;
	project?: string;
	done: boolean;
}

/** Title without wikilink brackets, so `/brand` matches `[[Brand brief]]`. */
export function plainTitle(title: string): string {
	return title
		.replace(/!?\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => {
			const name = (alias ?? target).trim();
			const base = name.split("/").pop() ?? name;
			return base.replace(/\.md$/i, "");
		})
		.replace(/\s+/g, " ")
		.trim();
}

/** What a name sort reads: the visible words, without link syntax, marks or leading emoji. */
function sortName(title: string): string {
	const text = plainTitle(title);
	return text.replace(/^[^\p{L}\p{N}]+/u, "") || text;
}

/** A to Z by name, so `🎯 Plan` and `[[Plan]]` both sort under P. */
export function compareTitles(a: string, b: string): number {
	return sortName(a).localeCompare(sortName(b));
}

function norm(title: string): string {
	return plainTitle(title).toLowerCase();
}

/** Exact project name, or a prefix once spaces are ignored (`web` → "Web launch"). */
export function matchProject(projects: string[], name: string): string | undefined {
	const q = name.toLowerCase();
	const compact = q.replace(/\s+/g, "");
	return projects.find((p) => p.toLowerCase() === q) ?? projects.find((p) => p.toLowerCase().replace(/\s+/g, "").startsWith(compact));
}

/** `@5pm` and `@17:00` are times, unless a project is called exactly that. */
function isTimeToken(name: string): boolean {
	return /^\d{1,2}(:\d{2})?\s*(am|pm)$/i.test(name) || /^\d{1,2}:\d{2}$/.test(name);
}

/** The last `@project` in a quick-add line, if it names a real project. */
export function mentionedProject(text: string, projects: string[]): string | undefined {
	let project: string | undefined;
	text.replace(/(^|\s)@(?:"([^"]+)"|'([^']+)'|([^\s@/]+))(?=\s|$)/g, (all, _pre: string, dq?: string, sq?: string, bare?: string) => {
		const name = (dq ?? sq ?? bare ?? "").trim();
		if (!name) return all;
		if (!dq && !sq && isTimeToken(name)) {
			const exact = projects.find((p) => p.toLowerCase() === name.toLowerCase());
			if (exact) project = exact;
			return all;
		}
		const hit = matchProject(projects, name);
		if (hit) project = hit;
		return all;
	});
	return project;
}

/**
 * Task named by a `/` token. Exact title, or a prefix with spaces ignored.
 * Open tasks beat done ones, and a shorter title beats a longer prefix match.
 * A word inside the title matches too (`/flight` → "Review the flight to Tokyo"),
 * after exact and prefix matches. When `project` is set (an `@project` in the
 * same line), only tasks in that project match.
 */
export function matchParent(tasks: ParentCandidate[], name: string, project?: string): ParentCandidate | undefined {
	const q = name.trim().toLowerCase();
	if (!q) return undefined;
	const compact = q.replace(/\s+/g, "");
	const pool = project ? tasks.filter((t) => t.project === project) : tasks;
	let best: ParentCandidate | undefined;
	let bestKey: [number, number, number, string] | undefined;
	for (const t of pool) {
		const title = norm(t.title);
		if (!title) continue;
		const c = title.replace(/\s+/g, "");
		const words = title.split(" ").some((w) => w.startsWith(q));
		const rank = title === q || c === compact ? 0 : title.startsWith(q) || c.startsWith(compact) ? 1 : words ? 2 : null;
		if (rank === null) continue;
		const key: [number, number, number, string] = [rank, t.done ? 1 : 0, title.length, t.key];
		if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] < bestKey[1] || (key[1] === bestKey[1] && (key[2] < bestKey[2] || (key[2] === bestKey[2] && key[3] < bestKey[3])))))) {
			best = t;
			bestKey = key;
		}
	}
	return best;
}
