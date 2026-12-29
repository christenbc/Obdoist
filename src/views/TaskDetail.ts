import { effectiveTarget, joinRule, splitRule } from "../habitlog";
import { parseRecurrence } from "../recurrence";
import { openHabit } from "./openHabit";
import { App, Component, Menu, Modal, Notice, setIcon } from "obsidian";
import type { LinePatch } from "../codec";
import { parseYmd } from "../dates";
import { wouldCycle } from "../deps";
import type { DetailEdits, SubtaskRef } from "../editor";
import type { PendingFile } from "../tasknotes";
import { locale, t } from "../i18n";
import { renderInline, titleNoteLink } from "../inline";
import type ObdoistPlugin from "../main";
import { memberKey } from "../members";
import { showsAsInProgress, type ChildLine, type Priority, type ReminderOffset, type Task } from "../model";
import { remindersEqual } from "../reminders";
import { detailDatePatch, scheduleFromTitle, taskDate, taskDeadline, UNLINKED_SCHEDULE, type ScheduleLink } from "../taskdates";
import { renderAvatar } from "./Avatar";
import { attachLinkSuggest } from "./LinkSuggest";
import { bindTitleField, bindTitlePreview, fitTextarea } from "./titlefield";
import { fitModalToViewport } from "./viewport";
import { closeActivePopover } from "./Popover";
import { confirmTaskDelete } from "./DeleteTask";
import { openTaskSource } from "./openSource";
import { blockerNames, dateClass, dateLabel } from "./TaskRow";
import { drawTaskProps, parseLabels, watchFilePaste, type NoteAttach } from "./TaskProps";
import { TaskPicker } from "./TaskPicker";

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
	goal: string;
	recurrence: string;
	labels: string;
	description: string;
	reminders: ReminderOffset[];
}

/** Writes one field of a draft. The key and the value are tied together by the type, so no cast is needed. */
function setDraftField<K extends keyof Draft>(draft: Draft, key: K, value: Draft[K]): void {
	draft[key] = value;
}

const DRAFT_KEYS: (keyof Draft)[] = ["title", "date", "deadline", "time", "priority", "assignee", "project", "goal", "recurrence", "labels", "description"];

function snapshot(task: Task): Draft {
	return {
		title: task.title,
		date: taskDate(task) ?? "",
		deadline: taskDeadline(task) ?? "",
		time: task.time ?? "",
		priority: task.priority,
		assignee: task.assignee ?? "",
		project: task.project ?? "",
		goal: task.goal ?? "",
		recurrence: joinRule(task.recurrence, task.target),
		labels: task.labels.map((l) => `#${l}`).join(" "),
		description: task.description.join("\n"),
		reminders: task.reminders.map((r) => ({ ...r })),
	};
}

/** Stable signature of a dependency list, to tell whether it was edited. */
const depSig = (blockers: Task[], missing: string[]) =>
	[...blockers.map((b) => b.id ?? b.key), ...missing].sort().join("|");

/** A draft's key for a sub-task (see `subKey`), as the editor wants it. */
const subRef = (key: string): SubtaskRef => {
	const cut = key.indexOf("\n");
	return { nth: Number(key.slice(0, cut)), raw: key.slice(cut + 1) };
};

/**
 * Nothing in this dialog is written until Save: fields, description, completion,
 * sub-tasks, dependencies and comments all live in a draft that Save applies in
 * one write and Cancel (or closing) discards. Only "Delete task" acts at once.
 */
export class TaskDetailModal extends Modal {
	private base!: Draft;
	private draft!: Draft;
	/** Fields the rewritten title is driving. Reset when the dialog moves to another task. */
	private scheduleLink: ScheduleLink = { ...UNLINKED_SCHEDULE };
	// -- pending, not yet written
	private pendingComments: { text: string; author: string }[] = [];
	private commentEdits = new Map<string, string>(); // exact comment line -> new text
	private commentDeletes = new Set<string>(); // exact comment line
	private newSubtasks: string[] = [];
	private subtaskToggles = new Set<string>(); // see subKey
	private subtasksKeptOpen = new Set<string>(); // ones left open although everything under them got ticked
	private doneToggled = false;
	/** Last sub-task was completed in this draft, but the parent check was turned back off. */
	private keepParentOpen = false;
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
	/** Tasks opened inside this dialog, so Back/Forward can return after a dependency or sub-task. */
	private history: Task[] = [];
	private historyAt = 0;
	/** Scroll of each task in {@link history}, restored when Back/Forward returns to it. */
	private historyScroll: number[] = [];
	/** Keep the scroll position across redraws of the same task. */
	private preserveScroll = true;
	private unfit?: () => void;
	private unwatchPaste?: () => void;
	private unbindTitle?: () => void;
	private renderProps?: () => void;
	/** author of the next comment (member note name, "" = nobody); starts as "me" */
	private commentAuthor: string | undefined;
	/** files and "create note" queued until Save; one object so an open popover keeps seeing updates */
	private noteAttach: NoteAttach = {
		files: [],
		makeNote: false,
		title: () => this.draft.title,
		add: (files) => {
			this.noteAttach.files.push(...files);
			this.afterPick();
		},
		remove: (i) => {
			this.noteAttach.files.splice(i, 1);
			this.afterPick();
		},
		toggleNote: () => {
			this.noteAttach.makeNote = !this.noteAttach.makeNote;
			this.afterPick();
		},
	};
	private comp = new Component();
	private ref: ReturnType<ObdoistPlugin["index"]["on"]> | null = null;

	constructor(app: App, private plugin: ObdoistPlugin, private task: Task) {
		super(app);
	}

	private get ed() {
		return this.plugin.editor;
	}

	/** The same task after a reindex: the line may have shifted, or the title was edited elsewhere. */
	private locate(task: Task): Task | undefined {
		const all = this.plugin.index.all;
		const byKey = all.find((x) => x.key === task.key);
		if (byKey && byKey.titleRaw === task.titleRaw) return byKey;
		const sameTitle = all.filter((x) => x.path === task.path && x.titleRaw === task.titleRaw);
		if (sameTitle.length) return sameTitle.reduce((a, b) => (Math.abs(a.line - task.line) <= Math.abs(b.line - task.line) ? a : b));
		return byKey;
	}

	private resolve(): Task | undefined {
		return this.locate(this.task);
	}

	/** Start a clean draft for `task`. */
	private resetDraft(task: Task): void {
		this.task = task;
		this.base = snapshot(task);
		this.draft = { ...this.base, reminders: this.base.reminders.map((r) => ({ ...r })) };
		this.scheduleLink = { ...UNLINKED_SCHEDULE };
		this.pendingComments = [];
		this.commentEdits.clear();
		this.commentDeletes.clear();
		this.newSubtasks = [];
		this.subtaskToggles.clear();
		this.subtasksKeptOpen.clear();
		this.doneToggled = false;
		this.keepParentOpen = false;
		this.blockers = [...task.blockers];
		this.missing = [...task.missingDeps];
		this.depBase = depSig(task.blockers, task.missingDeps);
		this.descOpen = false;
		this.noteAttach.files.splice(0);
		this.noteAttach.makeNote = false;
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
		this.history = [this.task];
		this.historyAt = 0;
		this.resetDraft(this.task);
		this.scope.register(["Mod"], "[", () => {
			this.go(-1);
			return false;
		});
		this.scope.register(["Mod"], "]", () => {
			this.go(1);
			return false;
		});
		this.ref = this.plugin.index.on("changed", () => {
			const next = this.resolve();
			if (!next) {
				this.discarding = true;
				this.close();
				return;
			}
			this.task = next;
			if (this.history[this.historyAt]) this.history[this.historyAt] = next;
			// fold in outside changes to what the user has not touched
			const fresh = snapshot(next);
			for (const k of DRAFT_KEYS) if (this.draft[k] === this.base[k]) setDraftField(this.draft, k, fresh[k]);
			if (remindersEqual(this.draft.reminders, this.base.reminders)) this.draft.reminders = fresh.reminders.map((r) => ({ ...r }));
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
			window.setTimeout(() => {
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
		this.unwatchPaste = watchFilePaste(this.containerEl, this.noteAttach);
		this.render();
	}

	onClose(): void {
		closeActivePopover();
		this.unwatchPaste?.();
		this.unbindTitle?.();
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
			!remindersEqual(this.draft.reminders, this.base.reminders) ||
			this.doneToggled ||
			this.pendingComments.length > 0 ||
			this.commentEdits.size > 0 ||
			this.commentDeletes.size > 0 ||
			this.newSubtasks.length > 0 ||
			this.subtaskToggles.size > 0 ||
			this.depDirty() ||
			this.noteAttach.files.length > 0 ||
			this.noteAttach.makeNote
		);
	}

	private isTyping(): boolean {
		const a = document.activeElement;
		return !!a && this.contentEl.contains(a) && (a.instanceOf(HTMLTextAreaElement) || (a.instanceOf(HTMLInputElement) && a.type === "text"));
	}

	private updateButtons(): void {
		if (this.saveBtn) this.saveBtn.disabled = !this.isDirty() || !this.draft.title.trim();
	}

	/** Scroll of the task on screen, kept so Back/Forward can put it back. */
	private rememberDetailScroll(): void {
		this.historyScroll[this.historyAt] = this.contentEl.scrollTop;
	}

	/** Open another task inside the dialog, keeping the user from losing a draft by accident. */
	private switchTo(task: Task): void {
		const fresh = this.locate(task) ?? task;
		if (fresh.key === this.task.key) return;
		if (!this.confirmDiscard()) return;
		this.rememberDetailScroll();
		this.history = this.history.slice(0, this.historyAt + 1);
		this.historyScroll = this.historyScroll.slice(0, this.historyAt + 1);
		this.history.push(fresh);
		this.historyAt = this.history.length - 1;
		this.show(fresh);
	}

	/** Step through tasks already opened in this dialog. */
	private go(delta: -1 | 1): void {
		const i = this.historyAt + delta;
		if (i < 0 || i >= this.history.length) return;
		const task = this.locate(this.history[i]);
		if (!task) {
			this.history.splice(i, 1);
			this.historyScroll.splice(i, 1);
			if (delta < 0) this.historyAt--;
			this.render();
			return;
		}
		if (task.key === this.task.key) {
			this.history[i] = task;
			this.historyAt = i;
			this.render();
			return;
		}
		if (!this.confirmDiscard()) return;
		this.rememberDetailScroll();
		this.history[i] = task;
		this.historyAt = i;
		this.show(task);
	}

	private confirmDiscard(): boolean {
		if (!this.isDirty()) return true;
		return window.confirm(t("detail.discard.confirm"));
	}

	private show(task: Task): void {
		closeActivePopover();
		this.preserveScroll = false;
		this.resetDraft(task);
		this.render();
	}

	/** Back/forward, shown once this dialog has opened more than the task it started on. */
	private drawHistory(head: HTMLElement): void {
		const nav = head.createDiv({ cls: "tdt-detail-nav" });
		const btn = (dir: "back" | "forward", delta: -1 | 1) => {
			const i = this.historyAt + delta;
			const enabled = i >= 0 && i < this.history.length;
			const dest = enabled ? this.locate(this.history[i]) : undefined;
			const label = t(dir === "back" ? "detail.back" : "detail.forward");
			const b = nav.createEl("button", {
				cls: "clickable-icon tdt-hist-btn",
				type: "button",
				attr: { "aria-label": label, title: dest?.title || label },
			});
			b.disabled = !enabled;
			b.toggleClass("is-disabled", !enabled);
			setIcon(b, dir === "back" ? "arrow-left" : "arrow-right");
			b.addEventListener("click", () => this.go(delta));
		};
		btn("back", -1);
		btn("forward", 1);
	}

	private async save(): Promise<void> {
		const d = this.draft;
		const b = this.base;
		if (!this.isDirty() || !d.title.trim()) return;
		let attachments: PendingFile[] | undefined;
		try {
			if (this.noteAttach.files.length) {
				attachments = await Promise.all(this.noteAttach.files.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() })));
			}
		} catch (e) {
			console.error("[obdoist]", e);
			new Notice(t("notice.writeFailed"));
			return;
		}
		const patch: LinePatch = {};
		const labelsChanged = d.labels !== b.labels;
		if (d.title !== b.title) patch.title = d.title.trim();
		// the title field holds the text without #tags: re-attach the tags whenever it changes
		if (labelsChanged || d.title !== b.title) patch.labels = parseLabels(d.labels);
		Object.assign(patch, detailDatePatch(this.task, d, b));
		if (d.time !== b.time) patch.time = d.time || null;
		if (!remindersEqual(d.reminders, b.reminders)) patch.reminders = d.reminders;
		if (d.priority !== b.priority) patch.priority = d.priority;
		if (d.assignee !== b.assignee) patch.assignee = d.assignee || null;
		if (d.goal !== b.goal) patch.goal = d.goal || null;
		if (d.recurrence.trim() !== b.recurrence) {
			const { rule, target } = splitRule(d.recurrence);
			patch.recurrence = rule || null;
			patch.target = rule && effectiveTarget(rule, target) ? target! : null;
		}
		const edits: DetailEdits = {
			patch,
			description: d.description !== b.description ? d.description : undefined,
			project: d.project !== b.project ? d.project || null : undefined,
			commentAdds: this.pendingComments.map((c) => ({ text: c.text, author: c.author || undefined })),
			commentEdits: [...this.commentEdits].map(([raw, text]) => ({ raw, text })),
			commentDeletes: [...this.commentDeletes],
			newSubtasks: [...this.newSubtasks],
			subtaskToggles: [...this.subtaskToggles].map(subRef),
			keepOpenSubtasks: [...this.subtasksKeptOpen].map(subRef),
			toggleDone: this.doneToggled || undefined,
			keepParentOpen: this.keepParentOpen || undefined,
			blockers: this.depDirty() ? { tasks: this.blockers, missing: this.missing } : undefined,
			attachments,
			makeNote: this.noteAttach.makeNote || undefined,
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

	/** Sub-tasks are told apart by their line and, when two lines are identical, by which of the two it is. */
	private subKey(s: Task): string {
		let nth = 0;
		const reach = (t: Task): boolean =>
			t.subtasks.some((c) => {
				if (c === s) return true;
				if (c.raw === s.raw) nth++;
				return reach(c);
			});
		reach(this.task);
		return `${nth}\n${s.raw}`;
	}

	/** Saved done-state, flipped when this dialog has toggled that sub-task and not saved yet. Completing the parent completes every sub-task; reopening it reopens them. */
	private subtaskIsDone(s: Task): boolean {
		if (!this.task.done && this.doneToggled) return true;
		if (this.task.done && this.doneToggled && !this.task.cancelled && !s.cancelled) return false;
		// ticking a sub-task ticks everything under it and unticking it reopens them; the outermost tick wins
		let above: Task | undefined;
		for (let p = s.parent; p && p !== this.task; p = p.parent) if (this.subtaskToggles.has(this.subKey(p))) above = p;
		if (above) return s.cancelled ? s.done : !above.done;
		const key = this.subKey(s);
		if (this.subtaskToggles.has(key)) return !s.done;
		return s.done || (!this.subtasksKeptOpen.has(key) && this.completedByChildren(s));
	}

	/** The draft just ticked the last open sub-task under `s`, so `s` is done too. */
	private completedByChildren(s: Task): boolean {
		const active = s.subtasks.filter((c) => !c.cancelled);
		if (s.isBlocked || !active.some((c) => !c.done && this.subtaskIsDone(c))) return false;
		return active.every((c) => this.subtaskIsDone(c));
	}

	/** This draft just completed the last open sub-task, so the parent is done too. */
	private childrenJustCompleted(): boolean {
		if (this.keepParentOpen || this.doneToggled || this.task.done || this.task.isBlocked || this.newSubtasks.length) return false;
		const active = this.task.subtasks.filter((s) => !s.cancelled);
		if (!active.length || !active.some((s) => !s.done && this.subtaskIsDone(s))) return false;
		return active.every((s) => this.subtaskIsDone(s));
	}

	private checkClass(): string {
		const lockedMain = this.lockedMain();
		const effectivelyDone = this.task.done !== this.doneToggled || this.childrenJustCompleted();
		// completing wins; reopening drops `[/]` and keeps the half circle only while a sub-task stays done
		const started = this.task.inProgress && !this.task.done && !this.doneToggled;
		const inProgress = !effectivelyDone && showsAsInProgress({ ...this.task, done: false, inProgress: started }, (s) => this.subtaskIsDone(s));
		const showCancelled = this.task.cancelled && !this.doneToggled;
		return `tdt-check p${this.draft.priority}${effectivelyDone ? " is-done" : ""}${showCancelled ? " is-cancelled" : ""}${lockedMain ? " is-blocked" : ""}${inProgress ? " is-in-progress" : ""}`;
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
		const scroll = this.preserveScroll ? el.scrollTop : (this.historyScroll[this.historyAt] ?? 0);
		this.preserveScroll = true;
		this.unbindTitle?.();
		this.unbindTitle = undefined;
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
		setIcon(check.createSpan({ cls: "tdt-check-mark" }), task.cancelled && !this.doneToggled ? "minus" : "check");
		check.addEventListener("click", () => {
			if (lockedMain) {
				new Notice(t("task.completeBlocked"));
				return;
			}
			if (this.childrenJustCompleted()) {
				this.keepParentOpen = true;
				this.refresh();
				return;
			}
			this.doneToggled = !this.doneToggled;
			this.refresh();
		});
		void effectivelyDone;
		const title = head.createEl("textarea", { cls: "tdt-detail-title", attr: { rows: "1", enterkeyhint: "done" } });
		title.value = d.title;
		const unbindSize = bindTitleField(title);
		let links = new Component();
		links.load();
		const unbindPreview = bindTitlePreview(title, (host, text) => {
			links.unload();
			links = new Component();
			links.load();
			renderInline(host, text, this.app, task.path, links);
		});
		this.unbindTitle = () => {
			unbindSize();
			unbindPreview();
			links.unload();
		};
		title.addEventListener("input", () => {
			d.title = title.value;
			// Rewriting the name reconnects it to the schedule. The words stay; the chips follow.
			this.scheduleLink = scheduleFromTitle(d.title, d, this.scheduleLink);
			if (d.recurrence.trim()) d.deadline = "";
			this.afterPick();
		});
		const titleLinks = attachLinkSuggest(this.app, title, task.path);
		title.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !e.isComposing && !titleLinks.busy()) {
				e.preventDefault();
				void this.save();
			}
		});
		const link = titleNoteLink(d.title) ?? titleNoteLink(task.titleRaw);
		if (link) {
			const openNote = head.createEl("button", {
				cls: "clickable-icon tdt-detail-more",
				type: "button",
				attr: { "aria-label": t("task.openNote"), title: `${t("task.openNote")} · ${link}` },
			});
			setIcon(openNote, "file-text");
			openNote.addEventListener("click", () => {
				void this.app.workspace.openLinkText(link, task.path, false);
				this.close();
			});
		}
		if (this.history.length > 1) this.drawHistory(head);
		const more = head.createEl("button", { cls: "clickable-icon tdt-detail-more", type: "button", attr: { "aria-label": t("detail.more") } });
		setIcon(more, "more-horizontal");
		more.addEventListener("click", (e) => this.openMoreMenu(e));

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
				fitTextarea(desc, 280);
			};
			desc.addEventListener("input", () => {
				d.description = desc.value;
				this.updateButtons();
				grow();
			});
			attachLinkSuggest(this.app, desc, task.path);
			window.setTimeout(grow, 0);
			if (this.focusAfter === "desc") focusTarget = desc;
		}

		// ------------------------------------------------------ properties
		const props = el.createDiv({ cls: "tdt-props" });
		this.renderProps = () => this.drawProps(props);
		this.renderProps();

		// -------------------------------------------------------- subtasks
		const completing = !task.done && this.doneToggled;
		const reopening = task.done && this.doneToggled && !task.cancelled;
		const subDone = (s: Task) => this.subtaskIsDone(s);
		const doneCount = task.subtasks.filter(subDone).length + (completing ? this.newSubtasks.length : 0);
		const subTotal = task.subtasks.length + this.newSubtasks.length;
		let addSub!: HTMLInputElement;
		this.fold(
			el,
			"sub",
			subTotal > 0 || this.activeSecs.has("sub"),
			t("task.subtasks"),
			subTotal ? `${doneCount}/${subTotal}` : "",
			(subSec) => {
				const renderSub = (into: HTMLElement, s: Task, depth: number) => {
					const isDone = subDone(s);
					const showCancelled = s.cancelled && isDone;
					// every level, threaded to its parent as in the list
					const wrap = into.createDiv({ cls: depth ? "tdt-item is-sub" : "tdt-item is-sub is-root" });
					if (depth) wrap.style.setProperty("--tdt-depth", String(depth));
					const r = wrap.createDiv({ cls: `tdt-sub${isDone ? " is-done" : ""}${showCancelled ? " is-cancelled" : ""}${isDone !== s.done ? " is-pending" : ""}` });
					const lockedSub = !isDone && s.isBlocked;
					const childProgress = showsAsInProgress({ ...s, done: isDone, inProgress: s.inProgress && !this.subtaskToggles.has(this.subKey(s)) }, (c) => this.subtaskIsDone(c));
					const c = r.createEl("button", {
						cls: `tdt-check p${s.priority}${isDone ? " is-done" : ""}${showCancelled ? " is-cancelled" : ""}${lockedSub ? " is-blocked" : ""}${childProgress ? " is-in-progress" : ""}`,
						attr: { "aria-disabled": String(lockedSub), ...(lockedSub ? { "aria-label": `${t("task.blocked")}: ${blockerNames(s)}` } : {}) },
						type: "button",
					});
					setIcon(c.createSpan({ cls: "tdt-check-mark" }), showCancelled ? "minus" : "check");
					c.addEventListener("click", () => {
						if (completing || reopening) return;
						// a tick further up decides for everything under it
						for (let p = s.parent; p && p !== task; p = p.parent) if (this.subtaskToggles.has(this.subKey(p))) return;
						if (lockedSub) {
							new Notice(t("task.completeBlocked"));
							return;
						}
						const key = this.subKey(s);
						if (this.subtaskToggles.has(key)) this.subtaskToggles.delete(key);
						else if (this.subtasksKeptOpen.has(key)) this.subtasksKeptOpen.delete(key);
						else if (!s.done && isDone) this.subtasksKeptOpen.add(key); // ticked by its children: hold it open
						else this.subtaskToggles.add(key);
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
					if (!s.subtasks.length) return;
					wrap.addClass("is-open");
					const kids = wrap.createDiv({ cls: "tdt-children" });
					for (const k of s.subtasks) renderSub(kids, k, depth + 1);
				};
				for (const s of task.subtasks) renderSub(subSec, s, 0);
				this.newSubtasks.forEach((title2, idx) => {
					const r = subSec.createDiv({ cls: `tdt-sub is-pending is-new${completing ? " is-done" : ""}` });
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
		new TaskPicker(this.app, items, t("task.dep.pick"), (picked) => {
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
		if (task.recurrence && this.plugin.settings.habitsFolder && parseRecurrence(task.recurrence)) {
			menu.addItem((i) =>
				i
					.setTitle(t("task.openHabit"))
					.setIcon("repeat")
					.onClick(() => {
						void openHabit(this.plugin, task);
						this.close();
					}),
			);
		}
		menu.addItem((i) =>
			i
				.setTitle(t("task.openSource"))
				.setIcon("file-text")
				.onClick(() => {
					void openTaskSource(this.app, task);
					this.close();
				}),
		);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle(t("task.delete"))
				.setIcon("trash-2")
				.onClick(() => {
					void (async () => {
						const plan = this.ed.deletionNotes([task]);
						const choice = await confirmTaskDelete(this.app, { count: 1, notes: plan.notes, shared: plan.shared, habits: this.ed.deletionHabits([task]) });
						if (!choice) return;
						void this.ed.run(async () => {
							await this.ed.delete(task, choice.notes, choice.habits);
							this.discarding = true;
							this.close();
						});
					})();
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

	/** One chip per property; each opens its own picker. */
	private drawProps(box: HTMLElement): void {
		box.empty();
		drawTaskProps(box, { draft: this.draft, plugin: this.plugin, app: this.app, onChange: () => this.afterPick(), note: this.noteAttach });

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
