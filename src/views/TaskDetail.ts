import { App, Component, FuzzySuggestModal, Modal, setIcon } from "obsidian";
import { parseYmd } from "../dates";
import { locale, t } from "../i18n";
import { renderInline, titleNoteLink } from "../inline";
import type ObdoistPlugin from "../main";
import type { ChildLine, Priority, Task } from "../model";
import { blockerNames, dateClass, dateLabel } from "./TaskRow";

class TaskPicker extends FuzzySuggestModal<Task> {
	constructor(app: App, private items: Task[], private onPick: (t: Task) => void) {
		super(app);
		this.setPlaceholder(t("task.dep.pick"));
	}
	getItems(): Task[] {
		return this.items;
	}
	getItemText(x: Task): string {
		return `${x.title}${x.project ? `  ·  ${x.project}` : ""}`;
	}
	onChooseItem(x: Task): void {
		this.onPick(x);
	}
}

function formatTs(ts: string | undefined): string {
	if (!ts) return "";
	try {
		if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return new Intl.DateTimeFormat(locale(), { dateStyle: "medium" }).format(parseYmd(ts));
		return new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(ts));
	} catch {
		return ts;
	}
}

export class TaskDetailModal extends Modal {
	private dirty = false;
	private comp = new Component();
	private ref: ReturnType<ObdoistPlugin["index"]["on"]> | null = null;

	constructor(app: App, private plugin: ObdoistPlugin, private task: Task) {
		super(app);
	}

	private get ed() {
		return this.plugin.editor;
	}

	private resolve(): Task | undefined {
		const all = this.plugin.index.all;
		const byKey = all.find((x) => x.key === this.task.key);
		if (byKey && byKey.titleRaw === this.task.titleRaw) return byKey;
		// the line may have shifted or the title was edited by us/others
		const sameTitle = all.filter((x) => x.path === this.task.path && x.titleRaw === this.task.titleRaw);
		if (sameTitle.length) return sameTitle.reduce((a, b) => (Math.abs(a.line - this.task.line) <= Math.abs(b.line - this.task.line) ? a : b));
		return byKey;
	}

	onOpen(): void {
		this.comp.load();
		this.modalEl.addClass("tdt-modal", "tdt-detail");
		this.ref = this.plugin.index.on("changed", () => {
			if (this.dirty) return;
			const next = this.resolve();
			if (!next) {
				this.close();
				return;
			}
			this.task = next;
			this.render();
		});
		this.render();
	}

	onClose(): void {
		if (this.ref) this.plugin.index.offref(this.ref);
		this.comp.unload();
		this.contentEl.empty();
	}

	/** Run an edit; keeps `dirty` off so the index refresh re-renders afterwards. */
	private async op(fn: () => Promise<unknown>): Promise<void> {
		this.dirty = false;
		await this.ed.run(fn);
	}

	private render(): void {
		const task = this.task;
		const el = this.contentEl;
		const scroll = el.scrollTop;
		el.empty();

		// ---------------------------------------------------------- title
		const head = el.createDiv({ cls: "tdt-detail-head" });
		const lockedMain = task.isBlocked && !task.done;
		const check = head.createEl("button", {
			cls: `tdt-check p${task.priority}${task.done ? " is-done" : ""}${lockedMain ? " is-blocked" : ""}`,
			attr: { "aria-disabled": String(lockedMain), ...(lockedMain ? { "aria-label": `${t("task.blocked")}: ${blockerNames(task)}` } : {}) },
			type: "button",
		});
		setIcon(check.createSpan({ cls: "tdt-check-mark" }), "check");
		check.addEventListener("click", () => void this.op(() => this.ed.toggle(task)));
		const title = head.createEl("input", { cls: "tdt-detail-title", type: "text", value: task.titleRaw });
		title.addEventListener("input", () => (this.dirty = true));
		title.addEventListener("change", () => {
			const v = title.value.trim();
			if (v && v !== task.titleRaw) void this.op(() => this.ed.update(task, { title: v }));
			else this.dirty = false;
		});
		title.addEventListener("keydown", (e) => {
			if (e.key === "Enter") title.blur();
		});

		const link = titleNoteLink(task.titleRaw);
		if (link) {
			const row = el.createDiv({ cls: "tdt-detail-link" });
			const btn = row.createEl("button", { type: "button" });
			setIcon(btn.createSpan({ cls: "tdt-ico" }), "file-text");
			btn.createSpan({ text: `${t("task.openNote")} · ${link}` });
			btn.addEventListener("click", () => {
				void this.app.workspace.openLinkText(link, task.path, false);
				this.close();
			});
		}

		// --------------------------------------------------------- fields
		const fields = el.createDiv({ cls: "tdt-fields" });
		const field = (label: string) => {
			const f = fields.createDiv({ cls: "tdt-field" });
			f.createEl("label", { text: label });
			return f;
		};
		const date = field(t("task.date")).createEl("input", { type: "date", value: task.due ?? task.scheduled ?? "" });
		date.addEventListener("change", () => void this.op(() => this.ed.update(task, { due: date.value || null, ...(date.value ? {} : { scheduled: null }) })));
		const time = field(t("task.time")).createEl("input", { type: "time", value: task.time ?? "" });
		time.addEventListener("change", () => void this.op(() => this.ed.update(task, { time: time.value || null })));
		const prio = field(t("task.priority")).createEl("select", { cls: "dropdown" });
		for (const p of [1, 2, 3, 4]) prio.createEl("option", { value: String(p), text: t(`p${p}`) });
		prio.value = String(task.priority);
		prio.addEventListener("change", () => void this.op(() => this.ed.update(task, { priority: Number(prio.value) as Priority })));
		const proj = field(t("task.project")).createEl("select", { cls: "dropdown" });
		proj.createEl("option", { value: "", text: t("task.inbox") });
		const names = this.plugin.index.projectNames();
		if (task.project && !names.includes(task.project)) names.push(task.project);
		for (const n of names) proj.createEl("option", { value: n, text: n });
		proj.value = task.project ?? "";
		proj.addEventListener("change", () => {
			void this.op(async () => {
				await this.ed.moveTask(task, proj.value || undefined);
				this.close();
			});
		});
		const rec = field(t("task.recurrence")).createEl("input", { type: "text", value: task.recurrence ?? "", attr: { placeholder: t("task.recurrence.ph") } });
		rec.addEventListener("input", () => (this.dirty = true));
		rec.addEventListener("change", () => void this.op(() => this.ed.update(task, { recurrence: rec.value.trim() || null })));
		const labels = field(t("task.labels")).createEl("input", { type: "text", value: task.labels.map((l) => `#${l}`).join(" "), attr: { placeholder: "#label" } });
		labels.addEventListener("input", () => (this.dirty = true));
		labels.addEventListener("change", () => {
			const ls = labels.value.split(/[\s,]+/).map((x) => x.replace(/^#/, "")).filter(Boolean);
			void this.op(() => this.ed.setLabels(task, ls));
		});

		// ---------------------------------------------------- description
		const descWrap = el.createDiv({ cls: "tdt-section" });
		const desc = descWrap.createEl("textarea", { cls: "tdt-detail-desc", attr: { placeholder: t("task.desc.ph"), rows: "3" } });
		desc.value = task.description.join("\n");
		const grow = () => {
			desc.style.height = "auto";
			desc.style.height = `${Math.min(desc.scrollHeight, 280)}px`;
		};
		desc.addEventListener("input", () => {
			this.dirty = true;
			grow();
		});
		desc.addEventListener("change", () => void this.op(() => this.ed.setDescription(task, desc.value)));
		setTimeout(grow, 0);

		// -------------------------------------------------------- subtasks
		const subSec = el.createDiv({ cls: "tdt-section" });
		subSec.createDiv({ cls: "tdt-section-title", text: `${t("task.subtasks")}${task.subtasks.length ? ` (${task.subtasks.filter((s) => s.done).length}/${task.subtasks.length})` : ""}` });
		for (const s of task.subtasks) {
			const r = subSec.createDiv({ cls: `tdt-sub${s.done ? " is-done" : ""}` });
			const lockedSub = s.isBlocked && !s.done;
			const c = r.createEl("button", {
				cls: `tdt-check p${s.priority}${s.done ? " is-done" : ""}${lockedSub ? " is-blocked" : ""}`,
				attr: { "aria-disabled": String(lockedSub), ...(lockedSub ? { "aria-label": `${t("task.blocked")}: ${blockerNames(s)}` } : {}) },
				type: "button",
			});
			setIcon(c.createSpan({ cls: "tdt-check-mark" }), "check");
			c.addEventListener("click", () => void this.op(() => this.ed.toggle(s)));
			const tt = r.createDiv({ cls: "tdt-sub-title" });
			renderInline(tt, s.title, this.app, s.path, this.comp);
			const d = s.due ?? s.scheduled;
			if (d) r.createSpan({ cls: `tdt-chip tdt-date ${s.done ? "" : dateClass(d, localToday())}`, text: dateLabel(d, localToday()) });
			r.addEventListener("click", (e) => {
				if (e.target === c || c.contains(e.target as Node)) return;
				this.task = s;
				this.render();
			});
		}
		const addSub = subSec.createEl("input", { cls: "tdt-inline-input", type: "text", attr: { placeholder: t("task.addSub") } });
		addSub.addEventListener("keydown", (e) => {
			if (e.key !== "Enter" || e.isComposing || !addSub.value.trim()) return;
			const v = addSub.value.trim();
			addSub.value = "";
			void this.op(() => this.ed.addTask({ title: v, parent: task }));
		});

		// ---------------------------------------------------- dependencies
		const depSec = el.createDiv({ cls: "tdt-section" });
		depSec.createDiv({ cls: "tdt-section-title", text: t("task.blockedBy") });
		for (const b of task.blockers) this.depRow(depSec, b, () => void this.op(() => this.ed.removeDependency(task, b.id!)));
		for (const id of task.missingDeps) {
			const r = depSec.createDiv({ cls: "tdt-dep is-missing" });
			setIcon(r.createSpan({ cls: "tdt-ico" }), "alert-triangle");
			r.createSpan({ cls: "tdt-dep-title", text: `${t("task.dep.missing")}: ${id}` });
			const x = r.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.dep.remove"), type: "button" } });
			setIcon(x, "x");
			x.addEventListener("click", () => void this.op(() => this.ed.removeDependency(task, id)));
		}
		const addDep = depSec.createEl("button", { cls: "tdt-link-btn", type: "button" });
		setIcon(addDep.createSpan({ cls: "tdt-ico" }), "plus");
		addDep.createSpan({ text: t("task.dep.add") });
		addDep.addEventListener("click", () => {
			const items = this.plugin.index.all.filter((x) => !x.done && x !== task && !task.blockers.includes(x));
			new TaskPicker(this.app, items, (picked) => void this.op(() => this.ed.addDependency(task, picked))).open();
		});
		if (task.blocks.length) {
			depSec.createDiv({ cls: "tdt-section-title", text: t("task.blocks") });
			for (const b of task.blocks) this.depRow(depSec, b, () => void this.op(() => this.ed.removeDependency(b, task.id!)));
		}

		// -------------------------------------------------------- comments
		const comSec = el.createDiv({ cls: "tdt-section" });
		comSec.createDiv({ cls: "tdt-section-title", text: `${t("task.comments")}${task.comments.length ? ` (${task.comments.length})` : ""}` });
		for (const c of task.comments) this.commentRow(comSec, task, c);
		const newC = comSec.createEl("textarea", { cls: "tdt-detail-desc", attr: { placeholder: t("task.comment.ph"), rows: "2" } });
		newC.addEventListener("input", () => (this.dirty = newC.value.length > 0));
		const addC = comSec.createEl("button", { cls: "mod-cta", text: t("task.comment.add"), type: "button" });
		const submit = () => {
			const v = newC.value.trim();
			if (!v) return;
			newC.value = "";
			void this.op(() => this.ed.addComment(task, v));
		};
		addC.addEventListener("click", submit);
		newC.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				submit();
			}
		});

		// ---------------------------------------------------------- footer
		const footer = el.createDiv({ cls: "tdt-modal-footer" });
		const src = footer.createEl("button", { cls: "tdt-link-btn", type: "button" });
		setIcon(src.createSpan({ cls: "tdt-ico" }), "file-text");
		src.createSpan({ text: task.path });
		src.addEventListener("click", () => {
			void this.app.workspace.openLinkText(task.path, "", false);
			this.close();
		});
		const del = footer.createEl("button", { cls: "mod-warning", text: t("task.delete"), type: "button" });
		del.addEventListener("click", () => {
			if (!window.confirm(t("task.delete.confirm"))) return;
			void this.op(async () => {
				await this.ed.delete(task);
				this.close();
			});
		});
		el.scrollTop = scroll;
	}

	private depRow(parent: HTMLElement, task: Task, onRemove: () => void): void {
		const r = parent.createDiv({ cls: `tdt-dep${task.done ? " is-done" : ""}` });
		setIcon(r.createSpan({ cls: "tdt-ico" }), task.done ? "check-circle-2" : "circle");
		const title = r.createDiv({ cls: "tdt-dep-title" });
		renderInline(title, task.title, this.app, task.path, this.comp);
		if (task.project) r.createSpan({ cls: "tdt-chip", text: task.project });
		title.addEventListener("click", () => {
			this.task = task;
			this.render();
		});
		const x = r.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.dep.remove"), type: "button" } });
		setIcon(x, "x");
		x.addEventListener("click", onRemove);
	}

	private commentRow(parent: HTMLElement, task: Task, c: ChildLine): void {
		const r = parent.createDiv({ cls: "tdt-comment" });
		const meta = r.createDiv({ cls: "tdt-comment-meta" });
		meta.createSpan({ text: formatTs(c.ts) });
		const actions = meta.createSpan({ cls: "tdt-comment-actions" });
		const edit = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.edit"), type: "button" } });
		setIcon(edit, "pencil");
		const del = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.delete"), type: "button" } });
		setIcon(del, "trash-2");
		const body = r.createDiv({ cls: "tdt-comment-body" });
		renderInline(body, c.text, this.app, task.path, this.comp);
		edit.addEventListener("click", () => {
			body.empty();
			this.dirty = true;
			const ta = body.createEl("textarea", { cls: "tdt-detail-desc", attr: { rows: "2" } });
			ta.value = c.text;
			ta.focus();
			const save = () => {
				void this.op(() => this.ed.editComment(task, c, ta.value));
			};
			ta.addEventListener("blur", save);
			ta.addEventListener("keydown", (e) => {
				if (e.key === "Enter" && !e.shiftKey) {
					e.preventDefault();
					ta.blur();
				} else if (e.key === "Escape") {
					e.stopPropagation();
					this.dirty = false;
					ta.removeEventListener("blur", save);
					this.render();
				}
			});
		});
		del.addEventListener("click", () => void this.op(() => this.ed.deleteComment(task, c)));
	}
}

function localToday(): string {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
