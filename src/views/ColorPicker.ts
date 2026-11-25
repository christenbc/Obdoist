import { ColorComponent, Menu, setIcon } from "obsidian";
import { PALETTE, forgetColor, isNamedColor, normalizeColor, normalizeHex, rememberColor, toneHex } from "../colors";
import { t } from "../i18n";
import { colorForInput, isCssColor } from "../members";
import { openPopover } from "./Popover";

export interface ColorPickerOptions {
	/** palette name, `#rrggbb`, or empty when nothing is chosen */
	value?: string;
	/** a last control that clears the colour. `null` is passed to `onPick` */
	clear?: { label: string };
	/** report palette tones as `#rrggbb` (members, calendars) instead of their name */
	asHex?: boolean;
	saved: readonly string[];
	onPick(color: string | null): void;
	/** a custom hex was chosen; the caller stores it in the shared library */
	onRemember(hex: string): void;
	onForget(hex: string): void;
	/** the popover calls this after the content changes size */
	onLayout?(): void;
}

/** `rgb()` / `hsl()` from a member note, as `#rrggbb`, so the picker can show it. */
function looseHex(value: string): string | undefined {
	const named = normalizeColor(value);
	if (named) return isNamedColor(named) ? undefined : named;
	if (!isCssColor(value)) return undefined;
	return normalizeHex(colorForInput(value));
}

function computedHex(el: HTMLElement): string | undefined {
	const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(getComputedStyle(el).backgroundColor);
	if (!m) return undefined;
	const h = (n: string) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, "0");
	return "#" + h(m[1]) + h(m[2]) + h(m[3]);
}

/**
 * Palette, saved custom colours, and Obsidian's colour component to add one.
 * A right click removes a saved swatch. On touch, so does the × and a long press.
 */
export function renderColorPicker(parent: HTMLElement, opts: ColorPickerOptions): void {
	let saved = [...opts.saved];
	let value = opts.value ?? "";
	if (value && !normalizeColor(value)) {
		const hex = looseHex(value);
		if (hex) value = hex;
	}
	/** Accent and gray have no fixed hex, so a click in hex mode remembers which swatch was chosen. */
	let pickedTone: string | undefined;

	const paint = () => {
		const hex = looseHex(value);
		const named = normalizeColor(value);
		const activeNamed = named && isNamedColor(named) ? named : undefined;
		parent.empty();
		parent.addClass("tdt-color-picker");

		const palette = parent.createDiv({ cls: "tdt-palette" });
		for (const tone of PALETTE) {
			const selected = activeNamed === tone.id || pickedTone === tone.id || (!!hex && (hex === tone.light || hex === tone.dark));
			const b = palette.createEl("button", {
				cls: `tdt-swatch tdt-fcolor-${tone.id}${selected ? " is-selected" : ""}`,
				type: "button",
				attr: { "aria-label": t(`color.${tone.id}`), "aria-pressed": selected ? "true" : "false" },
			});
			b.addEventListener("click", () => {
				if (opts.asHex) {
					const dark = b.ownerDocument.body.classList.contains("theme-dark");
					const next = toneHex(tone.id, dark) ?? computedHex(b);
					if (!next) return;
					pickedTone = tone.id;
					choose(next);
					return;
				}
				pickedTone = undefined;
				choose(tone.id);
			});
		}

		if (opts.clear) {
			const clearSelected = !activeNamed && !hex;
			const clear = parent.createEl("button", {
				cls: `tdt-color-clear${clearSelected ? " is-selected" : ""}`,
				text: opts.clear.label,
				type: "button",
				attr: { "aria-pressed": clearSelected ? "true" : "false" },
			});
			clear.addEventListener("click", () => {
				pickedTone = undefined;
				choose(null);
			});
		}

		parent.createDiv({ cls: "tdt-color-label", text: t("color.mine") });
		const mine = parent.createDiv({ cls: "tdt-palette" });
		for (const c of saved) {
			const selected = hex === c;
			const wrap = mine.createDiv({ cls: "tdt-saved-swatch" });
			const b = wrap.createEl("button", {
				cls: `tdt-swatch tdt-fcolor-custom${selected ? " is-selected" : ""}`,
				type: "button",
				attr: { "aria-label": c, "aria-pressed": selected ? "true" : "false" },
			});
			b.style.setProperty("--tdt-fc", c);
			const x = wrap.createEl("button", {
				cls: "tdt-swatch-x",
				type: "button",
				attr: { "aria-label": t("color.forget") },
			});
			setIcon(x, "x");
			x.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				forget(c);
			});
			// iOS never fires contextmenu for a long press, and a finger slips off an 18px circle
			let hold = 0;
			let held = false;
			let origin: { x: number; y: number } | null = null;
			const cancelHold = () => {
				window.clearTimeout(hold);
				origin = null;
			};
			b.addEventListener("pointerdown", (e) => {
				if (e.pointerType !== "touch") return;
				held = false;
				origin = { x: e.clientX, y: e.clientY };
				hold = window.setTimeout(() => {
					if (!origin) return;
					held = true;
					navigator.vibrate?.(10);
					forget(c);
					origin = null;
				}, 450);
			});
			b.addEventListener("pointermove", (e) => {
				if (origin && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10) cancelHold();
			});
			b.addEventListener("pointerup", cancelHold);
			b.addEventListener("pointercancel", cancelHold);
			b.addEventListener("contextmenu", (e) => {
				e.preventDefault();
				forget(c);
			});
			b.addEventListener("click", (e) => {
				if (held) {
					e.preventDefault();
					held = false;
					return;
				}
				pickedTone = undefined;
				choose(c);
			});
		}
		// Obsidian's own colour component, clicked directly so the system panel opens next to it
		// shown as a "+" button; the invisible input on top receives the real click
		const add = mine.createDiv({ cls: "tdt-swatch-add", attr: { title: t("color.custom") } });
		setIcon(add.createSpan({ cls: "tdt-swatch-add-ico" }), "plus");
		const picker = new ColorComponent(add);
		picker.setValue(hex || "#808080");
		const pickerEl = add.querySelector<HTMLInputElement>('input[type="color"]');
		pickerEl?.addClass("tdt-color-native");
		pickerEl?.setAttribute("aria-label", t("color.custom"));
		picker.onChange((next) => {
			const picked = normalizeHex(next);
			if (!picked) return;
			saved = rememberColor(saved, picked);
			opts.onRemember(picked);
			pickedTone = undefined;
			choose(picked);
		});
		opts.onLayout?.();
	};

	const choose = (color: string | null) => {
		value = color ?? "";
		opts.onPick(color);
		if (parent.isConnected) paint();
	};
	const forget = (hex: string) => {
		saved = forgetColor(saved, hex);
		opts.onForget(hex);
		if (parent.isConnected) paint();
	};
	paint();
}

/** The picker in a popover. Choosing a colour closes it; forgetting a saved one does not. */
export function openColorPopover(anchor: HTMLElement, opts: ColorPickerOptions, at?: { x: number; y: number }): void {
	openPopover(
		anchor,
		(ctx) => {
			renderColorPicker(ctx.pop, {
				...opts,
				onPick: (color) => {
					opts.onPick(color);
					ctx.close();
				},
				onLayout: () => ctx.place(),
			});
		},
		{ width: 232, at },
	);
}

/** A menu row that opens the picker where the pointer went down (the menu itself closes on click). */
export function colorMenuItem(menu: Menu, title: string, open: (x: number, y: number) => void): void {
	menu.addItem((i) => {
		let point = { x: 0, y: 0 };
		i.setTitle(title).setIcon("palette").onClick(() => open(point.x, point.y));
		const dom = (i as unknown as { dom?: HTMLElement }).dom;
		dom?.addEventListener("pointerdown", (e) => {
			point = { x: e.clientX, y: e.clientY };
		});
	});
}
