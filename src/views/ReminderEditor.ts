import { t } from "../i18n";
import type { ReminderOffset, ReminderUnit } from "../model";
import { REMINDER_PRESETS, addReminder, reminderLabel, sameReminder, toggleReminder } from "../reminders";

const UNITS: readonly ReminderUnit[] = ["m", "h", "d", "w"];

/** Preset toggles plus a number and a unit. Shared by the task chip and settings. */
export function renderReminderEditor(parent: HTMLElement, value: readonly ReminderOffset[], onChange: (next: ReminderOffset[]) => void): void {
	const presets = parent.createDiv({ cls: "tdt-rem-presets" });
	for (const preset of REMINDER_PRESETS) {
		const on = value.some((r) => sameReminder(r, preset));
		const b = presets.createEl("button", { type: "button", cls: `tdt-rem-preset${on ? " is-on" : ""}`, text: reminderLabel(preset) });
		b.addEventListener("click", () => onChange(toggleReminder(value, preset)));
	}
	const extras = value.filter((r) => !REMINDER_PRESETS.some((p) => sameReminder(p, r)));
	if (extras.length) {
		const row = parent.createDiv({ cls: "tdt-rem-presets" });
		for (const extra of extras) {
			const b = row.createEl("button", { type: "button", cls: "tdt-rem-preset is-on", text: reminderLabel(extra) });
			b.addEventListener("click", () => onChange(toggleReminder(value, extra)));
		}
	}
	const add = parent.createDiv({ cls: "tdt-rem-add" });
	const num = add.createEl("input", { type: "number", attr: { min: "0", max: "999", inputmode: "numeric", "aria-label": t("reminder.amount") } });
	const unit = add.createEl("select", { attr: { "aria-label": t("reminder.unit") } });
	for (const u of UNITS) unit.createEl("option", { value: u, text: t(`reminder.unit.${u}`) });
	const btn = add.createEl("button", { type: "button", cls: "tdt-rem-add-btn", text: t("reminder.add") });
	const commit = () => {
		const n = Number(num.value);
		if (!Number.isInteger(n) || n < 0 || n > 999) return;
		onChange(addReminder(value, { n, unit: unit.value as ReminderUnit }));
		num.value = "";
	};
	btn.addEventListener("click", commit);
	num.addEventListener("keydown", (e) => {
		if (e.key !== "Enter" || e.isComposing) return;
		e.preventDefault();
		e.stopPropagation();
		commit();
	});
}
