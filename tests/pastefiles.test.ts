import { describe, expect, it } from "vitest";
import { domPastedFiles, fileUrlToPath, isPreviewableImage, namePastedFiles, pastedFileName, planPaste, plistPaths, stagePastedFiles, uriListPaths, utf16Paths } from "../src/pastefiles";

function file(name: string, type = "application/octet-stream", bytes = [1]): File {
	return new File([new Uint8Array(bytes)], name, { type });
}

describe("pasted files", () => {
	it("keeps file urls and drops web urls and comments", () => {
		expect(fileUrlToPath("file:///Users/a/b%20c.pdf")).toBe("/Users/a/b c.pdf");
		expect(fileUrlToPath("file:///C:/docs/a.pdf")).toBe("C:/docs/a.pdf");
		expect(fileUrlToPath("/Users/a/foto.png")).toBe("/Users/a/foto.png");
		expect(fileUrlToPath("https://example.com/a.pdf")).toBeUndefined();
		expect(
			uriListPaths("# comment\nhttps://example.com/a.pdf\nfile:///Users/a/foto.png\nfile:///Users/a/doc.pdf\n"),
		).toEqual(["/Users/a/foto.png", "/Users/a/doc.pdf"]);
	});

	it("reads Finder and Windows file lists", () => {
		const xml = `<?xml version="1.0"?><plist><array><string>/Users/a/foto.png</string><string>/Users/a/A &amp; B.pdf</string></array></plist>`;
		expect(plistPaths(xml)).toEqual(["/Users/a/foto.png", "/Users/a/A & B.pdf"]);
		expect(plistPaths("bplist00")).toEqual([]);
		const win = new Uint8Array(Buffer.from("C:\\docs\\a.pdf\u0000C:\\docs\\b.png\u0000\u0000", "utf16le"));
		expect(utf16Paths(win)).toEqual(["C:\\docs\\a.pdf", "C:\\docs\\b.png"]);
	});

	it("names an empty screenshot from its type and prefers the file list over items", () => {
		expect(pastedFileName(file("", "image/png"))).toBe("file.png");
		expect(pastedFileName(file("", "application/pdf"))).toBe("file.pdf");
		expect(pastedFileName(file("foto.png", "image/png"))).toBe("foto.png");
		expect(isPreviewableImage(file("image.png", "image/png"))).toBe(true);
		expect(isPreviewableImage(file("foto.jpg", ""))).toBe(true);
		expect(isPreviewableImage(file("scan.pdf", "application/pdf"))).toBe(false);
		expect(isPreviewableImage(file("shot.heic", "image/heic"))).toBe(false);
		const shot = file("image.png", "image/png");
		const bag = {
			files: [shot],
			items: [{ kind: "file", getAsFile: () => file("other.png", "image/png") }],
		};
		expect(domPastedFiles(bag)).toEqual([shot]);
		expect(domPastedFiles({ files: [], items: [{ kind: "file", getAsFile: () => shot }, { kind: "string", getAsFile: () => null }] })).toEqual([shot]);
		expect(planPaste({ files: [], getData: () => "buy milk\nbuy bread" })).toBeNull();
	});

	it("renames collisions and turns on create-note unless the title already links one", () => {
		const named = namePastedFiles([file("foto.png"), file("foto.png"), file("", "image/png")], ["foto.png"]);
		expect(named.map((f) => f.name)).toEqual(["foto 1.png", "foto 2.png", "file.png"]);

		const added: File[] = [];
		const note = {
			files: [] as File[],
			makeNote: false,
			title: () => "Llamar a Ana",
			add(files: File[]) {
				this.files.push(...files);
				added.push(...files);
			},
		};
		stagePastedFiles(note, [file("scan.pdf", "application/pdf")]);
		expect(note.makeNote).toBe(true);
		expect(added.map((f) => f.name)).toEqual(["scan.pdf"]);

		const linked = { ...note, files: [], makeNote: false, title: () => "[[Ya existe]]", add: () => {} };
		stagePastedFiles(linked, [file("scan.pdf", "application/pdf")]);
		expect(linked.makeNote).toBe(false);
	});
});
