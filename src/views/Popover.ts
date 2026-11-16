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
 * Small popover anchored to `anchor` (a bottom sheet on phones). It sits above
 * Obsidian modals, so dialogs can use it for their pickers.
 */
export function openPopover(anchor: HTMLElement, build: (ctx: PopoverCtx) => void, opts: { width?: number } = {}): PopoverCtx {
	active?.close();
	const doc = anchor.ownerDocument;
	const compact = isCompactScreen();
	const rect = anchor.getBoundingClientRect();
	const backdrop = doc.body.createDiv({ cls: "tdt-pop-backdrop is-over-modal" });
	const pop = doc.body.createDiv({ cls: `tdt-pop tdt-detail-pop is-over-modal${compact ? " is-sheet" : ""}` });

	const close = () => {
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

	const place = () => {
		if (compact) return;
		const width = opts.width ?? 280;
		pop.style.width = `${width}px`;
		pop.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, Math.round(rect.left)))}px`;
		const h = pop.offsetHeight;
		let top = rect.bottom + 6;
		if (top + h > window.innerHeight - 8) top = rect.top - h - 6 >= 8 ? rect.top - h - 6 : Math.max(8, window.innerHeight - h - 8);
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
	onClick(): void;
}

/** A row of a popover list: icon/avatar, label, dimmed detail, check or chevron. */
export function popItem(parent: HTMLElement, o: PopItem): HTMLButtonElement {
	const b = parent.createEl("button", { cls: "tdt-pop-item", type: "button" });
	const lead = b.createSpan({ cls: `tdt-pop-item-ico${o.iconCls ? ` ${o.iconCls}` : ""}` });
	if (o.lead) o.lead(lead);
	else if (o.icon) setIcon(lead, o.icon);
	b.createSpan({ cls: "tdt-pop-item-label", text: o.label });
	if (o.detail) b.createSpan({ cls: "tdt-pop-item-detail", text: o.detail });
	if (o.checked) setIcon(b.createSpan({ cls: "tdt-pop-item-end" }), "check");
	else if (o.chevron) setIcon(b.createSpan({ cls: "tdt-pop-item-end is-chevron" }), "chevron-right");
	else if (o.endIcon) setIcon(b.createSpan({ cls: "tdt-pop-item-end is-chevron" }), o.endIcon);
	b.addEventListener("click", o.onClick);
	return b;
}
