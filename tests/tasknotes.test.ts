import { describe, expect, it } from "vitest";
import { appendEmbeds, embedTargets, isOwnedAttachment, linkPointsAt, newNoteBody, noteBaseName, pathForLink, planTaskNote, uniqueAttachmentName, withNoteLink } from "../src/tasknotes";

describe("task notes", () => {
	it("names a note from the plain title and keeps tags on the line", () => {
		expect(noteBaseName("Llamar a Ana #trabajo")).toBe("Llamar a Ana");
		expect(noteBaseName("Do #work this")).toBe("Do this");
		expect(noteBaseName("Call: Ana/x")).toBe("Call Ana x");
		expect(noteBaseName("#solo")).toBe("");
		expect(noteBaseName("???")).toBe("");
		expect(noteBaseName("[[Ya]]")).toBe("");
		expect(withNoteLink("Llamar a Ana #trabajo", "Llamar a Ana")).toBe("[[Llamar a Ana]] #trabajo");
		expect(withNoteLink("Review [[Design meeting notes]]", "Other")).toBe("Review [[Design meeting notes]]");
	});

	it("plans a new note, an existing one, and a full path when the name is taken", () => {
		const created = planTaskNote({
			title: "Llamar a Ana #trabajo",
			notesFolder: "Obdoist/notes",
			destExists: false,
			basenameTakenElsewhere: false,
		});
		expect(created).toMatchObject({
			path: "Obdoist/notes/Llamar a Ana.md",
			link: "Llamar a Ana",
			title: "[[Llamar a Ana]] #trabajo",
			heading: "Llamar a Ana",
			create: true,
		});

		const exists = planTaskNote({
			title: "Llamar a Ana",
			notesFolder: "Obdoist/notes",
			destExists: true,
			basenameTakenElsewhere: false,
		});
		expect(exists).toMatchObject({ create: false, link: "Llamar a Ana", title: "[[Llamar a Ana]]" });

		const taken = planTaskNote({
			title: "Llamar a Ana",
			notesFolder: "Obdoist/notes",
			destExists: false,
			basenameTakenElsewhere: true,
		});
		expect(taken).toMatchObject({
			link: "Obdoist/notes/Llamar a Ana",
			title: "[[Obdoist/notes/Llamar a Ana]]",
		});
		expect(planTaskNote({ title: "???", notesFolder: "Obdoist/notes", destExists: false, basenameTakenElsewhere: false })).toBeUndefined();
	});

	it("keeps a wikilink pointed at the note it already names", () => {
		const linked = planTaskNote({
			title: "Review [[Design meeting notes]]",
			notesFolder: "Obdoist/notes",
			resolvedPath: "Meetings/Design meeting notes.md",
			destExists: false,
			basenameTakenElsewhere: true,
		});
		expect(linked).toMatchObject({
			path: "Meetings/Design meeting notes.md",
			title: "Review [[Design meeting notes]]",
			create: false,
		});

		expect(pathForLink("Other/Note", "Obdoist/notes")).toBe("Other/Note.md");
		const unresolved = planTaskNote({
			title: "[[Other/Note]]",
			notesFolder: "Obdoist/notes",
			destExists: false,
			basenameTakenElsewhere: false,
		});
		expect(unresolved).toMatchObject({ path: "Other/Note.md", title: "[[Other/Note]]", create: true });
	});

	it("writes a heading once and appends embeds after a blank line", () => {
		expect(newNoteBody("Llamar a Ana")).toBe("# Llamar a Ana\n");
		expect(newNoteBody("Llamar a Ana", ["Obdoist/notes/files/foto.png"])).toBe("# Llamar a Ana\n\n![[Obdoist/notes/files/foto.png]]\n");
		expect(appendEmbeds("# Llamar a Ana\n", ["Obdoist/notes/files/foto 1.png"])).toBe("# Llamar a Ana\n\n![[Obdoist/notes/files/foto 1.png]]\n");
		expect(appendEmbeds("", ["a.png"])).toBe("![[a.png]]\n");
		expect(appendEmbeds("# T\n", [])).toBe("# T\n");
	});

	it("numbers a file when its name is already taken", () => {
		const taken = new Set(["foto.png", "foto 1.png"]);
		expect(uniqueAttachmentName("foto.png", (n) => taken.has(n))).toBe("foto 2.png");
		expect(uniqueAttachmentName("notes/a.pdf", () => false)).toBe("a.pdf");
		expect(uniqueAttachmentName("???", () => false)).toBe("file");
	});

	it("treats a short or full link as the file, and a different folder as another file", () => {
		const path = "Obdoist/notes/files/foto.png";
		expect(linkPointsAt("Obdoist/notes/files/foto.png", path)).toBe(true);
		expect(linkPointsAt("foto.png", path)).toBe(true);
		expect(linkPointsAt("foto", path)).toBe(true);
		expect(linkPointsAt("Other/foto.png", path)).toBe(false);
		expect(embedTargets("![[Obdoist/notes/files/foto.png]]\n[[note]]")).toEqual(["Obdoist/notes/files/foto.png"]);
		expect(isOwnedAttachment(path, "Obdoist/notes")).toBe(true);
		expect(isOwnedAttachment("Elsewhere/foto.png", "Obdoist/notes")).toBe(false);
	});
});
