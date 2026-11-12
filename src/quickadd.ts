import { App, Modal, Notice, setIcon } from "obsidian";
import { parseNatural } from "./dates";
import { t } from "./i18n";
import type ObdoistPlugin from "./main";
import type { SectionRef } from "./editor";
import { findMember, type Member } from "./members";
import { attachLinkSuggest } from "./views/LinkSuggest";
import { renderPriorityPicker, type PriorityPicker } from "./views/PriorityPicker";
import { fitModalToViewport } from "./views/viewport";
import { attachRepeatPicker } from "./views/RepeatPicker";
import { attachTagSuggest } from "./views/TagSuggest";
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
	/** member note name (from `+name` or the dialog field) */
	assignee?: string;
}

export function parseQuick(input: string, projects: string[], members: Member[] = [], now = new Date()): Parsed {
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
	// +name assigns to a member (exact or by prefix); an unknown name stays in the title
	let assignee: string | undefined;
	text = text.replace(/(^|\s)\+([^\s+]+)(?=\s|$)/, (all, pre, name: string) => {
		const m = findMember(members, name);
		if (!m) return all;
		assignee = m.note;
		return pre;
	});
	const nl = parseNatural(text, now);
	const title = nl.text.replace(/\s+/g, " ").trim();
	const labels = [...title.matchAll(/(?:^|\s)#([^\s#.,;:!?'"()[\]{}]+)/gu)].map((m) => m[1]);
	return { title, due: nl.due, time: nl.time, priority, recurrence: nl.recurrence, project, labels, assignee };
}

export class QuickAddModal extends Modal {
	private manual: Partial<Parsed> = {};
	private input!: HTMLInputElement;
	private descEl!: HTMLTextAreaElement;
	private chipsEl!: HTMLElement;
	private dueEl!: HTMLInputElement;
	private repeat?: { refresh(): void };
	private deadlineEl!: HTMLInputElement;
	private timeEl!: HTMLInputElement;
	private prio!: PriorityPicker;
	private projEl!: HTMLSelectElement;
	private recEl!: HTMLInputElement;
	private assigneeEl?: HTMLSelectElement;
	private titleLinks?: { busy(): boolean };
	private titleTags?: { busy(): boolean };
	private descLinks?: { busy(): boolean };

	constructor(app: App, private plugin: ObdoistPlugin, private prefill: QuickAddPrefill = {}) {
		super(app);
	}

	private effective(): Parsed {
		const p = parseQuick(this.input?.value ?? "", this.plugin.index.projectNames(), this.plugin.index.members);
		const m = this.manual;
		return {
			title: p.title,
			due: m.due !== undefined ? m.due || undefined : p.due ?? this.prefill.due,
			deadline: m.deadline || undefined,
			time: m.time !== undefined ? m.time || undefined : p.time ?? this.prefill.time,
			priority: m.priority !== undefined ? m.priority : p.priority,
			recurrence: m.recurrence !== undefined ? m.recurrence || undefined : p.recurrence,
			project: m.project !== undefined ? m.project || undefined : p.project ?? this.prefill.project,
			assignee: m.assignee !== undefined ? m.assignee || undefined : p.assignee,
			labels: p.labels,
		};
	}

	onOpen(): void {
		const { contentEl } = this;
		this.modalEl.addClass("tdt-modal", "tdt-quickadd");
		this.unfit = fitModalToViewport(this);
		contentEl.empty();

		this.input = contentEl.createEl("input", { cls: "tdt-qa-title", type: "text", attr: { placeholder: t("task.title.ph"), enterkeyhint: "done" } });
		if (this.prefill.label) this.input.value = `#${this.prefill.label} `;
		this.descEl = contentEl.createEl("textarea", { cls: "tdt-qa-desc", attr: { placeholder: t("task.desc.ph"), rows: "2" } });
		this.titleLinks = attachLinkSuggest(this.app, this.input);
		this.titleTags = attachTagSuggest(this.plugin, this.input, true);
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
		this.prio = renderPriorityPicker(field(t("task.priority")), 4, (p) => {
			this.manual.priority = p as Priority;
			this.sync();
		});
		this.projEl = field(t("task.project")).createEl("select", { cls: "dropdown" });
		this.projEl.createEl("option", { value: "", text: t("task.inbox") });
		for (const n of this.plugin.index.projectNames()) this.projEl.createEl("option", { value: n, text: n });
		const people = this.plugin.index.members;
		if (people.length) {
			this.assigneeEl = field(t("layout.assignee")).createEl("select", { cls: "dropdown" });
			this.assigneeEl.createEl("option", { value: "", text: t("assignee.none") });
			for (const m of people) this.assigneeEl.createEl("option", { value: m.note, text: m.name });
		}
		this.recEl = field(t("task.recurrence")).createEl("input", { type: "text", attr: { placeholder: t("task.recurrence.ph") } });

		this.input.addEventListener("input", () => this.sync());
		this.dueEl.addEventListener("change", () => { this.manual.due = this.dueEl.value; this.sync(); });
		this.deadlineEl.addEventListener("change", () => { this.manual.deadline = this.deadlineEl.value; this.sync(); });
		this.timeEl.addEventListener("change", () => { this.manual.time = this.timeEl.value; this.sync(); });
		this.projEl.addEventListener("change", () => { this.manual.project = this.projEl.value; this.sync(); });
		this.assigneeEl?.addEventListener("change", () => { this.manual.assignee = this.assigneeEl!.value; this.sync(); });
		this.recEl.addEventListener("change", () => { this.manual.recurrence = this.recEl.value.trim(); this.sync(); });
		this.repeat = attachRepeatPicker(this.plugin, this.recEl, () => this.dueEl.value || undefined);

		const footer = contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const add = footer.createEl("button", { cls: "mod-cta", text: t("addTask"), type: "button" });
		cancel.addEventListener("click", () => this.close());
		add.addEventListener("click", () => void this.submit());
		const onEnter = (e: KeyboardEvent) => {
			if (e.target instanceof HTMLButtonElement) return;
			if (this.titleLinks?.busy() || this.titleTags?.busy() || this.descLinks?.busy()) return; // Enter picks a suggestion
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
		this.prio.set(e.priority ?? 4);
		this.projEl.value = e.project ?? "";
		if (this.assigneeEl) this.assigneeEl.value = e.assignee ? (this.plugin.index.memberByName(e.assignee)?.note ?? "") : "";
		if (document.activeElement !== this.recEl) {
			this.recEl.value = e.recurrence ?? "";
			this.repeat?.refresh();
		}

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
		if (e.assignee) chip("user", this.plugin.index.memberByName(e.assignee)?.name ?? e.assignee);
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
				assignee: e.assignee,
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

	private unfit?: () => void;

	onClose(): void {
		this.unfit?.();
		this.contentEl.empty();
	}
}
