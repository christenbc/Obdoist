/**
 * Palette colours and custom hex colours shared by projects, labels, filters,
 * members and calendars. Pure helpers (no Obsidian), unit-tested.
 * A stored colour is a palette name or `#rrggbb`.
 */

export interface PaletteTone {
	/** stable name stored in notes and settings */
	id: string;
	/** light theme `#rrggbb`, empty when the tone follows a theme variable */
	light: string;
	/** dark theme `#rrggbb`, empty when the tone follows a theme variable */
	dark: string;
	/** CSS variable the swatch and the icon use */
	cssVar: string;
}

/** Same order as the picker grid: six columns, hue by hue, then gray and accent. */
export const PALETTE: readonly PaletteTone[] = [
	{ id: "berry", light: "#c42b6a", dark: "#e85a94", cssVar: "--tdt-c-berry" },
	{ id: "p1", light: "#d1453b", dark: "#ff7066", cssVar: "--tdt-p1" },
	{ id: "orange", light: "#e67700", dark: "#ff922b", cssVar: "--tdt-c-orange" },
	{ id: "p2", light: "#eb8909", dark: "#ff9a14", cssVar: "--tdt-p2" },
	{ id: "yellow", light: "#b8860b", dark: "#f0c93a", cssVar: "--tdt-c-yellow" },
	{ id: "olive", light: "#6b7c1a", dark: "#b5c44a", cssVar: "--tdt-c-olive" },
	{ id: "green", light: "#2d8a3e", dark: "#5cbf72", cssVar: "--tdt-c-green" },
	{ id: "mint", light: "#0f8a78", dark: "#3dbea8", cssVar: "--tdt-c-mint" },
	{ id: "teal", light: "#0e7490", dark: "#22b8cf", cssVar: "--tdt-c-teal" },
	{ id: "sky", light: "#1c7ed6", dark: "#4dabf7", cssVar: "--tdt-c-sky" },
	{ id: "p3", light: "#246fe0", dark: "#5297ff", cssVar: "--tdt-p3" },
	{ id: "blue", light: "#3b5bdb", dark: "#748ffc", cssVar: "--tdt-c-blue" },
	{ id: "violet", light: "#7048c6", dark: "#b197fc", cssVar: "--tdt-c-violet" },
	{ id: "grape", light: "#9c36b5", dark: "#e599f7", cssVar: "--tdt-c-grape" },
	{ id: "pink", light: "#d6336c", dark: "#f783ac", cssVar: "--tdt-c-pink" },
	{ id: "taupe", light: "#8d6e63", dark: "#c4a48a", cssVar: "--tdt-c-taupe" },
	{ id: "gray", light: "", dark: "", cssVar: "--text-faint" },
	{ id: "accent", light: "", dark: "", cssVar: "--tdt-accent" },
];

/** The id of a palette colour. The palette ids are plain strings, so this is a string. */
export type NamedColor = string;

/** A palette name or a `#rrggbb` custom colour. */
export type StoredColor = string;

const NAMED = new Set<string>(PALETTE.map((p) => p.id));

export function isNamedColor(value: string): boolean {
	return NAMED.has(value);
}

/** `#rgb` or `#rrggbb`, any case. */
export function isHexColor(value: string): boolean {
	return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

/** `#rrggbb` in lower case, from `#rgb` or `#rrggbb`. Anything else is ignored. */
export function normalizeHex(value: string): string | undefined {
	const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
	if (!m) return undefined;
	const h = m[1].toLowerCase();
	return h.length === 3 ? "#" + [...h].map((d) => d + d).join("") : "#" + h;
}

/** Palette name (lower case) or `#rrggbb`. Empty and unknown values are ignored. */
export function normalizeColor(value: string | null | undefined): StoredColor | undefined {
	if (!value) return undefined;
	const name = value.trim().toLowerCase();
	if (isNamedColor(name)) return name;
	const hex = normalizeHex(value);
	return hex ? (hex) : undefined;
}

export function isStoredColor(value: string): boolean {
	return normalizeColor(value) !== undefined;
}

/** CSS colour for a stored value: `var(--tdt-…)` for a palette name, the hex otherwise. */
export function resolveColor(value: string | null | undefined): string | undefined {
	const c = normalizeColor(value);
	if (!c) return undefined;
	if (isNamedColor(c)) return `var(${PALETTE.find((p) => p.id === c)!.cssVar})`;
	return c;
}

/** The tone's own hex for the theme, when it has one (accent and gray follow the theme). */
export function toneHex(id: string, dark: boolean): string | undefined {
	const tone = PALETTE.find((p) => p.id === id);
	if (!tone) return undefined;
	return (dark ? tone.dark : tone.light) || undefined;
}

export interface ColorAttrs {
	/** `tdt-fcolor-*`, or "" when there is nothing to paint */
	cls: string;
	/** `--tdt-fc: #rrggbb` for a custom colour, else "" */
	style: string;
}

/** Class and inline style that paint a stored colour. Hex uses `--tdt-fc`. */
export function colorAttrs(value: string | null | undefined): ColorAttrs {
	const c = normalizeColor(value);
	if (!c) return { cls: "", style: "" };
	if (isNamedColor(c)) return { cls: `tdt-fcolor-${c}`, style: "" };
	return { cls: "tdt-fcolor-custom", style: `--tdt-fc: ${c}` };
}

/** Paint `el` with a stored colour. A missing or unknown colour leaves it alone. */
export function applyColor(el: HTMLElement, value: string | null | undefined): void {
	const a = colorAttrs(value);
	if (!a.cls) return;
	el.addClass(a.cls);
	const hex = /#[0-9a-f]{6}/i.exec(a.style)?.[0];
	if (hex) el.style.setProperty("--tdt-fc", hex);
}

/** How many custom colours a vault keeps. Newest first. */
export const SAVED_COLOR_LIMIT = 24;

/** Drop anything that is not `#rrggbb`, ignoring duplicates, capped at the limit. */
export function cleanSavedColors(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	const out: string[] = [];
	for (const item of value) {
		const hex = typeof item === "string" ? normalizeHex(item) : undefined;
		if (!hex || out.includes(hex)) continue;
		out.push(hex);
		if (out.length >= SAVED_COLOR_LIMIT) break;
	}
	return out;
}

/** Put `hex` first. An invalid colour is ignored. The same list comes back unchanged. */
export function rememberColor(saved: readonly string[], hex: string): string[] {
	const n = normalizeHex(hex);
	if (!n) return saved as string[];
	const next = [n, ...saved.filter((c) => c !== n)].slice(0, SAVED_COLOR_LIMIT);
	if (next.length === saved.length && next.every((c, i) => c === saved[i])) return saved as string[];
	return next;
}

/** Drop `hex`. Unknown or absent colours leave the list as it is. */
export function forgetColor(saved: readonly string[], hex: string): string[] {
	const n = normalizeHex(hex);
	if (!n || !saved.includes(n)) return saved as string[];
	return saved.filter((c) => c !== n);
}
