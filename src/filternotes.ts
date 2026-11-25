/**
 * Custom filters as notes: one note per filter in the filters folder (default `Obdoist/filters`).
 * The frontmatter carries `type: filter`, a stable `id`, the `query` and an optional `color`;
 * the note name is the filter's name unless `name` says otherwise. What is personal (which
 * filters sit in the sidebar, their order, their layout) stays in the plugin's `data.json`.
 * Pure helpers (no Obsidian), unit-tested.
 */
import type { CustomFilter } from "./model";
import { sanitizeMemberName } from "./members";
import { translateLegacyQuery } from "./query";

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** A note in the filters folder (not a nested folder's note: those are not filters). */
export function isFilterPath(path: string, folder: string): boolean {
	const dir = folder.trim().replace(/\/+$/, "");
	return !!dir && path.startsWith(dir + "/") && path.endsWith(".md");
}

/**
 * A filter from a note's frontmatter. A note with no `type: filter`, no `id` or no `query`
 * (one Sync has not finished delivering, or any other note dropped in the folder) is not a filter.
 */
export function filterFromFile(path: string, basename: string, frontmatter?: Record<string, unknown>): CustomFilter | null {
	const type = str(frontmatter?.type);
	if (!type || type.toLowerCase() !== "filter") return null;
	const id = str(frontmatter?.id);
	const query = str(frontmatter?.query);
	if (!id || !query) return null;
	return { id, name: str(frontmatter?.name) ?? basename, query: query.replace(/\s+/g, " "), color: str(frontmatter?.color), path };
}

/** The `id` in a note's frontmatter, read from its text (the metadata cache may not have it yet). */
export function idInNote(text: string): string | undefined {
	const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
	if (!fm) return undefined;
	const m = /^id:[ \t]*["']?([^"'\r\n]+?)["']?[ \t]*$/m.exec(fm[1]);
	return m ? m[1].trim() : undefined;
}

/** A filter's name becomes a file name: drop what Obsidian forbids in it. */
export const filterFileName = (name: string): string => sanitizeMemberName(name);

/** First free `folder/name.md`, then `folder/name 2.md`, and so on. */
export function freeFilterPath(folder: string, name: string, exists: (path: string) => boolean): string {
	const dir = folder.trim().replace(/\/+$/, "");
	const base = filterFileName(name) || "Filter";
	for (let n = 1; ; n++) {
		const path = `${dir ? dir + "/" : ""}${base}${n === 1 ? "" : ` ${n}`}.md`;
		if (!exists(path)) return path;
	}
}

/**
 * Text of a new filter note. The query is always quoted, so characters like `#`, `&` and `:` never break the YAML.
 * `name` is written only when the note name cannot carry it (it has characters a file name cannot).
 */
export function renderFilterNote(f: Pick<CustomFilter, "id" | "name" | "query" | "color">, body = ""): string {
	const lines = ["---", "type: filter", `id: ${JSON.stringify(f.id)}`];
	if (filterFileName(f.name) !== f.name) lines.push(`name: ${JSON.stringify(f.name)}`);
	lines.push(`query: ${JSON.stringify(f.query.replace(/\s+/g, " ").trim())}`);
	if (f.color) lines.push(`color: ${JSON.stringify(f.color)}`);
	lines.push("---");
	return lines.join("\n") + "\n" + (body ? body.replace(/^\n+/, "") : "") + (body && !body.endsWith("\n") ? "\n" : "");
}

export interface FilterNote {
	filter: CustomFilter;
	/** modification time of the note, ms */
	mtime: number;
}

/**
 * Two notes with the same `id` (Sync keeps both when two devices create or edit the same file:
 * `name 1.md`) are one filter. The most recently edited note wins; the others are returned as
 * `conflicts` so the plugin can say so. Sorted by name.
 */
export function resolveFilters(notes: FilterNote[]): { filters: CustomFilter[]; conflicts: string[] } {
	const byId = new Map<string, FilterNote>();
	const conflicts: string[] = [];
	for (const n of notes) {
		const cur = byId.get(n.filter.id);
		if (!cur) {
			byId.set(n.filter.id, n);
			continue;
		}
		const wins = n.mtime > cur.mtime || (n.mtime === cur.mtime && (n.filter.path ?? "") < (cur.filter.path ?? ""));
		const loser = wins ? cur : n;
		if (loser.filter.path) conflicts.push(loser.filter.path);
		if (wins) byId.set(n.filter.id, n);
	}
	const filters = [...byId.values()].map((n) => n.filter).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
	return { filters, conflicts: conflicts.sort() };
}

/** Is the filter in this user's sidebar? */
export const inSidebar = (s: { sidebarFilters: string[] }, id: string): boolean => s.sidebarFilters.includes(id);

/** `ids` with `id` added or removed, order kept. Returns the same array when nothing changes. */
export function withSidebar(ids: string[], id: string, on: boolean): string[] {
	const has = ids.includes(id);
	if (on === has) return ids;
	return on ? [...ids, id] : ids.filter((x) => x !== id);
}

// --------------------------------------------------------------- migration

/** A filter as `data.json` used to hold it. */
export interface LegacyFilter {
	id: string;
	name: string;
	query: string;
	color?: string;
	sidebar: boolean;
}

/** The valid entries of the old `filters` array. Queries still in Spanish are upgraded. */
export function legacyFilters(saved: unknown): LegacyFilter[] {
	if (!Array.isArray(saved)) return [];
	const out: LegacyFilter[] = [];
	const seen = new Set<string>();
	for (const f of saved as unknown[]) {
		if (!f || typeof f !== "object") continue;
		const o = f as Record<string, unknown>;
		if (typeof o.id !== "string" || !o.id.trim() || typeof o.name !== "string" || typeof o.query !== "string") continue;
		if (seen.has(o.id)) continue;
		seen.add(o.id);
		out.push({
			id: o.id,
			name: o.name.trim() || o.id,
			query: translateLegacyQuery(o.query),
			color: str(o.color),
			sidebar: o.sidebar === true,
		});
	}
	return out;
}

export interface MigrationPlan {
	/** filters with no note yet */
	create: LegacyFilter[];
	/** the sidebar list after the migration: what it had, plus the legacy filters that were in the sidebar */
	sidebar: string[];
}

/** What to write: a note for every legacy filter whose `id` has none, and the sidebar choices of this device. */
export function planMigration(legacy: LegacyFilter[], existingIds: Set<string>, sidebar: string[]): MigrationPlan {
	let next = sidebar;
	for (const f of legacy) if (f.sidebar) next = withSidebar(next, f.id, true);
	return { create: legacy.filter((f) => !existingIds.has(f.id)), sidebar: next };
}
