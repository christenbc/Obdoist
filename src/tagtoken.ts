/** Pure helpers for `#tag` autocompletion in text inputs. */

export interface TagToken {
	/** index where the token starts (at the `#` when there is one) */
	start: number;
	/** text typed so far, without the `#` */
	text: string;
	hasHash: boolean;
}

/**
 * The tag being typed at the caret: the run of non-space, non-comma characters
 * before it. With `requireHash` only a token starting with `#` counts (inline
 * use, e.g. in a task title); without it any non-empty token counts (the Labels field).
 */
export function currentTagToken(value: string, caret: number, requireHash: boolean): TagToken | null {
	let start = caret;
	while (start > 0 && !/[\s,]/.test(value[start - 1])) start--;
	const raw = value.slice(start, caret);
	const hasHash = raw.startsWith("#");
	if (requireHash && !hasHash) return null;
	// not a tag: wikilinks, markdown links and the like
	if (/[[\]()]/.test(raw)) return null;
	const text = hasHash ? raw.slice(1) : raw;
	if (!hasHash && !text) return null; // an empty token without `#` offers nothing
	return { start, text, hasHash };
}

/** Other `#tags` already in the value (to avoid suggesting them again). */
export function tagsIn(value: string, except?: TagToken | null): string[] {
	const out: string[] = [];
	const re = /(?:^|[\s,])#?([^\s,#[\]()]+)/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(value))) {
		const idx = m.index + m[0].length - m[1].length - (m[0].includes("#") ? 1 : 0);
		if (except && idx === except.start) continue;
		out.push(m[1].toLowerCase());
	}
	return out;
}

/** Replace the token at the caret with `#tag `; returns the new value and caret. */
export function applyTag(value: string, caret: number, token: TagToken, tag: string): { value: string; caret: number } {
	const after = value.slice(caret);
	const insert = `#${tag.replace(/^#/, "")}${/^\s/.test(after) ? "" : " "}`;
	const next = value.slice(0, token.start) + insert + after;
	return { value: next, caret: token.start + insert.length };
}
