import { Modal } from "obsidian";
import { today } from "../dates";
import { genId } from "../deps";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import type { CustomFilter } from "../model";
import { compileFilter } from "../query";
import { fitModalToViewport } from "./viewport";
import { attachTagSuggest } from "./TagSuggest";

export const FILTER_COLORS = ["", "p1", "p2", "p3", "gray"] as const;

/** Terms offered as one-click chips (inserted at the caret). */
const CHIPS: { text: string; label?: () => string; op?: boolean }[] = [
	{ text: "today", label: () => t("chip.today") },
	{ text: "tomorrow", label: () => t("chip.tomorrow") },
	{ text: "overdue", label: () => t("chip.overdue") },
	{ text: "7 days", label: () => t("chip.days") },
	{ text: "no date", label: () => t("chip.nodate") },
	{ text: "with deadline", label: () => t("chip.deadline") },
	{ text: "overdue deadline", label: () => t("chip.overdueDeadline") },
	{ text: "p1" },
	{ text: "p2" },
	{ text: "#", label: () => t("chip.label") },
	{ text: "/", label: () => t("chip.project") },
	{ text: "in progress", label: () => t("chip.inProgress") },
	{ text: "blocked", label: () => t("chip.blocked") },
	{ text: "assigned", label: () => t("chip.assigned") },
	{ text: "unassigned", label: () => t("chip.unassigned") },
	{ text: "no goal", label: () => t("chip.nogoal") },
	{ text: "goal:", label: () => t("chip.goal") },
	{ text: "recurring", label: () => t("chip.recurring") },
	{ text: "time", label: () => t("chip.time") },
	{ text: "completed", label: () => t("chip.completed") },
	{ text: "cancelled", label: () => t("chip.cancelled") },
	{ text: "&", op: true },
	{ text: "|", op: true },
	{ text: "!", op: true },
	{ text: "(", op: true },
	{ text: ")", op: true },
];

/** Create or edit a custom filter. */
export class FilterDialog extends Modal {
	private nameEl!: HTMLInputElement;
	private queryEl!: HTMLTextAreaElement;
	private statusEl!: HTMLElement;
	private saveBtn!: HTMLButtonElement;
	private sidebarEl!: HTMLInputElement;
	private color = "";

	constructor(private plugin: ObdoistPlugin, private existing?: CustomFilter) {
		super(plugin.app);
		this.color = existing?.color ?? "";
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-filter-dialog");
		this.unfit = fitModalToViewport(this);
		const el = this.contentEl;
		el.createEl("h3", { text: this.existing ? t("filter.edit") : t("filter.new") });

		const f1 = el.createDiv({ cls: "tdt-field" });
		f1.createEl("label", { text: t("filter.name") });
		this.nameEl = f1.createEl("input", { type: "text", value: this.existing?.name ?? "", attr: { placeholder: t("filter.name.ph") } });

		const f2 = el.createDiv({ cls: "tdt-field" });
		f2.createEl("label", { text: t("filter.query") });
		this.queryEl = f2.createEl("textarea", {
			cls: "tdt-query-input",
			attr: { rows: "3", placeholder: t("filter.query.ph"), spellcheck: "false", autocapitalize: "off", autocorrect: "off" },
		});
		this.queryEl.value = this.existing?.query ?? "";
		attachTagSuggest(this.plugin, this.queryEl, true);
		this.statusEl = f2.createDiv({ cls: "tdt-query-status" });

		const chips = el.createDiv({ cls: "tdt-query-chips" });
		for (const c of CHIPS) {
			const b = chips.createEl("button", { cls: `tdt-query-chip${c.op ? " is-op" : ""}`, text: c.label ? c.label() : c.text, type: "button" });
			b.addEventListener("click", () => this.insert(c.text, !!c.op));
		}

		const help = el.createEl("details", { cls: "tdt-query-help" });
		help.createEl("summary", { text: t("filter.syntax") });
		for (const k of ["dates", "deadline", "prio", "names", "people", "goal", "state", "text", "ops", "examples"]) help.createEl("p", { text: t(`filter.help.${k}`) });

		const f3 = el.createDiv({ cls: "tdt-field" });
		f3.createEl("label", { text: t("filter.color") });
		const palette = f3.createDiv({ cls: "tdt-palette" });
		const paint = () => {
			palette.empty();
			for (const c of FILTER_COLORS) {
				const b = palette.createEl("button", { cls: `tdt-swatch tdt-fcolor-${c || "accent"}`, type: "button", attr: { "aria-label": c || "accent" } });
				if (c === this.color) b.addClass("is-selected");
				b.addEventListener("click", () => {
					this.color = c;
					paint();
				});
			}
		};
		paint();

		const row = el.createDiv({ cls: "tdt-check-row" });
		this.sidebarEl = row.createEl("input", { type: "checkbox", attr: { id: "tdt-filter-sidebar" } });
		this.sidebarEl.checked = this.existing?.sidebar ?? true;
		row.createEl("label", { text: t("filter.sidebar"), attr: { for: "tdt-filter-sidebar" } });

		const footer = el.createDiv({ cls: "tdt-modal-footer" });
		const left = footer.createDiv({ cls: "tdt-footer-left" });
		if (this.existing) {
			const dup = left.createEl("button", { text: t("filter.duplicate"), type: "button" });
			dup.addEventListener("click", () => void this.duplicate());
			const del = left.createEl("button", { cls: "mod-warning", text: t("filter.delete"), type: "button" });
			del.addEventListener("click", () => void this.remove());
		}
		const right = footer.createDiv({ cls: "tdt-footer-right" });
		const cancel = right.createEl("button", { text: t("task.cancel"), type: "button" });
		cancel.addEventListener("click", () => this.close());
		this.saveBtn = right.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		this.saveBtn.addEventListener("click", () => void this.save());

		this.queryEl.addEventListener("input", () => this.validate());
		this.nameEl.addEventListener("input", () => this.validate());
		this.nameEl.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !e.isComposing) {
				e.preventDefault();
				this.queryEl.focus();
			}
		});
		this.queryEl.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				void this.save();
			} else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
				e.preventDefault(); // queries are a single line; Shift+Enter allows a line break
				void this.save();
			}
		});
		this.validate();
		setTimeout(() => (this.existing ? this.queryEl : this.nameEl).focus(), 30);
	}

	private unfit?: () => void;

	onClose(): void {
		this.unfit?.();
		this.contentEl.empty();
	}

	private insert(text: string, op: boolean): void {
		const ta = this.queryEl;
		const s = ta.selectionStart;
		const e = ta.selectionEnd;
		const before = ta.value.slice(0, s);
		const after = ta.value.slice(e);
		const lead = before && !/[\s(!]$/.test(before) && !(text === ")" || (!op && /[#/]$/.test(before))) ? " " : "";
		const ins = lead + text + (op && text !== "(" && text !== "!" && !after.startsWith(" ") ? " " : "");
		ta.value = before + ins + after;
		const caret = (before + ins).length;
		ta.setSelectionRange(caret, caret);
		ta.focus();
		this.validate();
	}

	/** Live validation + match count. Returns true when the filter can be saved. */
	private validate(): boolean {
		const q = this.queryEl.value;
		const status = this.statusEl;
		status.empty();
		status.removeClass("is-error");
		const c = compileFilter(q, today(), { me: this.plugin.settings.me });
		const nameOk = !!this.nameEl.value.trim();
		if (!c.ok) {
			status.addClass("is-error");
			status.createDiv({ text: c.error.message });
			if (q.trim()) {
				const code = status.createEl("code");
				code.appendText(q.slice(0, c.error.pos));
				code.createEl("mark", { text: q.slice(c.error.pos, Math.max(c.error.end, c.error.pos + 1)) || " " });
				code.appendText(q.slice(Math.max(c.error.end, c.error.pos + 1)));
			}
		} else {
			const all = this.plugin.index.activeTasks;
			const n = all.filter((x) => (c.includesDone || !x.done) && c.test(x)).length;
			status.setText(t(n === 1 ? "count.task" : "count.tasks", n));
		}
		this.saveBtn.disabled = !c.ok || !nameOk;
		return c.ok && nameOk;
	}

	private async persist(mutate: (filters: CustomFilter[]) => void): Promise<void> {
		mutate(this.plugin.settings.filters);
		await this.plugin.saveSettings();
		this.plugin.refreshViews();
	}

	private async save(): Promise<void> {
		if (!this.validate()) return;
		const data = {
			name: this.nameEl.value.trim(),
			query: this.queryEl.value.replace(/\s+/g, " ").trim(),
			color: this.color,
			sidebar: this.sidebarEl.checked,
		};
		await this.persist((filters) => {
			const cur = this.existing && filters.find((x) => x.id === this.existing!.id);
			if (cur) Object.assign(cur, data);
			else filters.push({ id: genId(new Set(filters.map((x) => x.id))), ...data });
		});
		this.close();
	}

	private async duplicate(): Promise<void> {
		const src = this.existing!;
		await this.persist((filters) => {
			filters.push({ ...src, id: genId(new Set(filters.map((x) => x.id))), name: `${src.name} ${t("filter.copy")}` });
		});
		this.close();
	}

	private async remove(): Promise<void> {
		if (!window.confirm(t("filter.delete.confirm"))) return;
		const id = this.existing!.id;
		await this.persist((filters) => {
			const i = filters.findIndex((x) => x.id === id);
			if (i >= 0) filters.splice(i, 1);
			delete this.plugin.settings.views[`custom:${id}`];
		});
		this.close();
	}
}
