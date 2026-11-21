import type { App, Component } from "obsidian";
import { matchRanges } from "./query";

const TOKEN =
	/\[\[([^\]|#]*)(#[^\]|]*)?(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|==([^=]+)==|~~([^~]+)~~|(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])/gu;

/** Write `text`, wrapping every search hit in `.tdt-hit`. An empty query writes the text plain. */
export function appendHighlighted(el: HTMLElement, text: string, query: string): void {
	const ranges = query.trim() ? matchRanges(text, query) : [];
	if (!ranges.length) {
		if (text) el.appendText(text);
		return;
	}
	let last = 0;
	for (const [a, b] of ranges) {
		if (a > last) el.appendText(text.slice(last, a));
		el.createEl("span", { cls: "tdt-hit", text: text.slice(a, b) });
		last = b;
	}
	if (last < text.length) el.appendText(text.slice(last));
}

/**
 * Lightweight inline renderer for task titles: wikilinks, markdown links,
 * code, bold/italic/highlight/strike. Much cheaper than MarkdownRenderer per row.
 * `query` highlights the same folded match the task search uses.
 */
export function renderInline(el: HTMLElement, text: string, app: App, sourcePath: string, owner: Component, query = ""): void {
	el.empty();
	let last = 0;
	let m: RegExpExecArray | null;
	TOKEN.lastIndex = 0;
	const write = (parent: HTMLElement, chunk: string) => appendHighlighted(parent, chunk, query);
	while ((m = TOKEN.exec(text))) {
		if (m.index > last) write(el, text.slice(last, m.index));
		last = m.index + m[0].length;
		if (m[0].startsWith("[[")) {
			const target = (m[1] ?? "").trim();
			const section = m[2] ?? "";
			const linktext = target + section;
			const display = m[3] ?? (target ? target.split("/").pop()! + (section ? " > " + section.slice(1) : "") : section.slice(1));
			const a = el.createEl("a", { cls: "internal-link tdt-link" });
			write(a, display);
			a.draggable = false;
			a.setAttr("data-href", linktext);
			a.setAttr("href", linktext);
			a.setAttr("data-tooltip-position", "top");
			const dest = target ? app.metadataCache.getFirstLinkpathDest(target, sourcePath) : null;
			if (target && !dest) a.addClass("is-unresolved");
			owner.registerDomEvent(a, "click", (ev) => {
				ev.preventDefault();
				ev.stopPropagation();
				void app.workspace.openLinkText(linktext, sourcePath, ev.ctrlKey || ev.metaKey);
			});
			owner.registerDomEvent(a, "mouseover", (ev) => {
				app.workspace.trigger("hover-link", {
					event: ev,
					source: "obdoist",
					hoverParent: { hoverPopover: null },
					targetEl: a,
					linktext,
					sourcePath,
				});
			});
		} else if (m[4] !== undefined) {
			const a = el.createEl("a", { cls: "external-link", href: m[5] });
			write(a, m[4]);
			a.setAttr("target", "_blank");
			a.setAttr("rel", "noopener");
			owner.registerDomEvent(a, "click", (ev) => ev.stopPropagation());
		} else if (m[6] !== undefined) write(el.createEl("code"), m[6]);
		else if (m[7] !== undefined) write(el.createEl("strong"), m[7]);
		else if (m[8] !== undefined) write(el.createEl("mark"), m[8]);
		else if (m[9] !== undefined) write(el.createEl("del"), m[9]);
		else if (m[10] !== undefined) write(el.createEl("em"), m[10]);
	}
	if (last < text.length) write(el, text.slice(last));
}

/** First wikilink target in a title, if the task is essentially a link to a note. */
export function titleNoteLink(title: string): string | undefined {
	const m = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/.exec(title);
	return m?.[1].trim();
}
