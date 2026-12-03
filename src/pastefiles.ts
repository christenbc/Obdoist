import { Platform } from "obsidian";
import { titleNoteLink } from "./inline";
import { uniqueAttachmentName } from "./tasknotes";

/** The slice of a paste event this dialog cares about. Real `DataTransfer` satisfies it. */
export interface ClipboardBag {
	files?: ArrayLike<File> | null;
	items?: ArrayLike<{ kind: string; getAsFile(): File | null }> | null;
	getData?(type: string): string;
}

/** Files already on the clipboard as `File`s, or paths still to be read. */
export interface PastePlan {
	files?: File[];
	paths?: string[];
}

const MIME_EXT: Record<string, string> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/gif": "gif",
	"image/webp": "webp",
	"image/svg+xml": "svg",
	"image/heic": "heic",
	"image/bmp": "bmp",
	"image/tiff": "tiff",
	"application/pdf": "pdf",
};

/** A file URL or an absolute path. `https` and other schemes are ignored. */
export function fileUrlToPath(uri: string): string | undefined {
	const s = uri.trim();
	if (!s) return undefined;
	if (s.startsWith("/") || /^[A-Za-z]:[\\/]/.test(s)) return s;
	let url: URL;
	try {
		url = new URL(s);
	} catch {
		return undefined;
	}
	if (url.protocol !== "file:") return undefined;
	let path = url.pathname;
	try {
		path = decodeURIComponent(path);
	} catch {
		// a stray "%" is part of the name
	}
	if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1);
	return path || undefined;
}

/** `text/uri-list`: one URL per line, `#` comments skipped, only `file:` kept. */
export function uriListPaths(text: string): string[] {
	const out: string[] = [];
	for (const line of text.split(/\r?\n/)) {
		const s = line.trim();
		if (!s || s.startsWith("#")) continue;
		const path = fileUrlToPath(s);
		if (path) out.push(path);
	}
	return out;
}

function decodeXml(s: string): string {
	return s
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#10;/g, "\n")
		.replace(/&#13;/g, "\r")
		.replace(/&amp;/g, "&");
}

/** macOS Finder copy: an XML property list of absolute paths. Binary plists are left alone. */
export function plistPaths(xml: string): string[] {
	if (!xml || xml.startsWith("bplist")) return [];
	const out: string[] = [];
	for (const m of xml.matchAll(/<string>([^<]*)<\/string>/g)) {
		const path = decodeXml(m[1]).trim();
		if (path) out.push(path);
	}
	return out;
}

/** Windows `FileNameW`: UTF-16LE paths separated by NUL. */
export function utf16Paths(buf: Uint8Array): string[] {
	return new TextDecoder("utf-16le")
		.decode(buf)
		.split("\u0000")
		.map((s) => s.trim())
		.filter(Boolean);
}

function extFor(type: string): string {
	const known = MIME_EXT[type];
	if (known) return known;
	if (!type.startsWith("image/")) return "";
	const sub = type.slice("image/".length).split("+")[0];
	return sub === "jpeg" ? "jpg" : sub || "png";
}

const PREVIEW_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif"]);

/** An `<img>` can show this. HEIC and TIFF decode poorly, so they stay as a file icon. */
export function isPreviewableImage(file: { name: string; type: string }): boolean {
	const type = file.type.toLowerCase();
	if (type === "image/heic" || type === "image/heif" || type === "image/tiff") return false;
	if (type.startsWith("image/")) return true;
	const dot = file.name.lastIndexOf(".");
	const ext = dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : "";
	return PREVIEW_EXT.has(ext);
}

/** Screenshots often arrive with an empty name. The type supplies `file.png` and the like. */
export function pastedFileName(file: File): string {
	const name = file.name.trim();
	if (name) return name;
	const ext = extFor(file.type);
	return ext ? `file.${ext}` : "file";
}

/**
 * Files the page can already see. The file list wins over items: Chromium fills both
 * for the same image, and reading both would attach it twice.
 */
export function domPastedFiles(data: ClipboardBag | null | undefined): File[] {
	if (!data) return [];
	const listed: File[] = [];
	const files = data.files;
	if (files) {
		for (let i = 0; i < files.length; i++) {
			const file = files[i];
			if (file) listed.push(file);
		}
	}
	if (listed.length) return listed;
	const items = data.items;
	if (!items) return [];
	const out: File[] = [];
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		if (item?.kind !== "file") continue;
		const file = item.getAsFile();
		if (file) out.push(file);
	}
	return out;
}

/** Names that can sit next to `existing` without colliding (`foto.png`, then `foto 1.png`). */
export function namePastedFiles(files: File[], existing: string[]): File[] {
	const taken = new Set(existing);
	return files.map((file) => {
		const name = uniqueAttachmentName(pastedFileName(file), (n) => taken.has(n));
		taken.add(name);
		if (name === file.name) return file;
		return new File([file], name, { type: file.type, lastModified: file.lastModified });
	});
}

interface ElectronClipboard {
	availableFormats(): string[];
	read(format: string): string;
	readBuffer(format: string): Uint8Array;
}

/**
 * Paths copied in the file manager. The DOM paste often has no `File` for those,
 * only a native pasteboard entry. Text copies do not carry these formats.
 */
export function desktopClipboardPaths(): string[] {
	if (!Platform.isDesktopApp) return [];
	try {
		const { clipboard } = require("electron") as { clipboard: ElectronClipboard };
		const formats = clipboard.availableFormats();
		const has = (name: string) => formats.some((f) => f === name || f.endsWith(`/${name}`));
		if (has("NSFilenamesPboardType")) {
			const paths = plistPaths(clipboard.read("NSFilenamesPboardType"));
			if (paths.length) return paths;
		}
		if (has("public.file-url")) {
			const paths = uriListPaths(clipboard.read("public.file-url"));
			if (paths.length) return paths;
		}
		if (has("FileNameW")) {
			const paths = utf16Paths(clipboard.readBuffer("FileNameW"));
			if (paths.length) return paths;
		}
		if (has("text/uri-list")) {
			const paths = uriListPaths(clipboard.read("text/uri-list"));
			if (paths.length) return paths;
		}
	} catch (e) {
		console.error("[obdoist]", e);
	}
	return [];
}

/** `null` means this paste is text (or empty) and the field should take it. */
export function planPaste(data: ClipboardBag | null | undefined): PastePlan | null {
	const files = domPastedFiles(data);
	if (files.length) return { files };
	const listed = data ? uriListPaths(data.getData?.("text/uri-list") ?? "") : [];
	if (listed.length) return { paths: listed };
	const native = desktopClipboardPaths();
	if (native.length) return { paths: native };
	return null;
}

async function readPaths(paths: string[]): Promise<File[]> {
	type FsLike = { promises: { readFile(path: string): Promise<Uint8Array> } };
	type PathLike = { basename(path: string): string };
	let fs: FsLike;
	let pathMod: PathLike;
	try {
		fs = require("fs") as FsLike;
		pathMod = require("path") as PathLike;
	} catch (e) {
		console.error("[obdoist]", e);
		return [];
	}
	const out: File[] = [];
	for (const p of paths) {
		try {
			const data = await fs.promises.readFile(p);
			const bytes = new Uint8Array(data.byteLength);
			bytes.set(data);
			out.push(new File([bytes], pathMod.basename(p)));
		} catch (e) {
			console.error("[obdoist]", e);
		}
	}
	return out;
}

/** Resolve a plan to `File`s. Path plans are read from disk; DOM files are returned as they are. */
export async function filesFromPlan(plan: PastePlan): Promise<File[]> {
	if (plan.files?.length) return plan.files;
	if (!plan.paths?.length) return [];
	return readPaths(plan.paths);
}

/** Queue files on the note. A title that is not already a note link is marked to create one. */
export function stagePastedFiles(
	note: { files: { name: string }[]; makeNote: boolean; title(): string; add(files: File[]): void },
	incoming: File[],
): void {
	const named = namePastedFiles(incoming, note.files.map((f) => f.name));
	if (!named.length) return;
	if (!titleNoteLink(note.title())) note.makeNote = true;
	note.add(named);
}
