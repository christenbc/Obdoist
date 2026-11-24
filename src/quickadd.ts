import { App, Modal, Notice, prepareFuzzySearch, setIcon } from "obsidian";
import { setLabelsInTitle } from "./codec";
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
import { norm } from "./query";
import { setParentInTitle } from "./projecttoken";
import { attachLinkSuggest } from "./views/LinkSuggest";
import { attachParentSuggest } from "./views/ParentSuggest";
import { attachProjectSuggest } from "./views/ProjectSuggest";
import { attachTagSuggest } from "./views/TagSuggest";
import { drawTaskProps, parseLabels, type NoteAttach, type PropDraft } from "./views/TaskProps";
import { openPopover, popItem } from "./views/Popover";
import { autosizeTextarea, bindTitleField } from "./views/titlefield";
import { fitModalToViewport } from "./views/viewport";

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

interface Parsed {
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

	text = text.replace(/(^|\s)p([1-4])(?=\s|$)/i, (_, pre, p) => {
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
	text = text.replace(/(^|\s)\+([^\s+]+)(?=\s|$)/, (all, pre, name: string) => {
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

export class QuickAddModal extends Modal {
	private manual: Partial<Parsed> = {};
	/** When set, the recognised date words stay in the saved name. The date still applies. */
	private keepWords = false;
	private input!: HTMLTextAreaElement;
	private keepEl?: HTMLElement;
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
		this.unbindTitle = bindTitleField(this.input);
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
		this.keepEl = contentEl.createDiv({ cls: "tdt-keep-words" });

		const descWrap = contentEl.createDiv({ cls: "tdt-desc-wrap" });
		const openDesc = () => {
			descWrap.empty();
			const desc = descWrap.createEl("textarea", { cls: "tdt-detail-desc tdt-desc-text", attr: { placeholder: t("task.desc.ph"), rows: "1" } });
			this.descEl = desc;
			const grow = () => {
				desc.style.height = "auto";
				desc.style.height = `${Math.min(desc.scrollHeight, 280)}px`;
			};
			desc.addEventListener("input", grow);
			this.descLinks = attachLinkSuggest(this.app, desc);
			setTimeout(() => {
				grow();
				desc.focus();
			}, 0);
		};
		const addDesc = descWrap.createEl("button", { cls: "tdt-ghost-btn", type: "button" });
		setIcon(addDesc.createSpan({ cls: "tdt-ico" }), "align-left");
		addDesc.createSpan({ text: t("detail.addDescription") });
		addDesc.addEventListener("click", openDesc);

		this.propsEl = contentEl.createDiv({ cls: "tdt-props" });
		this.input.addEventListener("input", () => this.sync());

		const footer = contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const add = footer.createEl("button", { cls: "mod-cta", text: t("addTask"), type: "button" });
		cancel.addEventListener("click", () => this.close());
		add.addEventListener("click", () => void this.submit());
		const onEnter = (e: KeyboardEvent) => {
			if (e.target instanceof HTMLButtonElement) return;
			if (this.titleLinks?.busy() || this.titleTags?.busy() || this.titleProjects?.busy() || this.titleParents?.busy() || this.descLinks?.busy()) return; // Enter picks a suggestion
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
		if (!this.plugin.index.built) {
			void this.plugin.index.ensureBuilt().then(() => {
				if (this.input?.isConnected) this.sync();
			});
		}
		setTimeout(() => this.input.focus(), 30);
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
			setTimeout(() => input.focus(), 0);
		}, { width: 320 });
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
		const ed = this.plugin.editor;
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
			}),
		);
		if (path) {
			new Notice(t("task.written", path));
			this.close();
		}
	}

	private unfit?: () => void;

	onClose(): void {
		this.unbindTitle?.();
		this.unfit?.();
		this.contentEl.empty();
	}
}
