import { setIcon } from "obsidian";
import { t } from "../i18n";
import type { Priority } from "../model";

export interface PriorityPicker {
	el: HTMLElement;
	set(value: Priority | 0): void;
}

/**
 * Priority input: one flag per priority, coloured like the task circles
 * (P1 red, P2 orange, P3 blue, P4 grey). `withAll` adds an "All" choice (value 0) for filters.
 */
export function renderPriorityPicker(
	parent: HTMLElement,
	value: Priority | 0,
	onChange: (p: Priority | 0) => void,
	opts: { withAll?: boolean } = {},
): PriorityPicker {
	const el = parent.createDiv({ cls: "tdt-prio-picker", attr: { role: "radiogroup", "aria-label": t("task.priority") } });
	const buttons = new Map<Priority | 0, HTMLElement>();
	const set = (v: Priority | 0) => {
		for (const [p, b] of buttons) {
			b.toggleClass("is-selected", p === v);
			b.setAttr("aria-checked", String(p === v));
		}
	};
	const choices: (Priority | 0)[] = [...(opts.withAll ? [0 as const] : []), 1, 2, 3, 4];
	for (const p of choices) {
		const label = p ? t(`p${p}`) : t("layout.all");
		const b = el.createEl("button", {
			cls: `tdt-prio-btn${p ? ` p${p}` : " is-all"}`,
			type: "button",
			attr: { role: "radio", "aria-label": label, title: label },
		});
		if (p) setIcon(b, "flag");
		else b.setText(label);
		b.addEventListener("click", () => {
			set(p);
			onChange(p);
		});
		buttons.set(p, b);
	}
	set(value);
	return { el, set };
}
