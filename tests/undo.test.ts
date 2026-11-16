import { describe, expect, it } from "vitest";
import { UndoStack, addChange, type FileChange, type UndoFS } from "../src/undo";

function fakeFs(files: Record<string, string>): UndoFS & { files: Map<string, string> } {
	const m = new Map(Object.entries(files));
	return {
		files: m,
		exists: (p) => m.has(p),
		read: async (p) => m.get(p)!,
		write: async (p, c) => void m.set(p, c),
		create: async (p, c) => void m.set(p, c),
		remove: async (p) => void m.delete(p),
		rename: async (a, b) => {
			m.set(b, m.get(a)!);
			m.delete(a);
		},
		createBinary: async (p, data) => void m.set(p, `bin:${data.byteLength}`),
	};
}

describe("addChange", () => {
	it("folds repeated edits of one note into a single before/after", () => {
		const c: FileChange[] = [];
		addChange(c, { kind: "edit", path: "a", before: "1", after: "2" });
		addChange(c, { kind: "edit", path: "a", before: "2", after: "3" });
		addChange(c, { kind: "edit", path: "b", before: "x", after: "y" });
		expect(c).toEqual([
			{ kind: "edit", path: "a", before: "1", after: "3" },
			{ kind: "edit", path: "b", before: "x", after: "y" },
		]);
	});

	it("ignores writes that change nothing, and drops edits that cancel out", () => {
		const c: FileChange[] = [];
		addChange(c, { kind: "edit", path: "a", before: "1", after: "1" });
		expect(c).toEqual([]);
		addChange(c, { kind: "edit", path: "a", before: "1", after: "2" });
		addChange(c, { kind: "edit", path: "a", before: "2", after: "1" });
		expect(c).toEqual([]);
	});

	it("edits after a create stay part of the create; edits after a rename stay separate", () => {
		const c: FileChange[] = [];
		addChange(c, { kind: "create", path: "n", content: "" });
		addChange(c, { kind: "edit", path: "n", before: "", after: "hello" });
		expect(c).toEqual([{ kind: "create", path: "n", content: "hello" }]);
		const r: FileChange[] = [];
		addChange(r, { kind: "rename", from: "a", to: "b" });
		addChange(r, { kind: "edit", path: "b", before: "1", after: "2" });
		expect(r).toHaveLength(2);
	});
});

describe("UndoStack", () => {
	it("restores edits, created and trashed notes and renames, last change first", async () => {
		const fs = fakeFs({ "b2": "new", "gone-not": "x", "made": "content" });
		const s = new UndoStack();
		s.push({
			label: "x",
			changes: [
				{ kind: "rename", from: "b", to: "b2" },
				{ kind: "edit", path: "b2", before: "old", after: "new" },
				{ kind: "create", path: "made", content: "content" },
				{ kind: "remove", path: "trashed", content: "was here" },
			],
		});
		expect(await s.undo(fs)).toBe("ok");
		expect([...fs.files.entries()].sort()).toEqual([["b", "old"], ["gone-not", "x"], ["trashed", "was here"]]);
	});

	it("does nothing when any note is not as the action left it, and drops the entry", async () => {
		const fs = fakeFs({ a: "edited by someone", b: "2" });
		const s = new UndoStack();
		s.push({
			label: "x",
			changes: [
				{ kind: "edit", path: "b", before: "1", after: "2" },
				{ kind: "edit", path: "a", before: "1", after: "2" },
			],
		});
		expect(await s.undo(fs)).toBe("conflict");
		expect(fs.files.get("b")).toBe("2"); // the first note was not rolled back alone
		expect(s.size).toBe(0);
	});

	it("is empty when there is nothing to undo, and keeps only the newest entries", async () => {
		const s = new UndoStack(2);
		expect(await s.undo(fakeFs({}))).toBe("empty");
		for (const l of ["1", "2", "3"]) s.push({ label: l, changes: [{ kind: "create", path: l, content: "" }] });
		expect(s.size).toBe(2);
		expect(s.peek()?.label).toBe("3");
		s.push({ label: "empty", changes: [] });
		expect(s.size).toBe(2);
	});

	it("deletes a created binary and leaves it in place when the note no longer matches", async () => {
		const fs = fakeFs({ "note.md": "# T\n\n![[files/a.png]]\n", "files/a.png": "binary" });
		const s = new UndoStack();
		s.push({
			label: "attach",
			changes: [
				{ kind: "create", path: "note.md", content: "# T\n\n![[files/a.png]]\n" },
				{ kind: "createBinary", path: "files/a.png" },
			],
		});
		expect(await s.undo(fs)).toBe("ok");
		expect([...fs.files.keys()]).toEqual([]);

		const kept = fakeFs({ "note.md": "edited since", "files/a.png": "binary" });
		const blocked = new UndoStack();
		blocked.push({
			label: "attach",
			changes: [
				{ kind: "edit", path: "note.md", before: "# T\n", after: "# T\n\n![[files/a.png]]\n" },
				{ kind: "createBinary", path: "files/a.png" },
			],
		});
		expect(await blocked.undo(kept)).toBe("conflict");
		expect(kept.files.get("note.md")).toBe("edited since");
		expect(kept.files.has("files/a.png")).toBe(true);
	});
});
