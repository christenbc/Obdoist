import { App, Modal, Notice, setIcon } from "obsidian";
import { parseNatural } from "./dates";
import { t } from "./i18n";
import type ObdoistPlugin from "./main";
import type { SectionRef } from "./editor";
import { attachLinkSuggest } from "./views/LinkSuggest";
import type { Priority } from "./model";

export interface QuickAddPrefill {
	due?: string;
	time?: string;
	project?: string;
	label?: string;
	parentTitle?: string;
	section?: SectionRef | null;
}

interface Parsed {
	title: string;
	due?: string;
	time?: string;
	priority?: Priority;
	recurrence?: string;
	project?: string;
	labels: string[];
	/** deadline (📅): only set from the dialog field */
	deadline?: string;
}

export function parseQuick(input: string, projects: string[], now = new Date()): Parsed {
	let text = input;
	let priority: Priority | undefined;
	let project: string | undefined;

	text = text.replace(/(^|\s)p([1-4])(?=\s|$)/i, (_, pre, p) => {
		priority = Number(p) as Priority;
		return pre;
	});
	text = text.replace(/(^|\s)\/([^\s/]+)(?=\s|$)/, (all, pre, name: string) => {
		const q = name.toLowerCase();
		const hit = projects.find((p) => p.toLowerCase() === q) ?? projects.find((p) => p.toLowerCase().replace(/\s+/g, "").startsWith(q));
		if (!hit) return all;
		project = hit;
		return pre;
	});
	const nl = parseNatural(text, now);
	const title = nl.text.replace(/\s+/g, " ").trim();
	const labels = [...title.matchAll(/(?:^|\s)#([^\s#.,;:!?'"()[\]{}]+)/gu)].map((m) => m[1]);
	return { title, due: nl.due, time: nl.time, priority, recurrence: nl.recurrence, project, labels };
}

export class QuickAddModal extends Modal {
	private manual: Partial<Parsed> = {};
	private input!: HTMLInputElement;
	private descEl!: HTMLTextAreaElement;
	private chipsEl!: HTMLElement;
	private dueEl!: HTMLInputElement;
	private deadlineEl!: HTMLInputElement;
	private timeEl!: HTMLInputElement;
	private prioEl!: HTMLSelectElement;
	private projEl!: HTMLSelectElement;
	private recEl!: HTMLInputElement;
	private titleLinks?: { busy(): boolean };
	private descLinks?: { busy(): boolean };

	constructor(app: App, private plugin: ObdoistPlugin, private prefill: QuickAddPrefill = {}) {
		super(app);
	}

	private effective(): Parsed {
		const p = parseQuick(this.input?.value ?? "", this.plugin.index.projectNames());
		const m = this.manual;
		return {
			title: p.title,
			due: m.due !== undefined ? m.due || undefined : p.due ?? this.prefill.due,
			deadline: m.deadline || undefined,
			time: m.time !== undefined ? m.time || undefined : p.time ?? this.prefill.time,
			priority: m.priority !== undefined ? m.priority : p.priority,
			recurrence: m.recurrence !== undefined ? m.recurrence || undefined : p.recurrence,
			project: m.project !== undefined ? m.project || undefined : p.project ?? this.prefill.project,
			labels: p.labels,
		};
	}

	onOpen(): void {
		const { contentEl } = this;
		this.modalEl.addClass("tdt-modal", "tdt-quickadd");
		contentEl.empty();

		this.input = contentEl.createEl("input", { cls: "tdt-qa-title", type: "text", attr: { placeholder: t("task.title.ph"), enterkeyhint: "done" } });
		if (this.prefill.label) this.input.value = `#${this.prefill.label} `;
		this.descEl = contentEl.createEl("textarea", { cls: "tdt-qa-desc", attr: { placeholder: t("task.desc.ph"), rows: "2" } });
		this.titleLinks = attachLinkSuggest(this.app, this.input);
		this.descLinks = attachLinkSuggest(this.app, this.descEl);
		this.chipsEl = contentEl.createDiv({ cls: "tdt-qa-chips" });

		const fields = contentEl.createDiv({ cls: "tdt-fields" });
		const field = (label: string) => {
			const f = fields.createDiv({ cls: "tdt-field" });
			f.createEl("label", { text: label });
			return f;
		};
		this.dueEl = field(t("task.date")).createEl("input", { type: "date" });
		this.deadlineEl = field(t("task.deadline")).createEl("input", { type: "date" });
		this.timeEl = field(t("task.time")).createEl("input", { type: "time" });
		this.prioEl = field(t("task.priority")).createEl("select", { cls: "dropdown" });
		for (const p of [1, 2, 3, 4]) this.prioEl.createEl("option", { value: String(p), text: t(`p${p}`) });
		this.projEl = field(t("task.project")).createEl("select", { cls: "dropdown" });
		this.projEl.createEl("option", { value: "", text: t("task.inbox") });
		for (const n of this.plugin.index.projectNames()) this.projEl.createEl("option", { value: n, text: n });
		this.recEl = field(t("task.recurrence")).createEl("input", { type: "text", attr: { placeholder: t("task.recurrence.ph") } });

		this.input.addEventListener("input", () => this.sync());
		this.dueEl.addEventListener("change", () => { this.manual.due = this.dueEl.value; this.sync(); });
		this.deadlineEl.addEventListener("change", () => { this.manual.deadline = this.deadlineEl.value; this.sync(); });
		this.timeEl.addEventListener("change", () => { this.manual.time = this.timeEl.value; this.sync(); });
		this.prioEl.addEventListener("change", () => { this.manual.priority = Number(this.prioEl.value) as Priority; this.sync(); });
		this.projEl.addEventListener("change", () => { this.manual.project = this.projEl.value; this.sync(); });
		this.recEl.addEventListener("change", () => { this.manual.recurrence = this.recEl.value.trim(); this.sync(); });

		const footer = contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const add = footer.createEl("button", { cls: "mod-cta", text: t("addTask"), type: "button" });
		cancel.addEventListener("click", () => this.close());
		add.addEventListener("click", () => void this.submit());
		const onEnter = (e: KeyboardEvent) => {
			if (e.target instanceof HTMLButtonElement) return;
			if (this.titleLinks?.busy() || this.descLinks?.busy()) return; // Enter picks a suggestion
			if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.target !== this.descEl) {
				e.preventDefault();
				void this.submit();
			} else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				void this.submit();
			}
		};
		contentEl.addEventListener("keydown", onEnter);

		this.sync();
		setTimeout(() => this.input.focus(), 30);
	}

	private sync(): void {
		const e = this.effective();
		if (document.activeElement !== this.dueEl) this.dueEl.value = e.due ?? "";
		if (document.activeElement !== this.deadlineEl) this.deadlineEl.value = e.deadline ?? "";
		if (document.activeElement !== this.timeEl) this.timeEl.value = e.time ?? "";
		this.prioEl.value = String(e.priority ?? 4);
		this.projEl.value = e.project ?? "";
		if (document.activeElement !== this.recEl) this.recEl.value = e.recurrence ?? "";

		this.chipsEl.empty();
		const chip = (icon: string, text: string, cls = "") => {
			const c = this.chipsEl.createSpan({ cls: `tdt-chip ${cls}` });
			setIcon(c.createSpan({ cls: "tdt-ico" }), icon);
			c.createSpan({ text });
		};
		if (e.due) chip("calendar", e.due + (e.time ? ` ${e.time}` : ""), "is-today");
		if (e.deadline) chip("target", e.deadline);
		if (e.recurrence) chip("repeat", e.recurrence);
		if (e.priority && e.priority < 4) chip("flag", `P${e.priority}`, `p${e.priority}`);
		if (e.project) chip("folder", e.project);
		for (const l of e.labels) chip("tag", l, "tdt-label");
	}

	private async submit(): Promise<void> {
		const e = this.effective();
		if (!e.title) {
			this.input.focus();
			return;
		}
		const ed = this.plugin.editor;
		const path = await ed.run(() =>
			ed.addTask({
				title: e.title,
				due: e.due,
				deadline: e.deadline,
				time: e.time,
				priority: e.priority,
				recurrence: e.recurrence,
				description: this.descEl.value.trim() || undefined,
				project: e.project,
				section: e.project && e.project === this.prefill.project ? this.prefill.section : undefined,
			}),
		);
		if (path) {
			new Notice(t("task.written", path));
			this.close();
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
