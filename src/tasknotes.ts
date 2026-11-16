import { extractLabels } from "./codec";
import { titleNoteLink } from "./inline";

/** A file queued in the dialog, read before save. */
export interface PendingFile {
	name: string;
	data: ArrayBuffer;
}

/** Where the task's note will be written, and the title the line should keep. */
export interface NoteTarget {
	/** vault path of the markdown note */
	path: string;
	/** wikilink target, without brackets */
	link: string;
	/** task title after save */
	title: string;
	/** heading written when the note is created */
	heading: string;
	/** the markdown file is not in the vault yet */
	create: boolean;
}

const ILLEGAL = /[\\/:*?"<>|#^[\]]/g;

/** File-name stem: illegal characters become spaces. Empty when nothing safe remains. */
export function sanitizeNoteName(raw: string): string {
	const s = raw
		.replace(ILLEGAL, " ")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^\.+|\.+$/g, "");
	return s === "." || s === ".." ? "" : s;
}

/** Drop `#tags`, including ones glued to the title, but keep tags typed inside a wikilink. */
function withoutTags(text: string): string {
	return text
		.replace(/(^|\s)#[^\s#.,;:!?'"()[\]{}]+/gu, (all, pre: string, off: number, str: string) => {
			const before = str.slice(0, off);
			const open = before.lastIndexOf("[[");
			if (open !== -1 && before.indexOf("]]", open) === -1) return all;
			return pre;
		})
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * Note name for a title that is not already a wikilink.
 * Tags and illegal filename characters are removed. `""` means "do not create a note".
 */
export function noteBaseName(title: string): string {
	if (titleNoteLink(title)) return "";
	return sanitizeNoteName(withoutTags(title));
}

/** `Llamar a Ana #trabajo` + `Llamar a Ana` → `[[Llamar a Ana]] #trabajo`. A title that already links is unchanged. */
export function withNoteLink(title: string, link: string): string {
	if (titleNoteLink(title)) return title;
	const labels = extractLabels(title);
	return [`[[${link}]]`, ...labels.map((l) => `#${l}`)].filter(Boolean).join(" ");
}

function folderOf(folder: string): string {
	return folder.replace(/\\/g, "/").replace(/\/+$/, "");
}

/** Vault path for an unresolved `[[link]]`: a path link is kept, a bare name goes in the notes folder. */
export function pathForLink(link: string, notesFolder: string): string | undefined {
	const raw = link.trim();
	if (!raw) return undefined;
	if (raw.includes("/") || raw.includes("\\")) {
		const p = raw.replace(/\\/g, "/");
		return /\.md$/i.test(p) ? p : `${p}.md`;
	}
	const base = sanitizeNoteName(raw);
	const dir = folderOf(notesFolder);
	if (!base || !dir) return undefined;
	return `${dir}/${base}.md`;
}

function headingOf(link: string): string {
	const base = link.split(/[/\\]/).pop() ?? link;
	return base.replace(/\.md$/i, "") || base;
}

/**
 * Decide the note path, the link and the title to write.
 * `resolvedPath` is the file a wikilink already points at.
 * `destExists` is whether the file we would create is already there.
 * `basenameTakenElsewhere` forces a full-path link so `[[Name]]` is not ambiguous.
 */
export function planTaskNote(opts: {
	title: string;
	notesFolder: string;
	resolvedPath?: string;
	destExists: boolean;
	basenameTakenElsewhere: boolean;
}): NoteTarget | undefined {
	const folder = folderOf(opts.notesFolder);
	const linked = titleNoteLink(opts.title);
	if (linked) {
		const dest = pathForLink(linked, folder);
		const path = opts.resolvedPath ?? dest;
		if (!path) return undefined;
		return {
			path,
			link: linked,
			title: opts.title,
			heading: headingOf(linked),
			create: !opts.resolvedPath && !opts.destExists,
		};
	}
	const base = noteBaseName(opts.title);
	if (!base || !folder) return undefined;
	const path = `${folder}/${base}.md`;
	const link = opts.basenameTakenElsewhere ? `${folder}/${base}` : base;
	return {
		path,
		link,
		title: withNoteLink(opts.title, link),
		heading: base,
		create: !opts.destExists,
	};
}

/** `![[path]]` targets in a note. */
export function embedTargets(content: string): string[] {
	return wikiTargets(content, true);
}

/** Every `[[link]]` and `![[link]]` target. */
export function wikiTargets(content: string, embedsOnly = false): string[] {
	const re = embedsOnly ? /!\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g : /!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
	const out: string[] = [];
	let m: RegExpExecArray | null;
	while ((m = re.exec(content))) {
		const target = m[1].trim();
		if (target) out.push(target);
	}
	return out;
}

/**
 * Whether a wikilink target points at `filePath`: the full path, the path without
 * its extension, or the file name alone. A link to another folder is not a match.
 */
export function linkPointsAt(target: string, filePath: string): boolean {
	const link = target.trim().replace(/\\/g, "/").replace(/\.md$/i, "");
	const path = filePath.replace(/\\/g, "/");
	const noExt = path.replace(/\.[^./]+$/, "");
	const base = path.split("/").pop()!;
	const baseNoExt = base.replace(/\.[^./]+$/, "");
	return link === path || link === noExt || link === base || link === baseNoExt;
}

/** Files the task dialog copied live under `<notesFolder>/files/`. */
export function isOwnedAttachment(path: string, notesFolder: string): boolean {
	const dir = notesFolder.replace(/\\/g, "/").replace(/\/+$/, "");
	const file = path.replace(/\\/g, "/");
	return !!dir && (file === `${dir}/files` || file.startsWith(`${dir}/files/`));
}

/** `![[Obdoist/notes/files/foto.png]]` */
export function embedOf(path: string): string {
	return `![[${path}]]`;
}

/** A new note: one heading, then the embeds. */
export function newNoteBody(heading: string, embeds: string[] = []): string {
	const lines = [`# ${heading}`];
	if (embeds.length) {
		lines.push("");
		for (const p of embeds) lines.push(embedOf(p));
	}
	return `${lines.join("\n")}\n`;
}

/** Append embeds at the end. An existing heading is left as it is. */
export function appendEmbeds(existing: string, embeds: string[]): string {
	if (!embeds.length) return existing;
	const block = embeds.map(embedOf).join("\n");
	const base = existing.replace(/\s*$/, "");
	if (!base) return `${block}\n`;
	return `${base}\n\n${block}\n`;
}

/** Last path segment, with characters a file name cannot hold turned into spaces. */
export function sanitizeAttachmentName(name: string): string {
	const base = name.split(/[/\\]/).pop() ?? "";
	const cleaned = sanitizeNoteName(base);
	return cleaned || "file";
}

/** `foto.png` is kept; the next one is `foto 1.png`. */
export function uniqueAttachmentName(name: string, taken: (name: string) => boolean): string {
	const clean = sanitizeAttachmentName(name);
	if (!taken(clean)) return clean;
	const dot = clean.lastIndexOf(".");
	const stem = dot > 0 ? clean.slice(0, dot) : clean;
	const ext = dot > 0 ? clean.slice(dot) : "";
	let i = 1;
	let next = `${stem} ${i}${ext}`;
	while (taken(next)) next = `${stem} ${++i}${ext}`;
	return next;
}
