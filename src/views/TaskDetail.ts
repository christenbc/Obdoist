import { App, Component, FuzzySuggestModal, Modal, Notice, setIcon } from "obsidian";
import type { LinePatch } from "../codec";
import { parseYmd } from "../dates";
import { wouldCycle } from "../deps";
import type { DetailEdits } from "../editor";
import { locale, t } from "../i18n";
import { renderInline, titleNoteLink } from "../inline";
import type ObdoistPlugin from "../main";
import { memberKey } from "../members";
import type { ChildLine, Priority, Task } from "../model";
import { detailDatePatch, taskDate, taskDeadline } from "../taskdates";
import { renderAvatar } from "./Avatar";
import { attachLinkSuggest } from "./LinkSuggest";
import { renderPriorityPicker } from "./PriorityPicker";
import { attachRepeatPicker } from "./RepeatPicker";
import { attachTagSuggest } from "./TagSuggest";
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

/** Editable fields of the dialog: held as a draft until the user presses Save. */
interface Draft {
	title: string;
	date: string;
	deadline: string;
	time: string;
	priority: Priority;
	assignee: string;
	project: string;
	recurrence: string;
	labels: string;
	description: string;
}

const DRAFT_KEYS: (keyof Draft)[] = ["title", "date", "deadline", "time", "priority", "assignee", "project", "recurrence", "labels", "description"];

function snapshot(task: Task): Draft {
	return {
		title: task.title,
		date: taskDate(task) ?? "",
		deadline: taskDeadline(task) ?? "",
		time: task.time ?? "",
		priority: task.priority,
		assignee: task.assignee ?? "",
		project: task.project ?? "",
		recurrence: task.recurrence ?? "",
		labels: task.labels.map((l) => `#${l}`).join(" "),
		description: task.description.join("\n"),
	};
}

const parseLabels = (s: string) =>
	s
		.split(/[\s,]+/)
		.map((x) => x.replace(/^#/, ""))
		.filter(Boolean);

/** Stable signature of a dependency list, to tell whether it was edited. */
const depSig = (blockers: Task[], missing: string[]) =>
	[...blockers.map((b) => b.id ?? b.key), ...missing].sort().join("|");

/**
 * Nothing in this dialog is written until Save: fields, description, completion,
 * sub-tasks, dependencies and comments all live in a draft that Save applies in
 * one write and Cancel (or closing) discards. Only "Delete task" acts at once.
 */
export class TaskDetailModal extends Modal {
	private base!: Draft;
	private draft!: Draft;
	// -- pending, not yet written
	private pendingComments: { text: string; author: string }[] = [];
	private commentEdits = new Map<string, string>(); // exact comment line -> new text
	private commentDeletes = new Set<string>(); // exact comment line
	private newSubtasks: string[] = [];
	private subtaskToggles = new Set<string>(); // exact sub-task line
	private doneToggled = false;
	private blockers: Task[] = [];
	private missing: string[] = [];
	private depBase = "";

	private saveBtn?: HTMLButtonElement;
	private pendingRender = false;
	private discarding = false;
	private focusAfter?: "subtask" | "comment";
	/** author of the next comment (member note name, "" = nobody); starts as "me" */
	private commentAuthor: string | undefined;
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
		// the line may have shifted or the title was edited by someone else
		const sameTitle = all.filter((x) => x.path === this.task.path && x.titleRaw === this.task.titleRaw);
		if (sameTitle.length) return sameTitle.reduce((a, b) => (Math.abs(a.line - this.task.line) <= Math.abs(b.line - this.task.line) ? a : b));
		return byKey;
	}

	/** Start a clean draft for `task`. */
	private resetDraft(task: Task): void {
		this.task = task;
		this.base = snapshot(task);
		this.draft = { ...this.base };
		this.pendingComments = [];
		this.commentEdits.clear();
		this.commentDeletes.clear();
		this.newSubtasks = [];
		this.subtaskToggles.clear();
		this.doneToggled = false;
		this.blockers = [...task.blockers];
		this.missing = [...task.missingDeps];
		this.depBase = depSig(task.blockers, task.missingDeps);
	}

	onOpen(): void {
		this.comp.load();
		this.modalEl.addClass("tdt-modal", "tdt-detail");
		this.resetDraft(this.task);
		this.ref = this.plugin.index.on("changed", () => {
			const next = this.resolve();
			if (!next) {
				this.discarding = true;
				this.close();
				return;
			}
			this.task = next;
			// fold in outside changes to what the user has not touched
			const fresh = snapshot(next);
			for (const k of DRAFT_KEYS) if (this.draft[k] === this.base[k]) (this.draft[k] as Draft[typeof k]) = fresh[k];
			this.base = fresh;
			if (!this.depDirty()) {
				this.blockers = [...next.blockers];
				this.missing = [...next.missingDeps];
				this.depBase = depSig(next.blockers, next.missingDeps);
			}
			this.updateButtons();
			// never re-render under the cursor
			if (this.isTyping()) {
				this.pendingRender = true;
				return;
			}
			this.render();
		});
		this.contentEl.addEventListener("focusout", () => {
			setTimeout(() => {
				if (this.pendingRender && !this.isTyping()) {
					this.pendingRender = false;
					this.render();
				}
			}, 0);
		});
		this.contentEl.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.defaultPrevented) {
				e.preventDefault();
				void this.save();
			}
		});
		this.render();
	}

	onClose(): void {
		if (this.ref) this.plugin.index.offref(this.ref);
		this.comp.unload();
		this.contentEl.empty();
	}

	/** Closing with unsaved edits (X, Escape, click outside) asks first. */
	close(): void {
		if (!this.discarding && this.isDirty() && !window.confirm(t("detail.discard.confirm"))) return;
		super.close();
	}

	private depDirty(): boolean {
		return depSig(this.blockers, this.missing) !== this.depBase;
	}

	private isDirty(): boolean {
		return (
			DRAFT_KEYS.some((k) => this.draft[k] !== this.base[k]) ||
			this.doneToggled ||
			this.pendingComments.length > 0 ||
			this.commentEdits.size > 0 ||
			this.commentDeletes.size > 0 ||
			this.newSubtasks.length > 0 ||
			this.subtaskToggles.size > 0 ||
			this.depDirty()
		);
	}

	private isTyping(): boolean {
		const a = document.activeElement;
		return !!a && this.contentEl.contains(a) && (a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && a.type === "text"));
	}

	private updateButtons(): void {
		if (this.saveBtn) this.saveBtn.disabled = !this.isDirty() || !this.draft.title.trim();
	}

	/** Open another task inside the dialog, keeping the user from losing a draft by accident. */
	private switchTo(task: Task): void {
		if (this.isDirty() && !window.confirm(t("detail.discard.confirm"))) return;
		this.resetDraft(task);
		this.render();
	}

	private async save(): Promise<void> {
		const d = this.draft;
		const b = this.base;
		if (!this.isDirty() || !d.title.trim()) return;
		const patch: LinePatch = {};
		const labelsChanged = d.labels !== b.labels;
		if (d.title !== b.title) patch.title = d.title.trim();
		// the title field holds the text without #tags: re-attach the tags whenever it changes
		if (labelsChanged || d.title !== b.title) patch.labels = parseLabels(d.labels);
		Object.assign(patch, detailDatePatch(this.task, d, b));
		if (d.time !== b.time) patch.time = d.time || null;
		if (d.priority !== b.priority) patch.priority = d.priority;
		if (d.assignee !== b.assignee) patch.assignee = d.assignee || null;
		if (d.recurrence.trim() !== b.recurrence) patch.recurrence = d.recurrence.trim() || null;
		const edits: DetailEdits = {
			patch,
			description: d.description !== b.description ? d.description : undefined,
			project: d.project !== b.project ? d.project || null : undefined,
			commentAdds: this.pendingComments.map((c) => ({ text: c.text, author: c.author || undefined })),
			commentEdits: [...this.commentEdits].map(([raw, text]) => ({ raw, text })),
			commentDeletes: [...this.commentDeletes],
			newSubtasks: [...this.newSubtasks],
			subtaskToggles: [...this.subtaskToggles],
			toggleDone: this.doneToggled || undefined,
			blockers: this.depDirty() ? { tasks: this.blockers, missing: this.missing } : undefined,
		};
		const ok = await this.ed.run(async () => {
			await this.ed.saveDetails(this.task, edits);
			return true;
		});
		if (ok) {
			this.discarding = true;
			this.close();
		}
	}

	/** Redraw after a change to the draft (the dialog holds no state in the DOM). */
	private refresh(focus?: "subtask" | "comment"): void {
		this.focusAfter = focus;
		this.updateButtons();
		this.render();
	}

	private render(): void {
		const task = this.task;
		const el = this.contentEl;
		const scroll = el.scrollTop;
		el.empty();
		const d = this.draft;
		const openBlockers = this.blockers.filter((b) => !b.done);
		const effectivelyDone = task.done !== this.doneToggled;
		let focusTarget: HTMLElement | undefined;

		// ---------------------------------------------------------- title
		const head = el.createDiv({ cls: "tdt-detail-head" });
		const lockedMain = !effectivelyDone && openBlockers.length > 0;
		const check = head.createEl("button", {
			cls: `tdt-check p${d.priority}${effectivelyDone ? " is-done" : ""}${lockedMain ? " is-blocked" : ""}`,
			attr: { "aria-disabled": String(lockedMain), ...(lockedMain ? { "aria-label": `${t("task.blocked")}: ${blockerNames({ blockers: this.blockers } as Task)}` } : {}) },
			type: "button",
		});
		setIcon(check.createSpan({ cls: "tdt-check-mark" }), "check");
		check.addEventListener("click", () => {
			if (lockedMain) {
				new Notice(t("task.completeBlocked"));
				return;
			}
			this.doneToggled = !this.doneToggled;
			this.refresh();
		});
		const title = head.createEl("input", { cls: "tdt-detail-title", type: "text", value: d.title });
		title.addEventListener("input", () => {
			d.title = title.value;
			this.updateButtons();
		});
		const titleLinks = attachLinkSuggest(this.app, title, task.path);
		title.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !e.isComposing && !titleLinks.busy()) {
				e.preventDefault();
				void this.save();
			}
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
		const date = field(t("task.date")).createEl("input", { type: "date", value: d.date });
		date.addEventListener("input", () => {
			d.date = date.value;
			this.updateButtons();
		});
		const deadline = field(t("task.deadline")).createEl("input", { type: "date", value: d.deadline });
		deadline.addEventListener("input", () => {
			d.deadline = deadline.value;
			this.updateButtons();
		});
		const time = field(t("task.time")).createEl("input", { type: "time", value: d.time });
		time.addEventListener("input", () => {
			d.time = time.value;
			this.updateButtons();
		});
		renderPriorityPicker(field(t("task.priority")), d.priority, (p) => {
			d.priority = p as Priority;
			this.updateButtons();
		});
		const members = this.plugin.index.members;
		if (members.length || d.assignee) {
			const who = field(t("layout.assignee")).createEl("select", { cls: "dropdown" });
			who.createEl("option", { value: "", text: t("assignee.none") });
			for (const m of members) who.createEl("option", { value: m.note, text: m.name });
			const known = d.assignee ? this.plugin.index.memberByName(d.assignee) : undefined;
			if (d.assignee && !known) who.createEl("option", { value: d.assignee, text: d.assignee }); // not a member (any more)
			who.value = known?.note ?? d.assignee;
			who.addEventListener("change", () => {
				d.assignee = who.value;
				this.updateButtons();
			});
		}
		const proj = field(t("task.project")).createEl("select", { cls: "dropdown" });
		proj.createEl("option", { value: "", text: t("task.inbox") });
		const names = this.plugin.index.projectNames();
		if (task.project && !names.includes(task.project)) names.push(task.project);
		for (const n of names) proj.createEl("option", { value: n, text: n });
		proj.value = d.project;
		proj.addEventListener("change", () => {
			d.project = proj.value;
			this.updateButtons();
		});
		const rec = field(t("task.recurrence")).createEl("input", { type: "text", value: d.recurrence, attr: { placeholder: t("task.recurrence.ph") } });
		rec.addEventListener("input", () => {
			d.recurrence = rec.value;
			this.updateButtons();
		});
		attachRepeatPicker(this.plugin, rec, () => d.date || d.deadline || undefined);
		const labels = field(t("task.labels")).createEl("input", { type: "text", value: d.labels, attr: { placeholder: "#label" } });
		attachTagSuggest(this.plugin, labels, false);
		labels.addEventListener("input", () => {
			d.labels = labels.value;
			this.updateButtons();
		});

		// ---------------------------------------------------- description
		const descWrap = el.createDiv({ cls: "tdt-section" });
		const desc = descWrap.createEl("textarea", { cls: "tdt-detail-desc", attr: { placeholder: t("task.desc.ph"), rows: "3" } });
		desc.value = d.description;
		const grow = () => {
			desc.style.height = "auto";
			desc.style.height = `${Math.min(desc.scrollHeight, 280)}px`;
		};
		desc.addEventListener("input", () => {
			d.description = desc.value;
			this.updateButtons();
			grow();
		});
		attachLinkSuggest(this.app, desc, task.path);
		setTimeout(grow, 0);

		// -------------------------------------------------------- subtasks
		const subDone = (s: Task) => s.done !== this.subtaskToggles.has(s.raw);
		const doneCount = task.subtasks.filter(subDone).length;
		const subTotal = task.subtasks.length + this.newSubtasks.length;
		const subSec = el.createDiv({ cls: "tdt-section" });
		subSec.createDiv({ cls: "tdt-section-title", text: `${t("task.subtasks")}${subTotal ? ` (${doneCount}/${subTotal})` : ""}` });
		for (const s of task.subtasks) {
			const isDone = subDone(s);
			const r = subSec.createDiv({ cls: `tdt-sub${isDone ? " is-done" : ""}${this.subtaskToggles.has(s.raw) ? " is-pending" : ""}` });
			const lockedSub = !isDone && s.isBlocked;
			const c = r.createEl("button", {
				cls: `tdt-check p${s.priority}${isDone ? " is-done" : ""}${lockedSub ? " is-blocked" : ""}`,
				attr: { "aria-disabled": String(lockedSub), ...(lockedSub ? { "aria-label": `${t("task.blocked")}: ${blockerNames(s)}` } : {}) },
				type: "button",
			});
			setIcon(c.createSpan({ cls: "tdt-check-mark" }), "check");
			c.addEventListener("click", () => {
				if (lockedSub) {
					new Notice(t("task.completeBlocked"));
					return;
				}
				if (this.subtaskToggles.has(s.raw)) this.subtaskToggles.delete(s.raw);
				else this.subtaskToggles.add(s.raw);
				this.refresh();
			});
			const tt = r.createDiv({ cls: "tdt-sub-title" });
			renderInline(tt, s.title, this.app, s.path, this.comp);
			const sd = taskDate(s);
			if (sd) r.createSpan({ cls: `tdt-chip tdt-date ${isDone ? "" : dateClass(sd, localToday())}`, text: dateLabel(sd, localToday()) });
			r.addEventListener("click", (e) => {
				if (e.target === c || c.contains(e.target as Node)) return;
				this.switchTo(s);
			});
		}
		this.newSubtasks.forEach((title2, idx) => {
			const r = subSec.createDiv({ cls: "tdt-sub is-pending is-new" });
			r.createSpan({ cls: "tdt-check is-new-mark" });
			r.createDiv({ cls: "tdt-sub-title", text: title2 });
			const x = r.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.dep.remove"), type: "button" } });
			setIcon(x, "x");
			x.addEventListener("click", () => {
				this.newSubtasks.splice(idx, 1);
				this.refresh();
			});
		});
		const addSub = subSec.createEl("input", { cls: "tdt-inline-input", type: "text", attr: { placeholder: t("task.addSub") } });
		const subLinks = attachLinkSuggest(this.app, addSub, task.path);
		addSub.addEventListener("keydown", (e) => {
			if (e.key !== "Enter" || e.isComposing || subLinks.busy() || !addSub.value.trim()) return;
			e.preventDefault();
			this.newSubtasks.push(addSub.value.trim());
			this.refresh("subtask");
		});
		if (this.focusAfter === "subtask") focusTarget = addSub;

		// ---------------------------------------------------- dependencies
		const depSec = el.createDiv({ cls: "tdt-section" });
		depSec.createDiv({ cls: "tdt-section-title", text: t("task.blockedBy") });
		for (const b of this.blockers) {
			this.depRow(depSec, b, () => {
				this.blockers = this.blockers.filter((x) => x !== b);
				this.refresh();
			});
		}
		for (const id of this.missing) {
			const r = depSec.createDiv({ cls: "tdt-dep is-missing" });
			setIcon(r.createSpan({ cls: "tdt-ico" }), "alert-triangle");
			r.createSpan({ cls: "tdt-dep-title", text: `${t("task.dep.missing")}: ${id}` });
			const x = r.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.dep.remove"), type: "button" } });
			setIcon(x, "x");
			x.addEventListener("click", () => {
				this.missing = this.missing.filter((m) => m !== id);
				this.refresh();
			});
		}
		const addDep = depSec.createEl("button", { cls: "tdt-link-btn", type: "button" });
		setIcon(addDep.createSpan({ cls: "tdt-ico" }), "plus");
		addDep.createSpan({ text: t("task.dep.add") });
		addDep.addEventListener("click", () => {
			const items = this.plugin.index.all.filter((x) => !x.done && x !== task && !this.blockers.includes(x));
			new TaskPicker(this.app, items, (picked) => {
				if (wouldCycle(task, picked)) {
					new Notice(t("task.dep.cycle"));
					return;
				}
				this.blockers.push(picked);
				this.refresh();
			}).open();
		});
		if (task.blocks.length) {
			depSec.createDiv({ cls: "tdt-section-title", text: t("task.blocks") });
			for (const b of task.blocks) this.depRow(depSec, b); // read-only here: change it from that task
		}

		// -------------------------------------------------------- comments
		const visibleComments = task.comments.filter((c) => !this.commentDeletes.has(c.raw));
		const comSec = el.createDiv({ cls: "tdt-section" });
		const nComments = visibleComments.length + this.pendingComments.length;
		comSec.createDiv({ cls: "tdt-section-title", text: `${t("task.comments")}${nComments ? ` (${nComments})` : ""}` });
		for (const c of visibleComments) this.commentRow(comSec, task, c);
		this.pendingComments.forEach((c, idx) => this.pendingCommentRow(comSec, c, idx));
		const newC = comSec.createEl("textarea", { cls: "tdt-detail-desc", attr: { placeholder: t("task.comment.ph"), rows: "2" } });
		attachLinkSuggest(this.app, newC, task.path);
		const composer = comSec.createDiv({ cls: "tdt-comment-composer" });
		if (members.length) {
			if (this.commentAuthor === undefined) {
				this.commentAuthor = members.find((m) => m.key === memberKey(this.plugin.settings.me))?.note ?? "";
			}
			const author = composer.createEl("select", { cls: "dropdown tdt-author-select", attr: { "aria-label": t("comment.author") } });
			author.createEl("option", { value: "", text: t("comment.noAuthor") });
			for (const m of members) author.createEl("option", { value: m.note, text: m.name });
			author.value = this.commentAuthor;
			author.addEventListener("change", () => (this.commentAuthor = author.value));
		}
		const addC = composer.createEl("button", { cls: "mod-cta", text: t("task.comment.add"), type: "button" });
		const submit = () => {
			const v = newC.value.trim();
			if (!v) return;
			this.pendingComments.push({ text: v, author: this.commentAuthor ?? "" });
			this.refresh("comment");
		};
		addC.addEventListener("click", submit);
		newC.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				submit();
			}
		});
		if (this.focusAfter === "comment") focusTarget = newC;

		// ---------------------------------------------------------- footer
		const footer = el.createDiv({ cls: "tdt-modal-footer tdt-detail-footer" });
		const left = footer.createDiv({ cls: "tdt-footer-left" });
		const src = left.createEl("button", { cls: "tdt-link-btn", type: "button" });
		setIcon(src.createSpan({ cls: "tdt-ico" }), "file-text");
		src.createSpan({ text: task.path });
		src.addEventListener("click", () => {
			void this.app.workspace.openLinkText(task.path, "", false);
			this.close();
		});
		const del = left.createEl("button", { cls: "mod-warning", text: t("task.delete"), type: "button" });
		del.addEventListener("click", () => {
			if (!window.confirm(t("task.delete.confirm"))) return;
			void this.ed.run(async () => {
				await this.ed.delete(task);
				this.discarding = true;
				this.close();
			});
		});
		const right = footer.createDiv({ cls: "tdt-footer-right" });
		const cancel = right.createEl("button", { text: t("task.cancel"), type: "button" });
		cancel.addEventListener("click", () => {
			this.discarding = true;
			this.close();
		});
		this.saveBtn = right.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		this.saveBtn.addEventListener("click", () => void this.save());
		this.updateButtons();
		el.scrollTop = scroll;
		if (focusTarget) {
			focusTarget.focus();
			this.focusAfter = undefined;
		}
	}

	/** A blocking/blocked task; `onRemove` is omitted for the read-only "Blocks" list. */
	private depRow(parent: HTMLElement, task: Task, onRemove?: () => void): void {
		const r = parent.createDiv({ cls: `tdt-dep${task.done ? " is-done" : ""}` });
		setIcon(r.createSpan({ cls: "tdt-ico" }), task.done ? "check-circle-2" : "circle");
		const title = r.createDiv({ cls: "tdt-dep-title" });
		renderInline(title, task.title, this.app, task.path, this.comp);
		if (task.project) r.createSpan({ cls: "tdt-chip", text: task.project });
		title.addEventListener("click", () => this.switchTo(task));
		if (!onRemove) return;
		const x = r.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.dep.remove"), type: "button" } });
		setIcon(x, "x");
		x.addEventListener("click", onRemove);
	}

	private authorChip(parent: HTMLElement, author: string | undefined): HTMLElement {
		const who = parent.createSpan({ cls: "tdt-comment-author" });
		if (author) {
			renderAvatar(who, { plugin: this.plugin, owner: this.comp, app: this.app }, author, { small: true });
			who.createSpan({ cls: "tdt-comment-author-name", text: this.plugin.index.memberByName(author)?.name ?? author });
		}
		return who;
	}

	/** A comment written in this session: shown now, written on Save. */
	private pendingCommentRow(parent: HTMLElement, c: { text: string; author: string }, idx: number): void {
		const r = parent.createDiv({ cls: "tdt-comment is-pending" });
		const meta = r.createDiv({ cls: "tdt-comment-meta" });
		const who = this.authorChip(meta, c.author || undefined);
		who.createSpan({ cls: "tdt-comment-time", text: t("comment.unsaved") });
		const actions = meta.createSpan({ cls: "tdt-comment-actions is-visible" });
		const del = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.delete"), type: "button" } });
		setIcon(del, "x");
		del.addEventListener("click", () => {
			this.pendingComments.splice(idx, 1);
			this.refresh();
		});
		renderInline(r.createDiv({ cls: "tdt-comment-body" }), c.text, this.app, this.task.path, this.comp);
	}

	private commentRow(parent: HTMLElement, task: Task, c: ChildLine): void {
		const edited = this.commentEdits.get(c.raw);
		const r = parent.createDiv({ cls: `tdt-comment${edited !== undefined ? " is-pending" : ""}` });
		const meta = r.createDiv({ cls: "tdt-comment-meta" });
		const who = this.authorChip(meta, c.author);
		who.createSpan({ cls: "tdt-comment-time", text: formatTs(c.ts) });
		const actions = meta.createSpan({ cls: "tdt-comment-actions" });
		const edit = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.edit"), type: "button" } });
		setIcon(edit, "pencil");
		const del = actions.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.delete"), type: "button" } });
		setIcon(del, "trash-2");
		const body = r.createDiv({ cls: "tdt-comment-body" });
		const text = edited ?? c.text;
		renderInline(body, text, this.app, task.path, this.comp);
		edit.addEventListener("click", () => {
			body.empty();
			const ta = body.createEl("textarea", { cls: "tdt-detail-desc", attr: { rows: "2" } });
			ta.value = text;
			const taLinks = attachLinkSuggest(this.app, ta, task.path);
			ta.focus();
			const commit = () => {
				const v = ta.value.trim();
				if (!v) this.commentDeletes.add(c.raw);
				else if (v === c.text) this.commentEdits.delete(c.raw);
				else this.commentEdits.set(c.raw, v);
				this.refresh();
			};
			ta.addEventListener("blur", commit);
			ta.addEventListener("keydown", (e) => {
				if (e.key === "Enter" && !e.shiftKey && !taLinks.busy()) {
					e.preventDefault();
					ta.blur();
				} else if (e.key === "Escape") {
					e.stopPropagation();
					ta.removeEventListener("blur", commit);
					this.render();
				}
			});
		});
		del.addEventListener("click", () => {
			this.commentEdits.delete(c.raw);
			this.commentDeletes.add(c.raw);
			this.refresh();
		});
	}
}

function localToday(): string {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
