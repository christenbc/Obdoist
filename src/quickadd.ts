import { App, Component, Modal, Notice, prepareFuzzySearch, setIcon } from "obsidian";
import { setLabelsInTitle } from "./codec";
import type { NewTask } from "./editor";
import { parseNatural } from "./dates";
import { t } from "./i18n";
import type ObdoistPlugin from "./main";
import type { PendingFile } from "./tasknotes";
import type { SectionRef } from "./editor";
import { matchGoalName } from "./goals";
import { findMember, type Member } from "./members";
import type { Priority, ReminderOffset, Task } from "./model";
import { remindersEqual } from "./reminders";
import { matchParent, matchProject, plainTitle, type ParentCandidate } from "./parentmatch";
import { wouldCycle } from "./deps";
import { norm } from "./query";
import { setParentInTitle } from "./projecttoken";
import { attachLinkSuggest } from "./views/LinkSuggest";
import { attachParentSuggest } from "./views/ParentSuggest";
import { attachProjectSuggest } from "./views/ProjectSuggest";
import { attachTagSuggest } from "./views/TagSuggest";
import { TaskPicker } from "./views/TaskPicker";
import { drawTaskProps, parseLabels, watchFilePaste, type NoteAttach, type PropDraft } from "./views/TaskProps";
import { openPopover, popItem } from "./views/Popover";
import { renderInline } from "./inline";
import { inboxFileOf } from "./settings";
import { autosizeTextarea, bindTitleField, bindTitlePreview, fitTextarea } from "./views/titlefield";
import { fitModalToViewport } from "./views/viewport";
import { armAddedLink, clearPlaceLink } from "./views/relocate";

export interface QuickAddPrefill {
	due?: string;
	time?: string;
	project?: string;
	label?: string;
	parentTitle?: string;
	section?: SectionRef | null;
	/** goal note name */
	goal?: string;
}

export interface Parsed {
	title: string;
	/** Title after tokens such as `p1` are read, with the date words still in it. */
	titleWithDates: string;
	/** Date, time and repeat phrases that `title` no longer contains. */
	removed: string[];
	due?: string;
	time?: string;
	priority?: Priority;
	recurrence?: string;
	/** project note name (from `@name` or the dialog field) */
	project?: string;
	/** task `/name` nests under */
	parentKey?: string;
	parentTitle?: string;
	/** project of that parent task; absent when the parent lives in the inbox */
	parentProject?: string;
	labels: string[];
	/** deadline (📅): only set from the dialog field */
	deadline?: string;
	/** member note name (from `+name` or the dialog field) */
	assignee?: string;
	/** goal note name (from `~name` or the dialog field) */
	goal?: string;
	/** set from the chip. Absent until the chip is edited; the dialog starts from the setting. */
	reminders?: ReminderOffset[];
}

/** `@5pm` and `@17:00` are times, not project names, unless a project is called exactly that. */
function isTimeToken(name: string): boolean {
	return /^\d{1,2}(:\d{2})?\s*(am|pm)$/i.test(name) || /^\d{1,2}:\d{2}$/.test(name);
}

export function parseQuick(input: string, projects: string[], members: Member[] = [], now = new Date(), tasks: ParentCandidate[] = [], goals: string[] = []): Parsed {
	let text = input;
	let priority: Priority | undefined;
	let project: string | undefined;
	let goal: string | undefined;

	text = text.replace(/(^|\s)p([1-4])(?=\s|$)/i, (_: string, pre: string, p: string) => {
		priority = Number(p) as Priority;
		return pre;
	});
	// `@name` files the task in that project. Exact name, or a prefix with spaces
	// ignored (`@web` → "Web launch"). Quoted when the name has spaces. A time
	// (`@5pm`, `@17:00`) stays for the date parser unless a project is called that.
	text = text.replace(/(^|\s)@(?:"([^"]+)"|'([^']+)'|([^\s@/]+))(?=\s|$)/g, (all, pre: string, dq?: string, sq?: string, bare?: string) => {
		const name = (dq ?? sq ?? bare ?? "").trim();
		if (!name) return all;
		if (!dq && !sq && isTimeToken(name)) {
			const exact = projects.find((p) => p.toLowerCase() === name.toLowerCase());
			if (!exact) return all;
			project = exact;
			return pre;
		}
		const hit = matchProject(projects, name);
		if (!hit) return all;
		project = hit;
		return pre;
	});
	// `/name` nests the new task under that task. With an `@project` on the line,
	// only a task in that project matches. The last `/` wins.
	let parent: ParentCandidate | undefined;
	text = text.replace(/(^|\s)\/(?:"([^"]+)"|'([^']+)'|([^\s/]+))(?=\s|$)/g, (all, pre: string, dq?: string, sq?: string, bare?: string) => {
		const name = (dq ?? sq ?? bare ?? "").trim();
		if (!name) return all;
		const hit = matchParent(tasks, name, project);
		if (!hit) return all;
		parent = hit;
		return pre;
	});
	// `~name` aligns the task to a goal. Exact name, a prefix, or one word of the note name.
	// An unknown name stays in the title. The last `~` wins.
	text = text.replace(/(^|\s)~(?:"([^"]+)"|'([^']+)'|([^\s~]+))(?=\s|$)/g, (all, pre: string, dq?: string, sq?: string, bare?: string) => {
		const name = (dq ?? sq ?? bare ?? "").trim();
		if (!name) return all;
		const hit = matchGoalName(goals, name);
		if (!hit) return all;
		goal = hit;
		return pre;
	});
	// +name assigns to a member (exact or by prefix); an unknown name stays in the title
	let assignee: string | undefined;
	text = text.replace(/(^|\s)\+([^\s+]+)(?=\s|$)/, (all: string, pre: string, name: string) => {
		const m = findMember(members, name);
		if (!m) return all;
		assignee = m.note;
		return pre;
	});
	const beforeDates = text.replace(/\s+/g, " ").trim();
	const nl = parseNatural(beforeDates, now);
	const title = nl.text.replace(/\s+/g, " ").trim();
	const labels = [...title.matchAll(/(?:^|\s)#([^\s#.,;:!?'"()[\]{}]+)/gu)].map((m) => m[1]);
	return {
		title,
		titleWithDates: beforeDates,
		removed: nl.removed,
		due: nl.due,
		time: nl.time,
		priority,
		recurrence: nl.recurrence,
		project,
		parentKey: parent?.key,
		parentTitle: parent?.title,
		parentProject: parent?.project,
		labels,
		assignee,
		goal,
	};
}

/** Non-empty lines of a paste, without a leading list marker or checkbox. */
export function pastedTaskLines(text: string): string[] {
	return text.split(/\r?\n/).map(stripListMarker).filter(Boolean);
}

function stripListMarker(line: string): string {
	let s = line.trim();
	s = s.replace(/^(?:[-*+•–—]|\d+[.)])\s+/, "");
	s = s.replace(/^\[[ xX/!]\]\s+/, "");
	return s.trim();
}

function escapeRegExp(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasLabel(text: string, label: string): boolean {
	return new RegExp(`(?:^|\\s)#${escapeRegExp(label)}(?=\\s|$)`, "u").test(text);
}

/** Dialog labels the line does not already carry, appended so quick add can read them. */
export function withSharedLabels(line: string, labels: string[]): string {
	let text = line;
	for (const label of labels) {
		if (!label || hasLabel(text, label)) continue;
		text = `${text} #${label}`;
	}
	return text;
}

export interface PasteContext {
	projects: string[];
	members: Member[];
	now: Date;
	tasks: ParentCandidate[];
	goals: string[];
	defaultReminders: ReminderOffset[];
}

/**
 * One pasted line as its own task. A chip the user set wins over the line.
 * Otherwise a token on the line wins over the dialog. The dialog's parent,
 * project, date and the rest fill whatever the line left open. A line that is
 * only a date keeps those words, so the task still has a name.
 */
export function mergePastedLine(line: string, dialog: Parsed, manual: Partial<Parsed>, ctx: PasteContext): Parsed | null {
	const parsed = parseQuick(withSharedLabels(line, dialog.labels), ctx.projects, ctx.members, ctx.now, ctx.tasks, ctx.goals);
	// Date words leave the name, unless that would leave no name at all (a line that is only a date).
	const title = setLabelsInTitle(parsed.title, []).trim() ? parsed.title : parsed.titleWithDates;
	if (!title.trim()) return null;
	const fromLine = parsed.parentKey !== undefined;
	const parentKey = fromLine ? parsed.parentKey : dialog.parentKey;
	const parentTitle = fromLine ? parsed.parentTitle : dialog.parentTitle;
	const parentProject = fromLine ? parsed.parentProject : dialog.parentProject;
	const nested = parentKey !== undefined || !!parentTitle;
	const recurrence = manual.recurrence !== undefined ? dialog.recurrence : parsed.recurrence ?? dialog.recurrence;
	const due = manual.due !== undefined ? dialog.due : parsed.due ?? dialog.due;
	const reminders = !due
		? []
		: manual.reminders !== undefined || due === dialog.due
			? (dialog.reminders ?? []).map((r) => ({ ...r }))
			: ctx.defaultReminders.map((r) => ({ ...r }));
	return {
		...parsed,
		title: setLabelsInTitle(title, parsed.labels),
		due,
		deadline: recurrence?.trim() ? undefined : dialog.deadline,
		time: manual.time !== undefined ? dialog.time : parsed.time ?? dialog.time,
		priority: manual.priority !== undefined ? dialog.priority : parsed.priority ?? dialog.priority,
		recurrence,
		project: nested ? parentProject : manual.project !== undefined ? dialog.project : parsed.project ?? dialog.project,
		parentKey,
		parentTitle,
		parentProject,
		assignee: manual.assignee !== undefined ? dialog.assignee : parsed.assignee ?? dialog.assignee,
		goal: manual.goal !== undefined ? dialog.goal : parsed.goal ?? dialog.goal,
		labels: parsed.labels,
		reminders,
	};
}

type DepKind = "sub" | "blockedBy" | "blocks";

export class QuickAddModal extends Modal {
	private manual: Partial<Parsed> = {};
	/** When set, the recognised date words stay in the saved name. The date still applies. */
	private keepWords = false;
	private input!: HTMLTextAreaElement;
	private keepEl?: HTMLElement;
	private pasteEl?: HTMLElement;
	/** Lines of a multi-line paste waiting for the user to choose. */
	private pasteLines: string[] | null = null;
	private unbindTitle?: () => void;
	private descEl?: HTMLTextAreaElement;
	private propsEl!: HTMLElement;
	private titleLinks?: { busy(): boolean };
	private titleTags?: { busy(): boolean };
	private titleProjects?: { busy(): boolean };
	private titleParents?: { busy(): boolean };
	private descLinks?: { busy(): boolean };
	/** Task chosen from the `/` suggestions, when two tasks share a title. */
	private parentPick?: string;
	// -- sub-tasks and dependencies, written with the task on Add
	private subtasks: string[] = [];
	/** tasks the new one waits on (`⛔`) */
	private blockers: Task[] = [];
	/** tasks the new one blocks */
	private blocks: Task[] = [];
	/** sections the user opened before adding anything to them */
	private openDeps = new Set<DepKind>();
	private depsEl!: HTMLElement;
	private subInput?: HTMLInputElement;
	/** files and "create note" queued until Add */
	private noteAttach: NoteAttach = {
		files: [],
		makeNote: false,
		title: () => this.effective().title,
		add: (files) => {
			this.noteAttach.files.push(...files);
			this.sync();
		},
		remove: (i) => {
			this.noteAttach.files.splice(i, 1);
			this.sync();
		},
		toggleNote: () => {
			this.noteAttach.makeNote = !this.noteAttach.makeNote;
			this.sync();
		},
	};

	constructor(app: App, private plugin: ObdoistPlugin, private prefill: QuickAddPrefill = {}) {
		super(app);
	}

	private parentCandidates(): ParentCandidate[] {
		return this.plugin.index.all.map((t) => ({ key: t.key, title: t.title, project: t.project, done: t.done || t.cancelled }));
	}

	/** The suggestion's task wins when it is the same title the line resolved to. */
	private withParentPick(p: Parsed): Parsed {
		if (!this.parentPick) return p;
		const chosen = this.parentCandidates().find((t) => t.key === this.parentPick);
		if (!chosen || !p.parentTitle || plainTitle(chosen.title).toLowerCase() !== plainTitle(p.parentTitle).toLowerCase()) {
			this.parentPick = undefined;
			return p;
		}
		return { ...p, parentKey: chosen.key, parentTitle: chosen.title, parentProject: chosen.project };
	}

	private effective(): Parsed {
		const p = this.parsed();
		const m = this.manual;
		const nested = p.parentKey !== undefined;
		const recurrence = m.recurrence !== undefined ? m.recurrence || undefined : p.recurrence;
		const due = m.due !== undefined ? m.due || undefined : p.due ?? this.prefill.due;
		return {
			...p,
			title: this.keepWords ? p.titleWithDates : p.title,
			due,
			deadline: recurrence?.trim() ? undefined : m.deadline || undefined,
			time: m.time !== undefined ? m.time || undefined : p.time ?? this.prefill.time,
			priority: m.priority !== undefined ? m.priority : p.priority,
			recurrence,
			project: nested ? p.parentProject : m.project !== undefined ? m.project || undefined : p.project ?? this.prefill.project,
			parentKey: p.parentKey,
			parentTitle: p.parentTitle,
			parentProject: p.parentProject,
			assignee: m.assignee !== undefined ? m.assignee || undefined : p.assignee,
			goal: m.goal !== undefined ? m.goal || undefined : p.goal ?? this.prefill.goal,
			labels: p.labels,
			// default reminders only apply once the task has a date
			reminders: m.reminders !== undefined ? m.reminders : due ? this.plugin.settings.defaultReminders.map((r) => ({ ...r })) : [],
		};
	}

	private pasteContext(): PasteContext {
		return {
			projects: this.plugin.index.projectNames(),
			members: this.plugin.index.members,
			now: new Date(),
			tasks: this.parentCandidates(),
			goals: this.plugin.index.goals.map((g) => g.note),
			defaultReminders: this.plugin.settings.defaultReminders,
		};
	}

	private resolveParent(e: Parsed): Task | undefined {
		const all = this.plugin.index.all;
		const byKey = e.parentKey ? all.find((t) => t.key === e.parentKey) : undefined;
		if (byKey) return byKey;
		if (!e.parentTitle) return undefined;
		const again = matchParent(this.parentCandidates(), plainTitle(e.parentTitle), e.parentProject);
		return again ? all.find((t) => t.key === again.key) : undefined;
	}

	onOpen(): void {
		const { contentEl } = this;
		this.modalEl.addClass("tdt-modal", "tdt-quickadd");
		this.unfit = fitModalToViewport(this);
		contentEl.empty();

		this.input = contentEl.createEl("textarea", { cls: "tdt-qa-title", attr: { placeholder: t("task.title.ph"), rows: "1", enterkeyhint: "done" } });
		if (this.prefill.label) this.input.value = `#${this.prefill.label} `;
		const unbindSize = bindTitleField(this.input);
		let links = new Component();
		links.load();
		const unbindPreview = bindTitlePreview(
			this.input,
			(host, text) => {
				links.unload();
				links = new Component();
				links.load();
				renderInline(host, text, this.app, inboxFileOf(this.plugin.settings.inboxFile), links);
			},
			true,
		);
		this.unbindTitle = () => {
			unbindSize();
			unbindPreview();
			links.unload();
		};
		this.titleLinks = attachLinkSuggest(this.app, this.input);
		this.titleTags = attachTagSuggest(this.plugin, this.input, true);
		this.titleProjects = attachProjectSuggest(this.plugin, this.input);
		this.titleParents = attachParentSuggest(
			this.plugin,
			this.input,
			() => (this.manual.project !== undefined ? this.manual.project || undefined : this.prefill.project),
			(key) => {
				this.parentPick = key;
			},
		);
		this.pasteEl = contentEl.createDiv({ cls: "tdt-paste-offer" });
		this.input.addEventListener("paste", (e) => {
			const lines = pastedTaskLines(e.clipboardData?.getData("text/plain") ?? "");
			if (lines.length < 2) return;
			e.preventDefault();
			this.showPasteOffer(lines);
		});
		this.keepEl = contentEl.createDiv({ cls: "tdt-keep-words" });

		const descWrap = contentEl.createDiv({ cls: "tdt-desc-wrap" });
		const openDesc = () => {
			descWrap.empty();
			const desc = descWrap.createEl("textarea", { cls: "tdt-detail-desc tdt-desc-text", attr: { placeholder: t("task.desc.ph"), rows: "1" } });
			this.descEl = desc;
			const grow = () => {
				fitTextarea(desc, 280);
			};
			desc.addEventListener("input", grow);
			this.descLinks = attachLinkSuggest(this.app, desc);
			window.setTimeout(() => {
				grow();
				desc.focus();
			}, 0);
		};
		const addDesc = descWrap.createEl("button", { cls: "tdt-ghost-btn", type: "button" });
		setIcon(addDesc.createSpan({ cls: "tdt-ico" }), "align-left");
		addDesc.createSpan({ text: t("detail.addDescription") });
		addDesc.addEventListener("click", openDesc);

		this.propsEl = contentEl.createDiv({ cls: "tdt-props" });
		this.depsEl = contentEl.createDiv({ cls: "tdt-qa-deps" });
		this.input.addEventListener("input", () => this.sync());

		const footer = contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const add = footer.createEl("button", { cls: "mod-cta", text: t("addTask"), type: "button" });
		cancel.addEventListener("click", () => this.close());
		add.addEventListener("click", () => void this.submit());
		const onEnter = (e: KeyboardEvent) => {
			if ((e.target as Node | null)?.instanceOf(HTMLButtonElement)) return;
			if (this.titleLinks?.busy() || this.titleTags?.busy() || this.titleProjects?.busy() || this.titleParents?.busy() || this.descLinks?.busy()) return; // Enter picks a suggestion
			if (this.pasteLines?.length && e.key === "Enter") {
				e.preventDefault();
				return;
			}
			if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.target !== this.descEl) {
				e.preventDefault();
				void this.submit();
			} else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				void this.submit();
			}
		};
		contentEl.addEventListener("keydown", onEnter);

		this.unwatchPaste = watchFilePaste(this.containerEl, this.noteAttach);
		this.sync();
		this.drawDeps();
		if (!this.plugin.index.built) {
			void this.plugin.index.ensureBuilt().then(() => {
				if (this.input?.isConnected) this.sync();
			});
		}
		window.setTimeout(() => this.input.focus(), 30);
	}

	/** What the chips show: the title's natural language, unless a chip was edited. */
	private propDraft(): PropDraft {
		const e = this.effective();
		return {
			date: e.due ?? "",
			deadline: e.deadline ?? "",
			time: e.time ?? "",
			priority: e.priority ?? 4,
			assignee: e.assignee ?? "",
			project: e.project ?? "",
			goal: e.goal ?? "",
			recurrence: e.recurrence ?? "",
			labels: e.labels.map((l) => `#${l}`).join(" "),
			parent: e.parentTitle ? plainTitle(e.parentTitle) : "",
			reminders: (e.reminders ?? []).map((r) => ({ ...r })),
		};
	}

	/** A chip changed one field. Only that field stops following the title. */
	private applyProps(draft: PropDraft): void {
		const before = this.effective();
		if (draft.date !== (before.due ?? "")) this.manual.due = draft.date;
		if (draft.deadline !== (before.deadline ?? "")) this.manual.deadline = draft.deadline;
		if (draft.time !== (before.time ?? "")) this.manual.time = draft.time;
		if (draft.priority !== (before.priority ?? 4)) this.manual.priority = draft.priority;
		if (draft.recurrence !== (before.recurrence ?? "")) {
			this.manual.recurrence = draft.recurrence;
			if (draft.recurrence.trim()) this.manual.deadline = "";
		}
		if (!before.parentKey && draft.project !== (before.project ?? "")) this.manual.project = draft.project;
		if (draft.assignee !== (before.assignee ?? "")) this.manual.assignee = draft.assignee;
		if (draft.goal !== (before.goal ?? "")) this.manual.goal = draft.goal;
		if (!remindersEqual(draft.reminders, before.reminders ?? [])) this.manual.reminders = draft.reminders.map((r) => ({ ...r }));
		const next = parseLabels(draft.labels);
		if (next.join("\0") !== before.labels.join("\0")) {
			this.input.value = setLabelsInTitle(this.input.value, next);
			autosizeTextarea(this.input);
		}
		this.sync();
	}

	/** The line as quick add reads it, before a chip overrides a field. */
	private parsed(): Parsed {
		return this.withParentPick(parseQuick(this.input?.value ?? "", this.plugin.index.projectNames(), this.plugin.index.members, new Date(), this.parentCandidates(), this.plugin.index.goals.map((g) => g.note)));
	}

	/**
	 * Date words leave the name on save. This offers to put them back while the
	 * date, time and repeat chips stay filled from those same words.
	 */
	private drawKeep(): void {
		const el = this.keepEl;
		if (!el) return;
		const removed = this.parsed().removed;
		el.empty();
		if (!removed.length) {
			this.keepWords = false;
			return;
		}
		const phrase = removed.join(" · ");
		const on = this.keepWords;
		const btn = el.createEl("button", {
			cls: on ? "tdt-ghost-btn is-on" : "tdt-ghost-btn",
			type: "button",
			attr: {
				"aria-pressed": on ? "true" : "false",
				title: t(on ? "task.keepWords.on.tip" : "task.keepWords.tip"),
			},
		});
		setIcon(btn.createSpan({ cls: "tdt-ico" }), "quote");
		btn.createSpan({ text: t(on ? "task.keepWords.on" : "task.keepWords", phrase) });
		btn.addEventListener("click", () => {
			this.keepWords = !this.keepWords;
			this.sync();
		});
	}

	private sync(): void {
		this.drawKeep();
		if (!this.propsEl) return;
		const draft = this.propDraft();
		this.propsEl.empty();
		drawTaskProps(this.propsEl, {
			draft,
			plugin: this.plugin,
			app: this.app,
			onChange: () => this.applyProps(draft),
			onPickParent: (anchor) => this.openParentPicker(anchor),
			note: this.noteAttach,
		});
		this.drawDepAdders(this.propsEl);
	}

	// ------------------------------------------------- sub-tasks and dependencies

	private depActive(kind: DepKind): boolean {
		const items = kind === "sub" ? this.subtasks : kind === "blockedBy" ? this.blockers : this.blocks;
		return items.length > 0 || this.openDeps.has(kind);
	}

	/** Next to the chips: one button for each section that is still empty. */
	private drawDepAdders(box: HTMLElement): void {
		const adder = (icon: string, text: string, go: () => void) => {
			const b = box.createEl("button", { cls: "tdt-prop is-empty is-add", type: "button" });
			setIcon(b.createSpan({ cls: "tdt-ico" }), icon);
			b.createSpan({ cls: "tdt-prop-text", text });
			b.addEventListener("click", go);
		};
		if (!this.depActive("sub")) {
			adder("plus", t("detail.addSubtask"), () => {
				this.openDeps.add("sub");
				this.redrawDeps(true);
			});
		}
		if (!this.depActive("blockedBy")) adder("plus", t("detail.addBlocker"), () => this.pickDep("blockedBy"));
		if (!this.depActive("blocks")) adder("plus", t("detail.addBlocks"), () => this.pickDep("blocks"));
	}

	/** Something changed in the lists: redraw the chips' add buttons and the sections. */
	private redrawDeps(focusSub = false): void {
		this.sync();
		this.drawDeps(focusSub);
	}

	private drawDeps(focusSub = false): void {
		const box = this.depsEl;
		if (!box) return;
		box.empty();
		this.subInput = undefined;

		if (this.depActive("sub")) {
			this.section(box, t("task.subtasks"), this.subtasks.length ? String(this.subtasks.length) : "", (body) => {
				this.subtasks.forEach((title, idx) => {
					const r = body.createDiv({ cls: "tdt-sub is-pending is-new" });
					r.createSpan({ cls: "tdt-check is-new-mark" });
					r.createDiv({ cls: "tdt-sub-title", text: title });
					this.removeBtn(r, () => {
						this.subtasks.splice(idx, 1);
						this.redrawDeps();
					});
				});
				const input = body.createEl("input", { cls: "tdt-inline-input", type: "text", attr: { placeholder: t("task.addSub.ph") } });
				this.subInput = input;
				const links = attachLinkSuggest(this.app, input);
				input.addEventListener("keydown", (e) => {
					// Enter adds the sub-task; only Ctrl/Cmd+Enter reaches the dialog and saves it
					if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return;
					e.stopPropagation();
					if (e.isComposing || links.busy()) return;
					e.preventDefault();
					if (this.takeSubtaskInput()) this.redrawDeps(true);
				});
				if (focusSub) window.setTimeout(() => input.focus(), 0);
			});
		}
		if (this.depActive("blockedBy")) {
			this.section(box, t("task.blockedBy"), this.blockers.length ? String(this.blockers.length) : "", (body) => {
				for (const b of this.blockers) this.depRow(body, b, () => (this.blockers = this.blockers.filter((x) => x !== b)));
				this.addDepButton(body, "blockedBy");
			});
		}
		if (this.depActive("blocks")) {
			this.section(box, t("task.blocks"), this.blocks.length ? String(this.blocks.length) : "", (body) => {
				for (const b of this.blocks) this.depRow(body, b, () => (this.blocks = this.blocks.filter((x) => x !== b)));
				this.addDepButton(body, "blocks");
			});
		}
	}

	/** Move what is typed in the sub-task field into the list. False when it was empty. */
	private takeSubtaskInput(): boolean {
		const v = this.subInput?.value.trim();
		if (!v) return false;
		this.subtasks.push(v);
		if (this.subInput) this.subInput.value = "";
		return true;
	}

	private section(parent: HTMLElement, title: string, count: string, build: (body: HTMLElement) => void): void {
		const sec = parent.createDiv({ cls: "tdt-fold" });
		const head = sec.createEl("button", { cls: "tdt-fold-head", type: "button", attr: { "aria-expanded": "true" } });
		head.createSpan({ cls: "tdt-fold-title", text: title });
		if (count) head.createSpan({ cls: "tdt-fold-count", text: count });
		setIcon(head.createSpan({ cls: "tdt-fold-chev" }), "chevron-down");
		build(sec.createDiv({ cls: "tdt-fold-body" }));
		head.addEventListener("click", () => {
			sec.toggleClass("is-collapsed", !sec.hasClass("is-collapsed"));
			head.setAttr("aria-expanded", String(!sec.hasClass("is-collapsed")));
		});
	}

	private removeBtn(row: HTMLElement, onRemove: () => void): void {
		const x = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.dep.remove"), type: "button" } });
		setIcon(x, "x");
		x.addEventListener("click", onRemove);
	}

	private depRow(parent: HTMLElement, task: Task, onRemove: () => void): void {
		const r = parent.createDiv({ cls: "tdt-dep" });
		setIcon(r.createSpan({ cls: "tdt-ico" }), "circle");
		r.createDiv({ cls: "tdt-dep-title", text: plainTitle(task.title) });
		if (task.project) r.createSpan({ cls: "tdt-chip", text: task.project });
		this.removeBtn(r, () => {
			onRemove();
			this.redrawDeps();
		});
	}

	private addDepButton(parent: HTMLElement, kind: "blockedBy" | "blocks"): void {
		const b = parent.createEl("button", { cls: "tdt-link-btn", type: "button" });
		setIcon(b.createSpan({ cls: "tdt-ico" }), "plus");
		b.createSpan({ text: t("task.dep.add") });
		b.addEventListener("click", () => this.pickDep(kind));
	}

	/** Choose an open task this one waits on, or one it blocks. */
	private pickDep(kind: "blockedBy" | "blocks"): void {
		const taken = new Set<Task>([...this.blockers, ...this.blocks]);
		const items = this.plugin.index.all.filter((x) => !x.done && !taken.has(x));
		new TaskPicker(this.app, items, t(kind === "blockedBy" ? "task.dep.pick" : "task.blocks.pick"), (picked) => {
			// A blocks B and B blocks A: neither could ever be completed
			const cycle = kind === "blockedBy" ? this.blocks.some((c) => wouldCycle(c, picked)) : this.blockers.some((b) => wouldCycle(picked, b));
			if (cycle) {
				new Notice(t("task.dep.cycle"));
				return;
			}
			(kind === "blockedBy" ? this.blockers : this.blocks).push(picked);
			this.redrawDeps();
		}).open();
	}

	/** The task as it is in the index now: the dialog may have stayed open while a note changed. */
	private freshTask(task: Task): Task | undefined {
		const all = this.plugin.index.all;
		return all.find((x) => x.key === task.key && x.raw === task.raw) ?? all.find((x) => x.path === task.path && x.raw === task.raw);
	}

	private setParent(task: Task | null): void {
		this.parentPick = task?.key;
		this.input.value = setParentInTitle(this.input.value, task ? plainTitle(task.title) : null);
		this.input.dispatchEvent(new Event("input", { bubbles: true }));
	}

	private openParentPicker(anchor: HTMLElement): void {
		const current = this.effective();
		openPopover(anchor, (ctx) => {
			const field = ctx.pop.createDiv({ cls: "tdt-pop-field" });
			const input = field.createEl("input", { type: "text", attr: { placeholder: t("task.parent"), "aria-label": t("task.parent") } });
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
			const render = () => {
				list.empty();
				const q = input.value.trim();
				const prefer = current.project;
				let pool = this.plugin.index.all.filter((t) => !t.cancelled);
				if (q) {
					const fuzzy = prepareFuzzySearch(norm(q));
					const scored: { t: Task; score: number }[] = [];
					for (const t of pool) {
						const r = fuzzy(norm(plainTitle(t.title)));
						if (r) scored.push({ t, score: r.score });
					}
					scored.sort((a, b) => Number(b.t.project === prefer) - Number(a.t.project === prefer) || Number(a.t.done) - Number(b.t.done) || b.score - a.score);
					pool = scored.slice(0, 20).map((x) => x.t);
				} else {
					const open = pool.filter((t) => !t.done);
					const first = prefer ? open.filter((t) => t.project === prefer) : open;
					pool = (first.length ? first : open).slice(0, 12);
				}
				if (current.parentKey) popItem(list, { icon: "x", label: t("detail.clear"), onClick: () => { this.setParent(null); ctx.close(); } });
				for (const task of pool) {
					popItem(list, {
						icon: "corner-down-right",
						label: plainTitle(task.title),
						detail: task.project ?? t("task.inbox"),
						checked: task.key === current.parentKey,
						onClick: () => { this.setParent(task); ctx.close(); },
					});
				}
				ctx.place();
			};
			input.addEventListener("input", render);
			render();
			window.setTimeout(() => input.focus(), 0);
		}, { width: 320 });
	}

	/** Two ways to take a multi-line paste: sub-tasks of this dialog, or one task per line. */
	private showPasteOffer(lines: string[]): void {
		const el = this.pasteEl;
		if (!el) return;
		this.pasteLines = lines;
		el.empty();
		el.createDiv({ cls: "tdt-paste-ask", text: t("task.paste.ask", lines.length) });
		const row = el.createDiv({ cls: "tdt-paste-actions" });
		const sub = row.createEl("button", { cls: "tdt-paste-choice", type: "button" });
		setIcon(sub.createSpan({ cls: "tdt-ico" }), "indent");
		sub.createSpan({ text: t("task.paste.subtasks") });
		const many = row.createEl("button", { cls: "tdt-paste-choice", type: "button" });
		setIcon(many.createSpan({ cls: "tdt-ico" }), "list");
		many.createSpan({ text: t("task.paste.tasks", lines.length) });
		const dismiss = row.createEl("button", { cls: "clickable-icon", attr: { "aria-label": t("task.cancel"), type: "button" } });
		setIcon(dismiss, "x");
		sub.addEventListener("click", () => {
			this.subtasks.push(...lines);
			this.clearPasteOffer();
			this.redrawDeps();
			this.input.focus();
		});
		many.addEventListener("click", () => {
			const items = this.tasksFromPastedLines(lines);
			if (!items.length) return;
			this.clearPasteOffer();
			void this.createPastedTasks(items);
		});
		dismiss.addEventListener("click", () => {
			this.clearPasteOffer();
			this.input.focus();
		});
	}

	private clearPasteOffer(): void {
		this.pasteLines = null;
		this.pasteEl?.empty();
	}

	private tasksFromPastedLines(lines: string[]): NewTask[] {
		const dialog = this.effective();
		const ctx = this.pasteContext();
		const out: NewTask[] = [];
		for (const line of lines) {
			const e = mergePastedLine(line, dialog, this.manual, ctx);
			if (!e?.title) continue;
			const parent = this.resolveParent(e);
			out.push({
				title: e.title,
				due: e.due,
				deadline: e.deadline,
				assignee: e.assignee,
				goal: e.goal,
				time: e.time,
				priority: e.priority,
				reminders: e.reminders ?? [],
				recurrence: e.recurrence,
				project: parent ? parent.project : e.project,
				parent,
				section: !parent && e.project && e.project === this.prefill.project ? this.prefill.section : undefined,
			});
		}
		return out;
	}

	/** The dialog still has its own task to save: a name, a description, or something attached. */
	private holdsOwnTask(): boolean {
		const name = setLabelsInTitle(this.effective().title, []).trim();
		return !!name || !!this.descEl?.value.trim() || this.subtasks.length > 0 || this.blockers.length > 0 || this.blocks.length > 0 || this.noteAttach.files.length > 0 || this.noteAttach.makeNote;
	}

	private async createPastedTasks(items: NewTask[]): Promise<void> {
		const n = await this.plugin.editor.run(() => this.plugin.editor.addTasks(items));
		if (n === undefined) return;
		if (!this.holdsOwnTask()) this.close();
	}

	private async submit(): Promise<void> {
		const e = this.effective();
		if (!e.title) {
			this.input.focus();
			return;
		}
		let attachments: PendingFile[] | undefined;
		try {
			if (this.noteAttach.files.length) {
				attachments = await Promise.all(this.noteAttach.files.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() })));
			}
		} catch (err) {
			console.error("[obdoist]", err);
			new Notice(t("notice.writeFailed"));
			return;
		}
		const parent = this.resolveParent(e);
		this.takeSubtaskInput(); // what is typed in the sub-task field counts, even without Enter
		const blockedBy = this.blockers.map((b) => this.freshTask(b));
		const blocks = this.blocks.map((b) => this.freshTask(b));
		if (blockedBy.includes(undefined) || blocks.includes(undefined)) {
			new Notice(t("task.stale"));
			return;
		}
		const ed = this.plugin.editor;
		// the undo toast is the only notice: it also offers to open the place the task went to
		armAddedLink(this.plugin, parent ? parent.project : e.project);
		const path = await ed.run(() =>
			ed.addTask({
				title: e.title,
				due: e.due,
				deadline: e.deadline,
				assignee: e.assignee,
				goal: e.goal,
				time: e.time,
				priority: e.priority,
				reminders: e.reminders ?? [],
				recurrence: e.recurrence,
				description: this.descEl?.value.trim() || undefined,
				project: parent ? parent.project : e.project,
				parent,
				section: !parent && e.project && e.project === this.prefill.project ? this.prefill.section : undefined,
				attachments,
				makeNote: this.noteAttach.makeNote || undefined,
				subtasks: this.subtasks.length ? [...this.subtasks] : undefined,
				blockedBy: blockedBy.length ? (blockedBy as Task[]) : undefined,
				blocks: blocks.length ? (blocks as Task[]) : undefined,
			}),
		);
		clearPlaceLink();
		if (path) this.close();
	}

	private unfit?: () => void;
	private unwatchPaste?: () => void;

	onClose(): void {
		this.unwatchPaste?.();
		this.unbindTitle?.();
		this.unfit?.();
		this.contentEl.empty();
	}
}
