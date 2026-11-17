import { AbstractInputSuggest, App, Modal } from "obsidian";
import { parseYmd, today, weekday } from "../dates";
import { t } from "../i18n";
import { fitModalToViewport } from "./viewport";
import type ObdoistPlugin from "../main";
import { norm as fold } from "../query";
import { nextOccurrence, ordinal, parseRecurrence, repeatSuggestions, ruleToText, typedSuggestions, weekdayName } from "../recurrence";
import type { RepeatOption, Rule } from "../recurrence";
import { isRepeatText, splitRule } from "../habitlog";

type Item = ({ kind: "rule" } & RepeatOption) | { kind: "custom" } | { kind: "none" };

const norm = (s: string) => fold(s).replace(/\s+/g, " ").trim();

/** "3 times a week" / "4 times a month" when the user types a number (the target of a flexible habit). */
function flexibleSuggestions(q: string): RepeatOption[] {
	const m = /^(?:every\s+)?(\d{1,2})(?:\s*(?:x|times?))?$/i.exec(q.trim());
	if (!m || Number(m[1]) < 2) return [];
	const n = Number(m[1]);
	return [
		{ rule: `every week x${n}`, label: t("repeat.timesWeek", n) },
		{ rule: `every month x${n}`, label: t("repeat.timesMonth", n) },
	];
}

function nextLabel(text: string, date: string | undefined): string | null {
	const todayS = today();
	const { rule, target } = splitRule(text);
	// a flexible habit has no next date: it is due every day until the target is met
	if (target) return null;
	const next = nextOccurrence(rule, date, todayS);
	if (!next) return null;
	return new Intl.DateTimeFormat(navigator.language, { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(parseYmd(next));
}

class RepeatSuggest extends AbstractInputSuggest<Item> {
	constructor(
		app: App,
		private el: HTMLInputElement,
		private getDate: () => string | undefined,
		private choose: (text: string) => void,
		private openCustom: () => void,
	) {
		super(app, el);
		this.limit = 20;
	}

	getSuggestions(query: string): Item[] {
		const q = norm(query);
		const date = this.getDate() || today();
		const rules: Item[] = [...typedSuggestions(q), ...flexibleSuggestions(q), ...repeatSuggestions(date)].map((o) => ({ kind: "rule", ...o }));
		const known = new Set(rules.map((r) => (r.kind === "rule" ? norm(r.rule) : "")));
		const out = q ? rules.filter((r) => r.kind === "rule" && (norm(r.rule).includes(q) || norm(`${r.label} ${r.detail ?? ""}`).includes(q))) : rules;
		// something typed that is a valid rule but not in the list: offer it as is
		if (q && !known.has(q) && isRepeatText(q)) out.unshift({ kind: "rule", rule: q, label: q });
		out.push({ kind: "custom" });
		if (this.el.value.trim()) out.push({ kind: "none" });
		return out;
	}

	renderSuggestion(item: Item, el: HTMLElement): void {
		el.addClass("tdt-repeat-suggestion");
		if (item.kind === "custom") el.createSpan({ cls: "suggestion-title", text: t("repeat.custom") });
		else if (item.kind === "none") el.createSpan({ cls: "suggestion-title", text: t("repeat.none") });
		else {
			el.createSpan({ cls: "suggestion-title", text: item.label });
			if (item.detail) el.createSpan({ cls: "tdt-repeat-detail", text: ` ${item.detail}` });
		}
	}

	selectSuggestion(item: Item): void {
		this.close();
		if (item.kind === "custom") this.openCustom();
		else this.choose(item.kind === "none" ? "" : item.rule);
	}
}

/**
 * Enriches a repeat text input: suggestions based on the task's date (every week
 * on its weekday, every month on its day…), a "Custom…" dialog and a live hint.
 * `getDate` returns the task's date so suggestions fit it.
 */
export function attachRepeatPicker(plugin: ObdoistPlugin, input: HTMLInputElement, getDate: () => string | undefined): { refresh(): void } {
	const hint = input.parentElement?.createDiv({ cls: "tdt-repeat-hint" });
	if (hint) input.insertAdjacentElement("afterend", hint);
	const refresh = () => {
		if (!hint) return;
		const v = input.value.trim();
		hint.empty();
		hint.removeClass("is-error");
		if (!v) return;
		if (!isRepeatText(v)) {
			hint.addClass("is-error");
			hint.setText(t("repeat.invalid"));
			return;
		}
		if (splitRule(v).target) {
			hint.setText(t(splitRule(v).rule.endsWith("month") ? "repeat.flexibleMonth" : "repeat.flexibleWeek", splitRule(v).target!));
			return;
		}
		const next = nextLabel(v, getDate());
		if (next) hint.setText(t("repeat.next", next));
	};
	const apply = (text: string) => {
		input.value = text;
		input.dispatchEvent(new Event("input", { bubbles: true }));
		input.dispatchEvent(new Event("change", { bubbles: true }));
		refresh();
	};
	const custom = () => new RepeatDialog(plugin.app, input.value, getDate() || today(), apply).open();
	input.addEventListener("input", refresh);
	try {
		new RepeatSuggest(plugin.app, input, getDate, apply, custom);
	} catch (e) {
		console.warn("[obdoist] repeat suggestions unavailable", e);
	}
	refresh();
	return { refresh };
}

const UNITS: Rule["unit"][] = ["day", "week", "month", "year"];
const UNIT_KEYS = { day: "repeat.unit.day", week: "repeat.unit.week", month: "repeat.unit.month", year: "repeat.unit.year" } as const;
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** "Custom repeat" dialog: based on, every N unit, on (weekdays / day of month). */
class RepeatDialog extends Modal {
	private rule: Rule;
	private monthSel: "day" | "nth" | "last";

	constructor(app: App, current: string, private anchor: string, private onSave: (text: string) => void) {
		super(app);
		this.rule = parseRecurrence(current) ?? { unit: "day", interval: 1, whenDone: false };
		this.monthSel = this.rule.monthDay === -1 ? "last" : this.rule.nth ? "nth" : "day";
	}

	private get dom(): number {
		return this.rule.monthDay && this.rule.monthDay > 0 ? this.rule.monthDay : parseYmd(this.anchor).getDate();
	}

	private get nth(): { n: number; weekday: number } {
		if (this.rule.nth) return this.rule.nth;
		const d = parseYmd(this.anchor);
		return { n: Math.floor((d.getDate() - 1) / 7) + 1, weekday: weekday(this.anchor) };
	}

	/** The rule as the dialog currently describes it */
	private current(): Rule {
		const r: Rule = { unit: this.rule.unit, interval: this.rule.interval, whenDone: this.rule.whenDone };
		if (r.unit === "week") r.weekdays = this.rule.weekdays?.length ? this.rule.weekdays : undefined;
		if (r.unit === "month") {
			if (this.monthSel === "day") r.monthDay = this.dom;
			else if (this.monthSel === "last") r.monthDay = -1;
			else r.nth = this.nth;
		}
		return r;
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-repeat-dialog");
		this.unfit = fitModalToViewport(this);
		this.render();
	}

	private unfit?: () => void;

	onClose(): void {
		this.unfit?.();
		this.contentEl.empty();
	}

	private radio(parent: HTMLElement, name: string, label: string, checked: boolean, onPick: () => void): void {
		const l = parent.createEl("label", { cls: "tdt-radio" });
		const r = l.createEl("input", { type: "radio", attr: { name } });
		r.checked = checked;
		r.addEventListener("change", () => {
			if (r.checked) onPick();
		});
		l.createSpan({ text: label });
	}

	private render(): void {
		const el = this.contentEl;
		el.empty();
		el.createEl("h3", { text: t("repeat.title") });

		el.createDiv({ cls: "tdt-repeat-heading", text: t("repeat.basedOn") });
		const based = el.createDiv({ cls: "tdt-repeat-group" });
		this.radio(based, "based", t("repeat.basedDate"), !this.rule.whenDone, () => {
			this.rule.whenDone = false;
			this.update();
		});
		this.radio(based, "based", t("repeat.basedDone"), this.rule.whenDone, () => {
			this.rule.whenDone = true;
			this.update();
		});

		el.createDiv({ cls: "tdt-repeat-heading", text: t("repeat.every") });
		const every = el.createDiv({ cls: "tdt-repeat-every" });
		const n = every.createEl("input", { type: "number", attr: { min: "1", max: "999" } });
		n.value = String(this.rule.interval);
		n.addEventListener("input", () => {
			this.rule.interval = Math.max(1, Math.min(999, Math.floor(Number(n.value)) || 1));
			this.update();
		});
		const unit = every.createEl("select", { cls: "dropdown" });
		for (const u of UNITS) unit.createEl("option", { value: u, text: t(UNIT_KEYS[u]) });
		unit.value = this.rule.unit;
		unit.addEventListener("change", () => {
			this.rule.unit = unit.value as Rule["unit"];
			if (this.rule.unit === "week" && !this.rule.weekdays?.length) this.rule.weekdays = [weekday(this.anchor)];
			this.render();
		});

		if (this.rule.unit === "week") {
			el.createDiv({ cls: "tdt-repeat-heading", text: t("repeat.on") });
			const days = el.createDiv({ cls: "tdt-repeat-days" });
			for (const wd of WEEK_ORDER) {
				const l = days.createEl("label", { cls: "tdt-check-inline" });
				const cb = l.createEl("input", { type: "checkbox" });
				cb.checked = !!this.rule.weekdays?.includes(wd);
				cb.addEventListener("change", () => {
					const set = new Set(this.rule.weekdays ?? []);
					if (cb.checked) set.add(wd);
					else set.delete(wd);
					this.rule.weekdays = [...set];
					this.update();
				});
				l.createSpan({ text: weekdayName(wd).slice(0, 3) });
			}
		} else if (this.rule.unit === "month") {
			el.createDiv({ cls: "tdt-repeat-heading", text: t("repeat.on") });
			const group = el.createDiv({ cls: "tdt-repeat-group" });
			const nth = this.nth;
			const pick = (sel: "day" | "nth" | "last") => () => {
				this.monthSel = sel;
				this.update();
			};
			this.radio(group, "month", `The ${ordinal(this.dom)}`, this.monthSel === "day", pick("day"));
			this.radio(group, "month", `The ${nth.n === -1 ? "last" : ordinal(nth.n)} ${weekdayName(nth.weekday)}`, this.monthSel === "nth", pick("nth"));
			this.radio(group, "month", t("repeat.lastDay"), this.monthSel === "last", pick("last"));
		}

		this.preview = el.createDiv({ cls: "tdt-repeat-preview" });
		const footer = el.createDiv({ cls: "tdt-modal-footer" });
		const right = footer.createDiv({ cls: "tdt-footer-right" });
		right.createEl("button", { text: t("task.cancel"), type: "button" }).addEventListener("click", () => this.close());
		this.saveBtn = right.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		this.saveBtn.addEventListener("click", () => {
			this.onSave(ruleToText(this.current()));
			this.close();
		});
		this.update();
	}

	private preview!: HTMLElement;
	private saveBtn!: HTMLButtonElement;

	private update(): void {
		const text = ruleToText(this.current());
		const next = nextLabel(text, this.anchor);
		this.preview.empty();
		this.preview.createSpan({ cls: "tdt-repeat-rule", text });
		if (next) this.preview.createSpan({ text: ` · ${t("repeat.next", next)}` });
		this.saveBtn.disabled = false;
	}
}

/** Open the "Custom repeat" dialog for a task whose date is `anchor`. */
export function openRepeatDialog(app: App, current: string, anchor: string, onSave: (text: string) => void): void {
	new RepeatDialog(app, current, anchor, onSave).open();
}
