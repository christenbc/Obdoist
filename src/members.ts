/**
 * Members: notes in the members folder (default `Obdoist/members`). A task is
 * assigned with `👤 [[Name]]` and a comment is authored with the same token.
 * Pure helpers (no Obsidian), unit-tested.
 */
import { linkName } from "./codec";
import type { Task } from "./model";
import { norm } from "./query";

export interface Member {
	/** normalized note name: what tasks and comments are matched on */
	key: string;
	/** display name: the note name */
	name: string;
	/** note name, as written inside `[[ ]]` */
	note: string;
	path: string;
	color?: string;
	email?: string;
	/** raw frontmatter `avatar`: a wikilink, a vault path, or an https URL */
	avatar?: string;
}

export const memberKey = (name: string): string => norm(linkName(name));

/** Member names become file names: drop what Obsidian forbids in them. */
export function sanitizeMemberName(raw: string): string {
	return raw.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
}

export const DEFAULT_EMAIL_PROP = "email";

/** The key of the note that holds the address: the property the user named, as written first and then ignoring case. Absent when the note has none. */
export function emailKeyIn(frontmatter: Record<string, unknown> | undefined, prop: string): string | undefined {
	if (!frontmatter) return undefined;
	const name = prop.trim() || DEFAULT_EMAIL_PROP;
	if (name in frontmatter) return name;
	return Object.keys(frontmatter).find((key) => key.toLowerCase() === name.toLowerCase());
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** A plain address: something@something.tld. The server checks the same. */
export const isEmail = (value: string): boolean => EMAIL.test(value.trim());

function emailOf(frontmatter: Record<string, unknown> | undefined, prop: string): unknown {
	const key = emailKeyIn(frontmatter, prop);
	return key === undefined ? undefined : frontmatter?.[key];
}

export function memberFromFile(path: string, basename: string, frontmatter?: Record<string, unknown>, emailProp: string = DEFAULT_EMAIL_PROP): Member {
	const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
	return {
		key: memberKey(basename),
		name: basename,
		note: basename,
		path,
		color: str(frontmatter?.color),
		email: str(emailOf(frontmatter, emailProp)),
		avatar: str(frontmatter?.avatar),
	};
}

export type AvatarRef = { kind: "url"; href: string } | { kind: "file"; link: string };

const HTTP_URL = /^https?:\/\/\S+$/i;
/** `[[path]]`, `![[path]]`, optional heading and alias. */
const WIKILINK = /^!?\[\[([^\]|#]+?)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]$/;

/**
 * An avatar the circle can show. https URLs pass through; vault links and
 * paths become a link path. Anything else (other schemes, broken links) is ignored.
 */
export function parseAvatar(raw: string | undefined): AvatarRef | undefined {
	if (!raw) return undefined;
	const v = raw.trim();
	if (!v) return undefined;
	if (HTTP_URL.test(v)) return { kind: "url", href: v };
	const linked = WIKILINK.exec(v);
	const link = (linked?.[1] ?? v).trim();
	if (!link || /[\r\n]/.test(link)) return undefined;
	// a bare value with a scheme or with brackets is not a vault path
	if (!linked && (/^[a-z][a-z0-9+.-]*:/i.test(link) || /[[\]]/.test(link))) return undefined;
	return { kind: "file", link };
}

/** Up to two letters: first letters of the first and last word. */
export function initials(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	if (!words.length) return "?";
	const pick = (w: string) => Array.from(w)[0]?.toUpperCase() ?? "";
	return words.length === 1 ? pick(words[0]) : pick(words[0]) + pick(words[words.length - 1]);
}

const CSS_COLOR = /^(?:#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%/-]+\))$/i;

/** A plain CSS colour (hex, rgb(), hsl()): the only kind a member's `color` may be. */
export const isCssColor = (c: string | undefined): boolean => !!c && CSS_COLOR.test(c.trim());

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

/** `#rrggbb` for an `<input type="color">`, from any colour a member can have (hex, rgb(), hsl()). */
export function colorForInput(color: string | undefined): string {
	const c = (color ?? "").trim();
	if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
	if (/^#[0-9a-f]{3,4}$/i.test(c)) return "#" + [...c.slice(1, 4)].map((d) => d + d).join("").toLowerCase();
	if (/^#[0-9a-f]{8}$/i.test(c)) return c.slice(0, 7).toLowerCase();
	const nums = (c.match(/-?\d*\.?\d+/g) ?? []).map(Number);
	if (/^rgba?\(/i.test(c) && nums.length >= 3) return "#" + hex2(nums[0]) + hex2(nums[1]) + hex2(nums[2]);
	if (/^hsla?\(/i.test(c) && nums.length >= 3) {
		const h = (((nums[0] % 360) + 360) % 360) / 360;
		const s = Math.max(0, Math.min(1, nums[1] / 100));
		const l = Math.max(0, Math.min(1, nums[2] / 100));
		const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
		const p = 2 * l - q;
		const ch = (t: number) => {
			const x = (t + 1) % 1;
			return 255 * (x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p);
		};
		return "#" + hex2(ch(h + 1 / 3)) + hex2(ch(h)) + hex2(ch(h - 1 / 3));
	}
	return "#808080";
}

/**
 * Does an assignee (a note name, or none) pass the Layout's assignee filter?
 * `wanted` is a member key, "" (everyone), "me", "me+none" or "none"; `me` is the key of the user's own member.
 */
export function matchesAssignee(assignee: string | undefined, wanted: string, me = ""): boolean {
	const k = assignee ? memberKey(assignee) : "";
	switch (wanted) {
		case "":
			return true;
		case "me":
			return !!me && k === me;
		case "me+none":
			return !k || (!!me && k === me);
		case "none":
			return !k;
		default:
			return k === wanted;
	}
}

export interface MemberReferences {
	/** tasks assigned to the member (`👤 [[Name]]`) */
	assigned: number;
	/** of those, the ones still open */
	openAssigned: number;
	/** comments the member wrote */
	comments: number;
}

/** How many tasks and comments mention the member (matched by key, like everywhere else). */
export function memberReferences(tasks: Task[], key: string): MemberReferences {
	const out: MemberReferences = { assigned: 0, openAssigned: 0, comments: 0 };
	for (const t of tasks) {
		if (t.assignee && memberKey(t.assignee) === key) {
			out.assigned++;
			if (!t.done) out.openAssigned++;
		}
		for (const c of t.comments) if (c.author && memberKey(c.author) === key) out.comments++;
	}
	return out;
}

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
