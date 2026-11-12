import { App, Component, FuzzySuggestModal, Menu, Modal, Notice, setIcon } from "obsidian";
import type { LinePatch } from "../codec";
import { addDays, nextWeekday, parseYmd } from "../dates";
import { wouldCycle } from "../deps";
import type { DetailEdits } from "../editor";
import { locale, t } from "../i18n";
import { renderInline, titleNoteLink } from "../inline";
import type ObdoistPlugin from "../main";
import { memberKey } from "../members";
import type { ChildLine, Priority, Task } from "../model";
import { detailDatePatch, taskDate, taskDeadline } from "../taskdates";
import { repeatSuggestions } from "../recurrence";
import { avatarCircle, renderAvatar } from "./Avatar";
import { attachLinkSuggest } from "./LinkSuggest";
import { fitModalToViewport } from "./viewport";
import { closeActivePopover, openPopover, popItem } from "./Popover";
import { openRepeatDialog } from "./RepeatPicker";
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
	private focusAfter?: "subtask" | "comment" | "desc";
	private descOpen = false;
	private openSecs = new Set<string>();
	/** empty sections the user chose to add to (they show their title + input) */
	private activeSecs = new Set<string>();
	private checkEl?: HTMLElement;
	private unfit?: () => void;
	private renderProps?: () => void;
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
		this.descOpen = false;
		this.activeSecs = new Set();
		this.openSecs = new Set([
			...(task.subtasks.length ? ["sub"] : []),
			...(task.blockers.length || task.missingDeps.length || task.blocks.length ? ["dep"] : []),
			...(task.comments.length ? ["com"] : []),
		]);
	}

	onOpen(): void {
		this.comp.load();
		this.modalEl.addClass("tdt-modal", "tdt-detail");
		this.unfit = fitModalToViewport(this);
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
		closeActivePopover();
		this.unfit?.();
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

	private checkClass(): string {
		const lockedMain = this.lockedMain();
		const effectivelyDone = this.task.done !== this.doneToggled;
		return `tdt-check p${this.draft.priority}${effectivelyDone ? " is-done" : ""}${lockedMain ? " is-blocked" : ""}`;
	}

	private lockedMain(): boolean {
		return this.task.done === this.doneToggled && this.blockers.some((b) => !b.done);
	}

	/** A picker changed the draft: refresh the chips and the title circle without a full redraw. */
	private afterPick(): void {
		this.updateButtons();
		this.renderProps?.();
		if (this.checkEl) this.checkEl.className = this.checkClass();
	}

	private render(): void {
		const task = this.task;
		const el = this.contentEl;
		const scroll = el.scrollTop;
		el.empty();
		const d = this.draft;
		const effectivelyDone = task.done !== this.doneToggled;
		let focusTarget: HTMLElement | undefined;

		// ---------------------------------------------------------- title
		const head = el.createDiv({ cls: "tdt-detail-head" });
		const lockedMain = this.lockedMain();
		const check = head.createEl("button", {
			cls: this.checkClass(),
			attr: { "aria-disabled": String(lockedMain), ...(lockedMain ? { "aria-label": `${t("task.blocked")}: ${blockerNames({ blockers: this.blockers } as Task)}` } : {}) },
			type: "button",
		});
		this.checkEl = check;
		setIcon(check.createSpan({ cls: "tdt-check-mark" }), "check");
		check.addEventListener("click", () => {
			if (lockedMain) {
				new Notice(t("task.completeBlocked"));
				return;
			}
			this.doneToggled = !this.doneToggled;
			this.refresh();
		});
		void effectivelyDone;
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
		const more = head.createEl("button", { cls: "clickable-icon tdt-detail-more", type: "button", attr: { "aria-label": t("detail.more") } });
		setIcon(more, "more-horizontal");
		more.addEventListener("click", (e) => this.openMoreMenu(e));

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

		// ---------------------------------------------------- description
		const descWrap = el.createDiv({ cls: "tdt-desc-wrap" });
		if (!d.description && !this.descOpen) {
			const add = descWrap.createEl("button", { cls: "tdt-ghost-btn", type: "button" });
			setIcon(add.createSpan({ cls: "tdt-ico" }), "align-left");
			add.createSpan({ text: t("detail.addDescription") });
			add.addEventListener("click", () => {
				this.descOpen = true;
				this.focusAfter = "desc";
				this.render();
			});
		} else {
			const desc = descWrap.createEl("textarea", { cls: "tdt-detail-desc tdt-desc-text", attr: { placeholder: t("task.desc.ph"), rows: "1" } });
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
			if (this.focusAfter === "desc") focusTarget = desc;
		}

		// ------------------------------------------------------ properties
		const props = el.createDiv({ cls: "tdt-props" });
		this.renderProps = () => this.drawProps(props);
		this.renderProps();

		// -------------------------------------------------------- subtasks
		const subDone = (s: Task) => s.done !== this.subtaskToggles.has(s.raw);
		const doneCount = task.subtasks.filter(subDone).length;
		const subTotal = task.subtasks.length + this.newSubtasks.length;
		let addSub!: HTMLInputElement;
		this.fold(
			el,
			"sub",
			subTotal > 0 || this.activeSecs.has("sub"),
			t("task.subtasks"),
			subTotal ? `${doneCount}/${subTotal}` : "",
			(subSec) => {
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
				addSub = subSec.createEl("input", { cls: "tdt-inline-input", type: "text", attr: { placeholder: t("task.addSub") } });
				const subLinks = attachLinkSuggest(this.app, addSub, task.path);
				addSub.addEventListener("keydown", (e) => {
					if (e.key !== "Enter" || e.isComposing || subLinks.busy() || !addSub.value.trim()) return;
					e.preventDefault();
					this.newSubtasks.push(addSub.value.trim());
					this.openSecs.add("sub");
					this.refresh("subtask");
				});
			},
			() => addSub.focus(),
		);
		if (this.focusAfter === "subtask") focusTarget = addSub;

		// ---------------------------------------------------- dependencies
		const depCount = this.blockers.length + this.missing.length;
		this.fold(el, "dep", depCount > 0 || task.blocks.length > 0, t("task.blockedBy"), depCount ? String(depCount) : "", (depSec) => {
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
			addDep.addEventListener("click", () => this.pickBlocker());
			if (task.blocks.length) {
				depSec.createDiv({ cls: "tdt-section-title", text: t("task.blocks") });
				for (const b of task.blocks) this.depRow(depSec, b); // read-only here: change it from that task
			}
		});

		// -------------------------------------------------------- comments
		const members = this.plugin.index.members;
		const visibleComments = task.comments.filter((c) => !this.commentDeletes.has(c.raw));
		const nComments = visibleComments.length + this.pendingComments.length;
		let newC!: HTMLTextAreaElement;
		this.fold(
			el,
			"com",
			nComments > 0 || this.activeSecs.has("com"),
			t("task.comments"),
			nComments ? String(nComments) : "",
			(comSec) => {
				for (const c of visibleComments) this.commentRow(comSec, task, c);
				this.pendingComments.forEach((c, idx) => this.pendingCommentRow(comSec, c, idx));
				newC = comSec.createEl("textarea", { cls: "tdt-detail-desc tdt-comment-input", attr: { placeholder: t("task.comment.ph"), rows: "1" } });
				attachLinkSuggest(this.app, newC, task.path);
				// the author and the button only show once there is something to send
				const composer = comSec.createDiv({ cls: "tdt-comment-composer is-hidden" });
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
					this.openSecs.add("com");
					this.refresh("comment");
				};
				addC.addEventListener("click", submit);
				newC.addEventListener("input", () => composer.toggleClass("is-hidden", !newC.value.trim()));
				newC.addEventListener("keydown", (e) => {
					if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
						e.preventDefault();
						submit();
					}
				});
			},
			() => newC.focus(),
		);
		if (this.focusAfter === "comment") focusTarget = newC;

		// ---------------------------------------------------------- footer
		const footer = el.createDiv({ cls: "tdt-modal-footer tdt-detail-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		cancel.addEventListener("click", () => {
			this.discarding = true;
			this.close();
		});
		this.saveBtn = footer.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		this.saveBtn.addEventListener("click", () => void this.save());
		this.updateButtons();
		el.scrollTop = scroll;
		if (focusTarget) {
			focusTarget.focus();
			this.focusAfter = undefined;
		}
	}

	/** Choose a task that must be completed first (applied on Save). */
	private pickBlocker(): void {
		const task = this.task;
		const items = this.plugin.index.all.filter((x) => !x.done && x !== task && !this.blockers.includes(x));
		new TaskPicker(this.app, items, (picked) => {
			if (wouldCycle(task, picked)) {
				new Notice(t("task.dep.cycle"));
				return;
			}
			this.blockers.push(picked);
			this.openSecs.add("dep");
			this.refresh();
		}).open();
	}

	/** "⋯" menu: the rarely used actions. */
	private openMoreMenu(e: MouseEvent): void {
		const task = this.task;
		const menu = new Menu();
		menu.addItem((i) =>
			i
				.setTitle(t("task.openSource"))
				.setIcon("file-text")
				.onClick(() => {
					void this.app.workspace.openLinkText(task.path, "", false);
					this.close();
				}),
		);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle(t("task.delete"))
				.setIcon("trash-2")
				.onClick(() => {
					if (!window.confirm(t("task.delete.confirm"))) return;
					void this.ed.run(async () => {
						await this.ed.delete(task);
						this.discarding = true;
						this.close();
					});
				}),
		);
		menu.showAtMouseEvent(e);
	}

	/** A collapsible section: open when it has content, closed (one line) when empty. */
	private fold(parent: HTMLElement, key: string, visible: boolean, title: string, count: string, build: (body: HTMLElement) => void, onOpen?: () => void): void {
		if (!visible) return;
		const open = this.openSecs.has(key);
		const sec = parent.createDiv({ cls: `tdt-fold${open ? "" : " is-collapsed"}` });
		const head = sec.createEl("button", { cls: "tdt-fold-head", type: "button", attr: { "aria-expanded": String(open) } });
		head.createSpan({ cls: "tdt-fold-title", text: title });
		if (count) head.createSpan({ cls: "tdt-fold-count", text: count });
		setIcon(head.createSpan({ cls: "tdt-fold-chev" }), "chevron-down");
		build(sec.createDiv({ cls: "tdt-fold-body" }));
		head.addEventListener("click", () => {
			const nowOpen = sec.hasClass("is-collapsed");
			sec.toggleClass("is-collapsed", !nowOpen);
			head.setAttr("aria-expanded", String(nowOpen));
			if (nowOpen) {
				this.openSecs.add(key);
				onOpen?.();
			} else this.openSecs.delete(key);
		});
	}

	// ------------------------------------------------------------ properties

	private shortDate(s: string): string {
		return new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric", month: "short" }).format(parseYmd(s));
	}

	/** One chip per property; each opens its own picker. */
	private drawProps(box: HTMLElement): void {
		box.empty();
		const d = this.draft;
		const todayS = localToday();
		const chip = (opts: { icon?: string; lead?: (el: HTMLElement) => void; text: string; empty?: boolean; cls?: string; open: (anchor: HTMLElement) => void; extra?: (el: HTMLElement) => void }) => {
			const b = box.createEl("button", { cls: `tdt-prop${opts.empty ? " is-empty" : ""}${opts.cls ? ` ${opts.cls}` : ""}`, type: "button" });
			const ico = b.createSpan({ cls: "tdt-ico" });
			if (opts.lead) opts.lead(ico);
			else if (opts.icon) setIcon(ico, opts.icon);
			b.createSpan({ cls: "tdt-prop-text", text: opts.text });
			opts.extra?.(b);
			b.addEventListener("click", () => opts.open(b));
			return b;
		};

		// date (with its time and repeat)
		const dateText = d.date ? `${dateLabel(d.date, todayS)}${d.time ? ` · ${d.time}` : ""}` : t("task.date");
		chip({
			icon: "calendar",
			text: dateText,
			empty: !d.date,
			cls: d.date ? `tdt-date ${dateClass(d.date, todayS)}` : "",
			open: (a) => this.openDatePicker(a),
			extra: (b) => {
				if (d.recurrence.trim()) setIcon(b.createSpan({ cls: "tdt-ico tdt-prop-repeat", attr: { title: d.recurrence } }), "repeat");
			},
		});
		chip({
			icon: "target",
			text: d.deadline ? dateLabel(d.deadline, todayS) : t("task.deadline"),
			empty: !d.deadline,
			cls: d.deadline ? `tdt-date ${dateClass(d.deadline, todayS)}` : "",
			open: (a) => this.openDeadlinePicker(a),
		});
		chip({
			icon: "flag",
			text: d.priority === 4 ? t("task.priority") : `P${d.priority}`,
			empty: d.priority === 4,
			cls: `tdt-prop-flag p${d.priority}`,
			open: (a) => this.openPriorityPicker(a),
		});
		const members = this.plugin.index.members;
		if (members.length || d.assignee) {
			const member = d.assignee ? this.plugin.index.memberByName(d.assignee) : undefined;
			chip({
				icon: "user",
				lead: d.assignee ? (el) => void avatarCircle(el, this.plugin, d.assignee, { small: true }) : undefined,
				text: d.assignee ? member?.name ?? d.assignee : t("layout.assignee"),
				empty: !d.assignee,
				open: (a) => this.openAssigneePicker(a),
			});
		}
		chip({
			icon: d.project ? "folder" : "inbox",
			text: d.project || t("task.inbox"),
			open: (a) => this.openProjectPicker(a),
		});
		const labels = parseLabels(d.labels);
		chip({
			icon: "tag",
			text: labels.length ? labels.map((l) => `#${l}`).join(" ") : t("task.labels"),
			empty: !labels.length,
			open: (a) => this.openLabelsPicker(a),
		});

		// sections without content: offer "add" next to the chips instead of showing empty sections
		const task = this.task;
		const adder = (icon: string, text: string, go: () => void) => {
			const b = box.createEl("button", { cls: "tdt-prop is-empty is-add", type: "button" });
			setIcon(b.createSpan({ cls: "tdt-ico" }), icon);
			b.createSpan({ cls: "tdt-prop-text", text });
			b.addEventListener("click", go);
		};
		const activate = (key: string, focus: "subtask" | "comment") => {
			this.activeSecs.add(key);
			this.openSecs.add(key);
			this.refresh(focus);
		};
		if (!task.subtasks.length && !this.newSubtasks.length && !this.activeSecs.has("sub")) adder("plus", t("detail.addSubtask"), () => activate("sub", "subtask"));
		if (!this.blockers.length && !this.missing.length && !task.blocks.length) adder("plus", t("detail.addBlocker"), () => this.pickBlocker());
		if (!task.comments.length && !this.pendingComments.length && !this.activeSecs.has("com")) adder("plus", t("detail.addComment"), () => activate("com", "comment"));
	}

	private quickDates(includeWeek: boolean, todayS: string): { icon: string; label: string; value: string }[] {
		const out = [
			{ icon: "calendar", label: t("today"), value: todayS },
			{ icon: "sunrise", label: t("tomorrow"), value: addDays(todayS, 1) },
		];
		if (includeWeek) {
			out.push({ icon: "sofa", label: t("thisWeekend"), value: nextWeekday(todayS, 6) });
			out.push({ icon: "calendar-plus", label: t("nextWeek"), value: nextWeekday(todayS, this.plugin.settings.weekStart) });
		} else out.push({ icon: "calendar-plus", label: t("nextWeek"), value: nextWeekday(todayS, this.plugin.settings.weekStart) });
		return out;
	}

	/** Date, time and repeat behind one button; repeat opens its own view. */
	private openDatePicker(anchor: HTMLElement): void {
		const d = this.draft;
		const todayS = localToday();
		openPopover(anchor, (ctx) => {
			const pop = ctx.pop;
			const setDate = (v: string) => {
				d.date = v;
				if (!v) d.time = "";
				this.afterPick();
			};
			const main = () => {
				pop.empty();
				const list = pop.createDiv({ cls: "tdt-pop-list" });
				for (const q of this.quickDates(true, todayS)) {
					popItem(list, {
						icon: q.icon,
						label: q.label,
						detail: this.shortDate(q.value),
						checked: d.date === q.value,
						onClick: () => {
							setDate(q.value);
							ctx.close();
						},
					});
				}
				if (d.date) {
					popItem(list, {
						icon: "calendar-x",
						label: t("noDate"),
						onClick: () => {
							setDate("");
							ctx.close();
						},
					});
				}
				const pick = pop.createDiv({ cls: "tdt-pop-field" });
				const date = pick.createEl("input", { type: "date", value: d.date, attr: { "aria-label": t("detail.pickDate") } });
				date.addEventListener("change", () => {
					setDate(date.value);
					main();
				});

				const timeRow = pop.createDiv({ cls: "tdt-pop-field is-row" });
				setIcon(timeRow.createSpan({ cls: "tdt-ico" }), "clock");
				const time = timeRow.createEl("input", { type: "time", value: d.time, attr: { "aria-label": t("task.time") } });
				time.addEventListener("input", () => {
					d.time = time.value;
					this.afterPick();
				});
				if (d.time) {
					const x = timeRow.createEl("button", { cls: "clickable-icon", type: "button", attr: { "aria-label": t("detail.clear") } });
					setIcon(x, "x");
					x.addEventListener("click", () => {
						d.time = "";
						this.afterPick();
						main();
					});
				}

				const rep = pop.createDiv({ cls: "tdt-pop-list is-separated" });
				popItem(rep, { icon: "repeat", label: t("task.recurrence"), detail: d.recurrence.trim() || undefined, chevron: true, onClick: repeatView });
				ctx.place();
			};
			const repeatView = () => {
				pop.empty();
				const back = pop.createEl("button", { cls: "tdt-pop-back", type: "button" });
				setIcon(back.createSpan({ cls: "tdt-ico" }), "chevron-left");
				back.createSpan({ text: t("task.recurrence") });
				back.addEventListener("click", main);
				const list = pop.createDiv({ cls: "tdt-pop-list" });
				const cur = d.recurrence.trim();
				const options = repeatSuggestions(d.date || todayS);
				const choose = (rule: string) => {
					d.recurrence = rule;
					this.afterPick();
					ctx.close();
				};
				if (cur && !options.some((o) => o.rule.toLowerCase() === cur.toLowerCase())) {
					popItem(list, { icon: "repeat", label: cur, checked: true, onClick: () => ctx.close() });
				}
				for (const o of options) {
					popItem(list, {
						icon: "repeat",
						label: o.label,
						detail: o.detail,
						checked: o.rule.toLowerCase() === cur.toLowerCase(),
						onClick: () => choose(o.rule),
					});
				}
				popItem(list, {
					icon: "settings-2",
					label: t("repeat.custom"),
					onClick: () => {
						ctx.close();
						openRepeatDialog(this.app, d.recurrence, d.date || todayS, (text) => {
							d.recurrence = text;
							this.afterPick();
						});
					},
				});
				if (cur) popItem(list, { icon: "x", label: t("repeat.none"), onClick: () => choose("") });
				ctx.place();
			};
			main();
		});
	}

	private openDeadlinePicker(anchor: HTMLElement): void {
		const d = this.draft;
		const todayS = localToday();
		openPopover(anchor, (ctx) => {
			const pop = ctx.pop;
			const set = (v: string) => {
				d.deadline = v;
				this.afterPick();
			};
			const list = pop.createDiv({ cls: "tdt-pop-list" });
			for (const q of this.quickDates(false, todayS)) {
				popItem(list, {
					icon: q.icon,
					label: q.label,
					detail: this.shortDate(q.value),
					checked: d.deadline === q.value,
					onClick: () => {
						set(q.value);
						ctx.close();
					},
				});
			}
			if (d.deadline) {
				popItem(list, {
					icon: "calendar-x",
					label: t("task.noDeadline"),
					onClick: () => {
						set("");
						ctx.close();
					},
				});
			}
			const pick = pop.createDiv({ cls: "tdt-pop-field" });
			const date = pick.createEl("input", { type: "date", value: d.deadline, attr: { "aria-label": t("detail.pickDate") } });
			date.addEventListener("change", () => {
				set(date.value);
				ctx.close();
			});
		});
	}

	private openPriorityPicker(anchor: HTMLElement): void {
		const d = this.draft;
		openPopover(
			anchor,
			(ctx) => {
				const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
				for (const p of [1, 2, 3, 4] as const) {
					popItem(list, {
						icon: "flag",
						iconCls: `tdt-prio-ico p${p}`,
						label: t(`p${p}`),
						checked: d.priority === p,
						onClick: () => {
							d.priority = p;
							this.afterPick();
							ctx.close();
						},
					});
				}
			},
			{ width: 220 },
		);
	}

	private openAssigneePicker(anchor: HTMLElement): void {
		const d = this.draft;
		openPopover(anchor, (ctx) => {
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
			const choose = (v: string) => {
				d.assignee = v;
				this.afterPick();
				ctx.close();
			};
			popItem(list, { icon: "user-x", label: t("assignee.none"), checked: !d.assignee, onClick: () => choose("") });
			const known = d.assignee ? this.plugin.index.memberByName(d.assignee) : undefined;
			for (const m of this.plugin.index.members) {
				popItem(list, {
					lead: (el) => void avatarCircle(el, this.plugin, m.name, { small: true }),
					label: m.name,
					checked: known?.key === m.key,
					onClick: () => choose(m.note),
				});
			}
			if (d.assignee && !known) {
				popItem(list, { lead: (el) => void avatarCircle(el, this.plugin, d.assignee, { small: true }), label: d.assignee, checked: true, onClick: () => ctx.close() });
			}
		});
	}

	private openProjectPicker(anchor: HTMLElement): void {
		const d = this.draft;
		openPopover(anchor, (ctx) => {
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
			const choose = (v: string) => {
				d.project = v;
				this.afterPick();
				ctx.close();
			};
			popItem(list, { icon: "inbox", label: t("task.inbox"), checked: !d.project, onClick: () => choose("") });
			const names = this.plugin.index.projectNames();
			if (this.task.project && !names.includes(this.task.project)) names.push(this.task.project);
			for (const n of names) popItem(list, { icon: "folder", label: n, checked: d.project === n, onClick: () => choose(n) });
		});
	}

	private openLabelsPicker(anchor: HTMLElement): void {
		const d = this.draft;
		openPopover(anchor, (ctx) => {
			const field = ctx.pop.createDiv({ cls: "tdt-pop-field" });
			const input = field.createEl("input", { type: "text", value: d.labels, attr: { placeholder: "#label", "aria-label": t("task.labels") } });
			const tags = attachTagSuggest(this.plugin, input, false);
			input.addEventListener("input", () => {
				d.labels = input.value;
				this.afterPick();
			});
			input.addEventListener("keydown", (e) => {
				if (e.key === "Enter" && !e.isComposing && !tags.busy()) {
					e.preventDefault();
					ctx.close();
				}
			});
			setTimeout(() => {
				input.focus();
				input.setSelectionRange(input.value.length, input.value.length);
			}, 0);
		});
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
