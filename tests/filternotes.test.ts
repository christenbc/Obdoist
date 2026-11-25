import { describe, expect, it } from "vitest";
import {
	filterFileName,
	filterFromFile,
	idInNote,
	freeFilterPath,
	inSidebar,
	isFilterPath,
	legacyFilters,
	planMigration,
	renderFilterNote,
	resolveFilters,
	withSidebar,
} from "../src/filternotes";

const P = "Obdoist/filters";

describe("filter notes", () => {
	it("reads a filter from frontmatter, with the note name as default name", () => {
		expect(filterFromFile(`${P}/Urgent.md`, "Urgent", { type: "filter", id: "k1", query: "p1 & today", color: "p1" })).toEqual({
			id: "k1",
			name: "Urgent",
			query: "p1 & today",
			color: "p1",
			path: `${P}/Urgent.md`,
		});
		expect(filterFromFile(`${P}/x.md`, "x", { type: "Filter", id: " k2 ", name: "A/B", query: "p1" })).toMatchObject({ id: "k2", name: "A/B" });
		expect(filterFromFile(`${P}/x.md`, "x", { type: "filter", id: "k3", query: "p1\n& today" })?.query).toBe("p1 & today");
	});
	it("ignores notes that are not filters or are not complete yet", () => {
		expect(filterFromFile(`${P}/a.md`, "a")).toBeNull();
		expect(filterFromFile(`${P}/a.md`, "a", {})).toBeNull();
		expect(filterFromFile(`${P}/a.md`, "a", { type: "goal", id: "x", query: "p1" })).toBeNull();
		expect(filterFromFile(`${P}/a.md`, "a", { type: "filter", query: "p1" })).toBeNull();
		expect(filterFromFile(`${P}/a.md`, "a", { type: "filter", id: "x" })).toBeNull();
		expect(filterFromFile(`${P}/a.md`, "a", { type: "filter", id: "x", query: "  " })).toBeNull();
		expect(filterFromFile(`${P}/a.md`, "a", { type: "filter", id: 4, query: "p1" })).toBeNull();
	});
	it("knows which paths are in the folder", () => {
		expect(isFilterPath(`${P}/a.md`, P)).toBe(true);
		expect(isFilterPath(`${P}/a.md`, `${P}/`)).toBe(true);
		expect(isFilterPath(`${P}/a.png`, P)).toBe(false);
		expect(isFilterPath(`Obdoist/filtersx/a.md`, P)).toBe(false);
		expect(isFilterPath(`${P}/a.md`, "")).toBe(false);
	});
	it("builds file names and picks a free path", () => {
		expect(filterFileName('A/B: "c"?')).toBe("A B c");
		const taken = new Set([`${P}/Urgent.md`, `${P}/Urgent 2.md`]);
		expect(freeFilterPath(P, "Urgent", (p) => taken.has(p))).toBe(`${P}/Urgent 3.md`);
		expect(freeFilterPath(P, "Fresh", (p) => taken.has(p))).toBe(`${P}/Fresh.md`);
		expect(freeFilterPath(P, "///", () => false)).toBe(`${P}/Filter.md`);
	});
	it("renders a note with the query always quoted", () => {
		const text = renderFilterNote({ id: "k1", name: "Urgent", query: '#work & after: "friday"', color: "p1" });
		expect(text).toBe(['---', 'type: filter', 'id: "k1"', 'query: "#work & after: \\"friday\\""', 'color: "p1"', '---', ''].join("\n"));
		expect(renderFilterNote({ id: "k1", name: "A/B", query: "p1" })).toContain('name: "A/B"');
		expect(renderFilterNote({ id: "k1", name: "Plain", query: "p1" })).not.toContain("name:");
		expect(renderFilterNote({ id: "k1", name: "Plain", query: "p1" }, "Why\n")).toMatch(/---\nWhy\n$/);
	});
});

describe("reading an id from text", () => {
	it("finds the id in the frontmatter, quoted or not", () => {
		expect(idInNote('---\ntype: filter\nid: "k1"\nquery: "p1"\n---\n')).toBe("k1");
		expect(idInNote("---\nid: k2\n---\nid: nope")).toBe("k2");
		expect(idInNote("---\r\nid: 'k3'\r\n---\r\n")).toBe("k3");
		expect(idInNote(renderFilterNote({ id: "k4", name: "A", query: "p1" }))).toBe("k4");
	});
	it("finds nothing without frontmatter or an id", () => {
		expect(idInNote("id: k1")).toBeUndefined();
		expect(idInNote("---\ntype: filter\n---\n")).toBeUndefined();
		expect(idInNote("")).toBeUndefined();
	});
});

describe("duplicate ids", () => {
	const note = (path: string, mtime: number, id = "k1") => ({ filter: { id, name: path, query: "p1", path }, mtime });
	it("keeps the most recently edited note and reports the others", () => {
		const r = resolveFilters([note("a.md", 1), note("a 1.md", 5), note("b.md", 3, "k2")]);
		expect(r.filters.map((f) => f.path)).toEqual(["a 1.md", "b.md"]);
		expect(r.conflicts).toEqual(["a.md"]);
	});
	it("breaks a tie by path and sorts by name", () => {
		const r = resolveFilters([note("b.md", 1), note("a.md", 1), note("0.md", 1, "k9")]);
		expect(r.filters.map((f) => f.path)).toEqual(["0.md", "a.md"]);
		expect(r.conflicts).toEqual(["b.md"]);
	});
	it("has no conflicts when ids differ", () => {
		expect(resolveFilters([note("a.md", 1), note("b.md", 1, "k2")]).conflicts).toEqual([]);
	});
});

describe("sidebar choice", () => {
	it("adds and removes an id, keeping order and the same array when nothing changes", () => {
		const ids = ["a", "b"];
		expect(withSidebar(ids, "c", true)).toEqual(["a", "b", "c"]);
		expect(withSidebar(ids, "a", false)).toEqual(["b"]);
		expect(withSidebar(ids, "a", true)).toBe(ids);
		expect(withSidebar(ids, "z", false)).toBe(ids);
		expect(inSidebar({ sidebarFilters: ids }, "b")).toBe(true);
		expect(inSidebar({ sidebarFilters: ids }, "x")).toBe(false);
	});
});

describe("migration from data.json", () => {
	const saved = [
		{ id: "a", name: "Urgent", query: "p1 & (hoy | vencidas)", color: "p1", sidebar: true },
		{ id: "b", name: "Later", query: "7 days", sidebar: false },
		{ id: "a", name: "Dup", query: "p1", sidebar: true },
		{ id: "c", name: 4, query: "p1" },
		{ name: "No id", query: "p1" },
		null,
	];
	it("keeps valid entries once, with the query in English", () => {
		const list = legacyFilters(saved);
		expect(list.map((f) => f.id)).toEqual(["a", "b"]);
		expect(list[0]).toMatchObject({ name: "Urgent", color: "p1", sidebar: true });
		expect(list[0].query).toBe("p1 & (today | overdue)");
		expect(list[1]).toMatchObject({ color: undefined, sidebar: false });
		expect(legacyFilters(undefined)).toEqual([]);
		expect(legacyFilters({})).toEqual([]);
	});
	it("creates only the missing notes and copies the sidebar choice either way", () => {
		const plan = planMigration(legacyFilters(saved), new Set(["a"]), ["x"]);
		expect(plan.create.map((f) => f.id)).toEqual(["b"]);
		expect(plan.sidebar).toEqual(["x", "a"]);
	});
	it("is idempotent", () => {
		const first = planMigration(legacyFilters(saved), new Set(), []);
		const second = planMigration(legacyFilters(saved), new Set(["a", "b"]), first.sidebar);
		expect(second.create).toEqual([]);
		expect(second.sidebar).toEqual(first.sidebar);
	});
});
