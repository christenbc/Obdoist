/** Pure helpers for `@project` and `/task` autocompletion in the quick-add title. */

export type Sigil = "@" | "/";

export interface ProjectToken {
	/** index of the sigil */
	start: number;
	/** text typed so far, without the sigil and without an opening quote */
	text: string;
}

/** The `@` or `/` token being typed at the caret. Null when the caret is not inside one. */
export function currentSigilToken(value: string, caret: number, sigil: Sigil): ProjectToken | null {
	const before = value.slice(0, caret);
	// `@"Web la` — a quote right after the sigil keeps the spaces inside the token
	const quoted = new RegExp(`(?:^|\\s)\\${sigil}(['"])([^'"]*)$`).exec(before);
	if (quoted) {
		const start = quoted.index + (quoted[0].startsWith(sigil) ? 0 : 1);
		return { start, text: quoted[2] ?? "" };
	}
	let start = caret;
	while (start > 0 && !/\s/.test(value[start - 1])) start--;
	const raw = value.slice(start, caret);
	if (!raw.startsWith(sigil)) return null;
	if (/[[\]()]/.test(raw)) return null;
	return { start, text: raw.slice(1) };
}

/** Replace the token at the caret. Names with spaces are quoted. */
export function applySigil(value: string, caret: number, token: ProjectToken, name: string, sigil: Sigil): { value: string; caret: number } {
	const after = value.slice(caret);
	const body = !/\s/.test(name) ? `${sigil}${name}` : name.includes('"') ? `${sigil}'${name}'` : `${sigil}"${name}"`;
	const insert = body + (/^\s/.test(after) ? "" : " ");
	const next = value.slice(0, token.start) + insert + after;
	return { value: next, caret: token.start + insert.length };
}

export const currentProjectToken = (value: string, caret: number): ProjectToken | null => currentSigilToken(value, caret, "@");
export const applyProject = (value: string, caret: number, token: ProjectToken, name: string) => applySigil(value, caret, token, name, "@");
export const currentParentToken = (value: string, caret: number): ProjectToken | null => currentSigilToken(value, caret, "/");
export const applyParent = (value: string, caret: number, token: ProjectToken, name: string) => applySigil(value, caret, token, name, "/");

const PARENT_TOKEN = /(^|\s)\/(?:"[^"]+"|'[^']+'|[^\s/]+)(?=\s|$)/g;

/** `/Name`, quoted when the name has spaces. */
export function parentToken(name: string): string {
	if (!/\s/.test(name)) return `/${name}`;
	return name.includes('"') ? `/'${name}'` : `/"${name}"`;
}

/** Replace the `/task` token in a quick-add line. `null` removes it. */
export function setParentInTitle(value: string, name: string | null): string {
	const stripped = value.replace(PARENT_TOKEN, " ").replace(/\s+/g, " ").trim();
	if (!name) return stripped;
	const token = parentToken(name);
	return stripped ? `${stripped} ${token}` : token;
}
