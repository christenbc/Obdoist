/**
 * Members: notes in the members folder (default `Obdoist/members`). A task is
 * assigned with `👤 [[Name]]` and a comment is authored with the same token.
 * Pure helpers (no Obsidian), unit-tested.
 */
import { linkName } from "./codec";
import { norm } from "./query";

export interface Member {
	/** normalized note name: what tasks and comments are matched on */
	key: string;
	/** display name (frontmatter `name`, else the note name) */
	name: string;
	/** note name, as written inside `[[ ]]` */
	note: string;
	path: string;
	color?: string;
	email?: string;
}

export const memberKey = (name: string): string => norm(linkName(name));

/** Member names become file names: drop what Obsidian forbids in them. */
export function sanitizeMemberName(raw: string): string {
	return raw.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
}

export function memberFromFile(path: string, basename: string, frontmatter?: Record<string, unknown>): Member {
	const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
	return {
		key: memberKey(basename),
		name: str(frontmatter?.name) ?? basename,
		note: basename,
		path,
		color: str(frontmatter?.color),
		email: str(frontmatter?.email),
	};
}

/** Up to two letters: first letters of the first and last word. */
export function initials(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	if (!words.length) return "?";
	const pick = (w: string) => Array.from(w)[0]?.toUpperCase() ?? "";
	return words.length === 1 ? pick(words[0]) : pick(words[0]) + pick(words[words.length - 1]);
}

const CSS_COLOR = /^(?:#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%/-]+\))$/i;

/** The member's own colour when it is a plain CSS colour, else a stable one derived from the name. */
export function memberColor(m: Pick<Member, "key" | "color">): string {
	if (m.color && CSS_COLOR.test(m.color)) return m.color;
	let h = 0;
	for (const c of m.key) h = (h * 31 + c.charCodeAt(0)) % 360;
	return `hsl(${h} 52% 42%)`;
}

/** Exact match on the note name, else a member whose name or any word of it starts with `text`. */
export function findMember(members: Member[], text: string): Member | undefined {
	const q = memberKey(text);
	if (!q) return undefined;
	const exact = members.find((m) => m.key === q || norm(m.name) === q);
	if (exact) return exact;
	const words = (m: Member) => [...m.key.split(" "), ...norm(m.name).split(" ")];
	return members.find((m) => m.key.startsWith(q) || words(m).some((w) => w.startsWith(q)));
}
