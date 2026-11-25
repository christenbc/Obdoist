import { Platform, setIcon } from "obsidian";

export interface PopoverCtx {
	pop: HTMLElement;
	close(): void;
	/** re-position after the content changed (desktop only) */
	place(): void;
}

let active: { close(): void } | null = null;

export const isCompactScreen = () => Platform.isMobile || window.innerWidth <= 640;

export function closeActivePopover(): void {
	active?.close();
}

/**
 * Pixels of the layout viewport covered by the on-screen keyboard.
 * iOS leaves `innerHeight` alone and shrinks `visualViewport` instead.
 */
export function keyboardCover(layoutHeight: number, viewportHeight: number, viewportOffsetTop: number): number {
	return Math.max(0, Math.round(layoutHeight - viewportOffsetTop - viewportHeight));
}

/**
 * `bottom` for a phone sheet. Obsidian's shell overlays the keyboard and sets
 * `--keyboard-height` without shrinking the visual viewport, so a cover of 0
 * must not become `bottom: 0` or the field stays under the keyboard.
 * The larger of the two wins, and the variable stays live in the value.
 */
export function sheetBottom(coverPx: number): string {
	return `max(${coverPx}px, var(--keyboard-height, 0px))`;
}

/**
 * Where a popover has to live so a text field inside it can keep the caret.
 * A modal's scope moves focus back into `.modal-container` on the next tick,
 * so an input on `document.body` never keeps the caret, on desktop or mobile.
 */
export function popoverHost(anchor: HTMLElement): HTMLElement {
	return anchor.closest<HTMLElement>(".modal-container") ?? anchor.ownerDocument.body;
}

/** Keep a bottom sheet sitting on top of the keyboard. */
function trackSheetKeyboard(pop: HTMLElement, win: Window): () => void {
	const vv = win.visualViewport;
	const update = () => {
		const cover = vv ? keyboardCover(win.innerHeight, vv.height, vv.offsetTop) : 0;
		pop.style.bottom = sheetBottom(cover);
	};
	update();
	vv?.addEventListener("resize", update);
	vv?.addEventListener("scroll", update);
	win.addEventListener("keyboardWillShow", update);
	win.addEventListener("keyboardWillHide", update);
	return () => {
		vv?.removeEventListener("resize", update);
		vv?.removeEventListener("scroll", update);
		win.removeEventListener("keyboardWillShow", update);
		win.removeEventListener("keyboardWillHide", update);
		pop.style.removeProperty("bottom");
	};
}

/**
 * Small popover anchored to `anchor` (a bottom sheet on phones). It sits above
 * Obsidian modals, so dialogs can use it for their pickers.
 */
export function openPopover(anchor: HTMLElement, build: (ctx: PopoverCtx) => void, opts: { width?: number; at?: { x: number; y: number } } = {}): PopoverCtx {
	active?.close();
	const doc = anchor.ownerDocument;
	const compact = isCompactScreen();
	const rect = anchor.getBoundingClientRect();
	const host = popoverHost(anchor);
	const backdrop = host.createDiv({ cls: "tdt-pop-backdrop is-over-modal" });
	const pop = host.createDiv({ cls: `tdt-pop tdt-detail-pop is-over-modal${compact ? " is-sheet" : ""}` });
	const view = doc.defaultView;
	const unbindKeyboard = compact && view ? trackSheetKeyboard(pop, view) : () => {};

	const close = () => {
		unbindKeyboard();
		pop.remove();
		backdrop.remove();
		doc.removeEventListener("keydown", onKey, true);
		if (active === handle) active = null;
	};
	const onKey = (e: KeyboardEvent) => {
		if (e.key === "Escape") {
			e.stopPropagation();
			close();
		}
	};
	const handle = { close };
	active = handle;
	doc.addEventListener("keydown", onKey, true);
	backdrop.addEventListener("click", close);

	const origin = opts.at ? { left: opts.at.x, top: opts.at.y, bottom: opts.at.y } : rect;
	const place = () => {
		if (compact) return;
		const width = opts.width ?? 280;
		pop.style.width = `${width}px`;
		pop.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, Math.round(origin.left)))}px`;
		const h = pop.offsetHeight;
		let top = origin.bottom + 6;
		if (top + h > window.innerHeight - 8) top = origin.top - h - 6 >= 8 ? origin.top - h - 6 : Math.max(8, window.innerHeight - h - 8);
		pop.style.top = `${Math.round(top)}px`;
	};
	const ctx: PopoverCtx = { pop, close, place };
	build(ctx);
	place();
	return ctx;
}

export interface PopItem {
	icon?: string;
	/** custom leading content (e.g. an avatar) instead of an icon */
	lead?: (el: HTMLElement) => void;
	/** colour class for the icon */
	iconCls?: string;
	label: string;
	detail?: string;
	checked?: boolean;
	chevron?: boolean;
	/** icon at the end of the row, when there is no check or chevron */
	endIcon?: string;
	/** nesting level; each step indents the row */
	depth?: number;
	onClick(): void;
}

/** A row of a popover list: icon/avatar, label, dimmed detail, check or chevron. */
export function popItem(parent: HTMLElement, o: PopItem): HTMLButtonElement {
	const b = parent.createEl("button", { cls: "tdt-pop-item", type: "button" });
	if (o.depth) b.style.setProperty("--tdt-depth", String(o.depth));
	const lead = b.createSpan({ cls: `tdt-pop-item-ico${o.iconCls ? ` ${o.iconCls}` : ""}` });
	if (o.lead) o.lead(lead);
	else if (o.icon) setIcon(lead, o.icon);
	b.createSpan({ cls: "tdt-pop-item-label", text: o.label });
	if (o.detail) b.createSpan({ cls: "tdt-pop-item-detail", text: o.detail });
	if (o.checked) setIcon(b.createSpan({ cls: "tdt-pop-item-end" }), "check");
	if (o.chevron) setIcon(b.createSpan({ cls: "tdt-pop-item-end is-chevron" }), "chevron-right");
	else if (!o.checked && o.endIcon) setIcon(b.createSpan({ cls: "tdt-pop-item-end is-chevron" }), o.endIcon);
	b.addEventListener("click", o.onClick);
	return b;
}
