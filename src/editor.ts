import { App, Notice, TFile, normalizePath } from "obsidian";
import { blockEnd, classifyChild, directChildren, frontmatterEnd, indentWidth, isDoneStatus, isLabelName, parseFrontmatterParent, parseLine, patchLine, projectDescriptionAnchor, renameLabelInText, type ParsedLine, plainTextLine, scanHeadings, sectionDescriptionRange, type LinePatch, type ProjectColor } from "./codec";
import { normalizeColor } from "./colors";
import { addDays, diffDays, isoLocal, today } from "./dates";
import { genId, stableId, wouldCycle } from "./deps";
import {
	addKeyResultText,
	applyGoalFrontmatter,
	editKeyResultText,
	goalKey,
	moveKeyResultText,
	removeKeyResultText,
	renameGoalHeading,
	renameGoalInText,
	renderNewGoal,
	toggleKeyResultText,
	type Goal,
	type GoalFields,
	type GoalStatus,
	type KeyResult,
} from "./goals";
import type { GoalDatesPatch } from "./goalsgantt";
import { t } from "./i18n";
import type { TaskIndex } from "./index";
import { DEFAULT_EMAIL_PROP, emailKeyIn, isCssColor, isEmail, memberFromFile, memberKey, parseAvatar, sanitizeMemberName, type Member } from "./members";
import type { ChildLine, CustomFilter, Priority, ReminderOffset, Task } from "./model";
import { filterFileName, freeFilterPath, renderFilterNote } from "./filternotes";
import { rewriteAssignedQuery, rewriteLabelQuery, rewriteProjectQuery } from "./query";
import { nextOccurrence, parseRecurrence, withinEnd } from "./recurrence";
import { titleNoteLink } from "./inline";
import { plainTitle } from "./parentmatch";
import { appendEmbeds, embedTargets, isOwnedAttachment, linkPointsAt, newNoteBody, noteBaseName, pathForLink, planTaskNote, uniqueAttachmentName, wikiTargets, type PendingFile } from "./tasknotes";
import { effectiveTarget, splitRule, habitPath, newHabitId, parseHabitLog, periodOf, renderHabitLog, scheduleSeg, setEntry, updateMeta, type HabitLog, type HabitState } from "./habitlog";
import { inboxFileOf, safeVaultPath, type Settings } from "./settings";
import { UndoStack, addChange, type FileChange, type UndoEntry, type UndoFS, type UndoResult } from "./undo";

export class StaleError extends Error {}

/** Optional frontmatter of a new member. */
export interface MemberFields {
	color?: string;
	avatar?: string;
	email?: string;
}

/** What `updateMember` can change. `undefined` leaves a field alone; `null` removes colour, avatar or email. */
export interface MemberEdits {
	name?: string;
	color?: string | null;
	avatar?: string | null;
	email?: string | null;
}

/** Fields of a new custom filter. */
export interface FilterFields {
	name: string;
	query: string;
	color?: string;
}

/** What `updateFilter` can change. `undefined` leaves a field alone; `null` removes the colour. */
export interface FilterEdits {
	name?: string;
	query?: string;
	color?: string | null;
}

/** Reference to a project section (a heading). `line` is only a hint: the heading text is what is verified. */
export interface SectionRef {
	name: string;
	line: number;
}

/** Insert a block at `at`, adding a blank line first when it would butt against a description paragraph. */
function insertBlock(lines: string[], at: number, block: string[]): void {
	const prev = lines[at - 1];
	const needBlank = prev !== undefined && prev.trim() !== "" && plainTextLine(prev);
	lines.splice(at, 0, ...(needBlank ? ["", ...block] : block));
}

/** Locate a section heading, tolerating line shifts. -1 when it is gone. */
export function findSectionHeading(lines: string[], ref: SectionRef): number {
	const heads = scanHeadings(lines).filter((h) => h.level >= 2 && h.text === ref.name);
	if (!heads.length) return -1;
	return heads.reduce((a, b) => (Math.abs(a.line - ref.line) <= Math.abs(b.line - ref.line) ? a : b)).line;
}

/**
 * Where a new task/block goes: at the end of a section (before the next
 * heading, ignoring trailing blank lines), or - with `null` - at the end of
 * the zone above the first section.
 */
export function sectionInsertionIndex(lines: string[], ref: SectionRef | null): number {
	const heads = scanHeadings(lines);
	let start: number;
	let end: number;
	if (ref) {
		const h = findSectionHeading(lines, ref);
		if (h < 0) throw new StaleError();
		start = h + 1;
		end = heads.find((x) => x.line > h)?.line ?? lines.length;
	} else {
		start = frontmatterEnd(lines);
		end = heads.find((x) => x.level >= 2)?.line ?? lines.length;
	}
	let at = end;
	while (at > start && lines[at - 1].trim() === "") at--;
	return at;
}

function descriptionLines(text: string): string[] {
	return text
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
}

/** Set or clear the paragraph under `headingLine`. `-1` is the start of the note (no heading above it). */
function writeDescription(lines: string[], headingLine: number, text: string): void {
	const fresh = descriptionLines(text);
	const r = sectionDescriptionRange(lines, headingLine);
	let insertAt = headingLine + 1;
	if (r) {
		lines.splice(r[0], r[1] - r[0] + 1);
		insertAt = r[0];
	}
	if (fresh.length) {
		lines.splice(insertAt, 0, ...fresh);
		const next = lines[insertAt + fresh.length];
		if (next !== undefined && next.trim() !== "") lines.splice(insertAt + fresh.length, 0, "");
	} else if (r && lines[insertAt - 1]?.trim() === "" && lines[insertAt]?.trim() === "") {
		lines.splice(insertAt, 1); // avoid a doubled blank gap
	}
}
/**
 * Move a whole section (its heading, description, tasks and deeper subsections)
 * before or after another section of the same note. Returns false when nothing
 * changes (same place, or the target lies inside the section itself).
 */
export function moveSectionLines(lines: string[], ref: SectionRef, target: SectionRef, where: "before" | "after"): boolean {
	const heads = scanHeadings(lines);
	const h = findSectionHeading(lines, ref);
	const t = findSectionHeading(lines, target);
	if (h < 0 || t < 0) throw new StaleError();
	if (h === t) return false;
	const endOf = (line: number): number => {
		const level = heads.find((x) => x.line === line)!.level;
		return heads.find((x) => x.line > line && x.level <= level)?.line ?? lines.length;
	};
	const hEnd = endOf(h);
	if (t > h && t < hEnd) return false; // target is inside the section being moved
	const tEnd = endOf(t);
	const at = where === "before" ? t : tEnd;
	if (at === h || at === hEnd) return false; // already there

	// work without the file's trailing blank lines so the last section carries none of its own
	let trailing = 0;
	while (lines.length > 0 && lines[lines.length - 1].trim() === "") {
		lines.pop();
		trailing++;
	}
	const block = lines.slice(h, hEnd);
	let blanks = 0;
	while (block.length > 0 && block[block.length - 1].trim() === "") {
		block.pop();
		blanks++;
	}
	const rest = [...lines.slice(0, h), ...lines.slice(hEnd)];
	const dest = Math.min(at > h ? at - (hEnd - h) : at, rest.length);
	const ins = [...block, ...Array<string>(Math.max(blanks, 1)).fill("")];
	if (dest > 0 && rest[dest - 1].trim() !== "") ins.unshift("");
	rest.splice(dest, 0, ...ins);
	while (rest.length > 0 && rest[rest.length - 1].trim() === "") rest.pop();
	for (let i = 0; i < trailing; i++) rest.push("");
	lines.splice(0, lines.length, ...rest);
	return true;
}

export class CycleError extends Error {}
export class BlockedError extends Error {}
export class NestError extends Error {}
/** Another member (or another note) already has that name. */
export class MemberExistsError extends Error {}
/** A project cannot become a sub-project of itself or of one of its own sub-projects. */
export class ProjectCycleError extends Error {}
/** Another project note already uses that name. */
export class ProjectExistsError extends Error {}
/** Another goal note already uses that name. */
export class GoalExistsError extends Error {}

/** Everything the task detail dialog can change; applied together by `saveDetails`. */
/** A sub-task's exact line; `nth` tells apart lines that are identical, counting from 0 within the task's block. */
export type SubtaskRef = string | { raw: string; nth: number };

export interface DetailEdits {
	patch?: LinePatch;
	description?: string;
	/** undefined = unchanged, null = inbox, string = project note */
	project?: string | null;
	commentAdds?: { text: string; author?: string }[];
	/** existing comments by their exact line; an empty text removes the comment */
	commentEdits?: { raw: string; text: string }[];
	commentDeletes?: string[];
	newSubtasks?: string[];
	/** existing sub-tasks (exact line) to complete or reopen */
	subtaskToggles?: SubtaskRef[];
	/** complete or reopen the task itself */
	toggleDone?: boolean;
	/** sub-tasks to leave open although everything under them was just ticked */
	keepOpenSubtasks?: SubtaskRef[];
	/** the last sub-task was completed, but the parent should stay open */
	keepParentOpen?: boolean;
	/** final blockers (existing and new) plus unresolved ids to keep */
	blockers?: { tasks: Task[]; missing: string[] };
	/** files copied into the notes folder and embedded at the end of the task's note */
	attachments?: PendingFile[];
	/** create the note even when `attachments` is empty, and point the title at it */
	makeNote?: boolean;
}

export interface NewTask {
	/** raw title (tags allowed) */
	title: string;
	due?: string;
	/** deadline, written as 📅 (the task's date `due` is written as ⏳) */
	deadline?: string;
	time?: string;
	/** known reminders. Omitted uses the default from settings when the task has a date; `[]` writes none. */
	reminders?: ReminderOffset[];
	/** member note name, written as 👤 [[…]] */
	assignee?: string;
	/** goal note name, written as 🧭 [[…]] */
	goal?: string;
	priority?: Priority;
	recurrence?: string;
	description?: string;
	/** project note name; undefined → inbox file */
	project?: string;
	parent?: Task;
	/** with `project`: a section ref; null/undefined = the zone above the first section */
	section?: SectionRef | null;
	/** files copied into the notes folder and embedded at the end of the task's note */
	attachments?: PendingFile[];
	/** create the note even when `attachments` is empty, and point the title at it */
	makeNote?: boolean;
	/** titles of sub-tasks written under the new task */
	subtasks?: string[];
	/** existing tasks that must be completed before this one (`⛔`) */
	blockedBy?: Task[];
	/** existing tasks this one blocks: each gets this task's `🆔` in its `⛔` */
	blocks?: Task[];
}

/** Find the current index of a task's line, tolerating shifts caused by other edits. `taken` lines belong to other tasks. */
function locate(lines: string[], task: Task, taken?: ReadonlySet<number>): number {
	if (lines[task.line] === task.raw && !taken?.has(task.line)) return task.line;
	let best = -1;
	for (let j = 0; j < lines.length; j++) {
		if (lines[j] === task.raw && !taken?.has(j) && (best === -1 || Math.abs(j - task.line) < Math.abs(best - task.line))) best = j;
	}
	return best;
}

/** Run `op` on every item, a few at a time: one by one is slow on disk, all at once is heavy on a phone. */
async function inBatches<T>(items: readonly T[], op: (item: T) => Promise<void>, size = 8): Promise<void> {
	for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(op));
}

/** What toggling a task did, for the habit log. */
type ToggleOutcome =
	| { kind: "reopen"; habitId?: string; date?: string }
	| { kind: "complete"; habit?: { id: string; title: string; project?: string; goal?: string; rule: string; target?: number; anchor?: string } };

/** How each action that writes is called in the "undo" toast; a function gets the call's arguments. */
const UNDO_LABELS: Record<string, string | ((...args: never[]) => string)> = {
	update: "undo.taskUpdated",
	setLabels: "undo.taskUpdated",
	setDescription: "undo.taskUpdated",
	saveDetails: "undo.taskUpdated",
	addComment: "undo.taskUpdated",
	editComment: "undo.taskUpdated",
	deleteComment: "undo.taskUpdated",
	addDependency: "undo.taskUpdated",
	removeDependency: "undo.taskUpdated",
	toggle: (task: Task) => (task.done ? "undo.taskReopened" : "undo.taskCompleted"),
	setInProgress: (_task: Task, on: boolean) => (on ? "undo.taskStarted" : "undo.taskStopped"),
	setCancelled: (_task: Task, on: boolean) => (on ? "undo.taskCancelled" : "undo.taskRestored"),
	skipHabit: "undo.habitSkipped",
	setHabitDay: "undo.habitUpdated",
	clearHabitToday: "undo.habitUpdated",
	delete: "undo.taskDeleted",
	deleteMany: "undo.bulk",
	addTask: "undo.taskAdded",
	addTasks: "task.paste.added",
	moveTask: "undo.taskMoved",
	moveToSection: "undo.taskMoved",
	reorderTask: "undo.taskMoved",
	placeTask: "undo.taskMoved",
	nestTask: "undo.taskMoved",
	unnestTask: "undo.taskMoved",
	createProject: "undo.projectCreated",
	deleteProject: "undo.projectDeleted",
	renameProject: "undo.projectRenamed",
	renameLabel: "undo.labelRenamed",
	setProjectParent: "undo.projectUpdated",
	setProjectColor: "undo.projectUpdated",
	setGoalStatus: "undo.goalUpdated",
	setGoalDates: "undo.goalUpdated",
	toggleKeyResult: "undo.goalUpdated",
	addKeyResult: "undo.goalUpdated",
	editKeyResult: "undo.goalUpdated",
	removeKeyResult: "undo.goalUpdated",
	moveKeyResult: "undo.goalUpdated",
	createGoal: "undo.goalCreated",
	updateGoal: "undo.goalEdited",
	deleteGoal: "undo.goalDeleted",
	setProjectArchived: "undo.projectUpdated",
	setProjectDescription: "undo.projectUpdated",
	createMember: "undo.memberCreated",
	updateMember: "undo.memberUpdated",
	deleteMember: "undo.memberDeleted",
	createFilter: "undo.filterCreated",
	duplicateFilter: "undo.filterCreated",
	updateFilter: "undo.filterUpdated",
	deleteFilter: "undo.filterDeleted",
	renameSection: "undo.sectionUpdated",
	setSectionDescription: "undo.sectionUpdated",
	moveSection: "undo.sectionUpdated",
	deleteSection: "undo.sectionUpdated",
	addSection: "undo.sectionUpdated",
	bulk: "undo.bulk",
	applyCalendarChanges: "undo.calendar",
};

export class TaskEditor {
	/** the actions that can still be undone, newest last */
	readonly undo = new UndoStack();
	/** called after every action that wrote something (the plugin shows the "undo" toast) */
	onCommit: ((entry: UndoEntry) => void) | null = null;
	private group: { label: string; changes: FileChange[] } | null = null;
	private depth = 0;

	constructor(
		private app: App,
		private index: TaskIndex,
		private settings: () => Settings,
	) {
		// every action that writes is one undo step, however many notes it touches: nested calls
		// (saveDetails → update, bulk → toggle…) join the outermost one
		for (const [name, label] of Object.entries(UNDO_LABELS)) {
			const self = this as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
			const original = self[name];
			self[name] = (...args: unknown[]) => {
				const key = typeof label === "function" ? (label as (...a: unknown[]) => string)(...args) : label;
				return this.track(Array.isArray(args[0]) ? t(key, args[0].length) : t(key), () => original.apply(this, args));
			};
		}
	}

	// ------------------------------------------------------------------- undo

	private async track<T>(label: string, fn: () => Promise<T>): Promise<T> {
		if (this.depth === 0) this.group = { label, changes: [] };
		this.depth++;
		try {
			return await fn();
		} finally {
			this.depth--;
			if (this.depth === 0) {
				const g = this.group!;
				this.group = null;
				if (g.changes.length) {
					this.undo.push(g);
					this.onCommit?.(g);
				}
			}
		}
	}

	private record(change: FileChange): void {
		if (this.group) addChange(this.group.changes, change);
	}

	/** Write a note through `fn` (as `vault.process`) and remember what it held before and after. */
	private async proc(file: TFile, fn: (data: string) => string): Promise<void> {
		let before = "";
		let after = "";
		await this.app.vault.process(file, (data) => {
			before = data;
			after = fn(data);
			return after;
		});
		this.record({ kind: "edit", path: file.path, before, after });
	}

	/** Change a note's frontmatter and remember the note's text before and after. */
	private async fm(file: TFile, fn: (fm: Record<string, unknown>) => void): Promise<void> {
		const before = await this.app.vault.read(file);
		await this.app.fileManager.processFrontMatter(file, fn);
		this.record({ kind: "edit", path: file.path, before, after: await this.app.vault.read(file) });
	}

	private async trash(file: TFile): Promise<void> {
		const content = await this.app.vault.read(file);
		await this.app.fileManager.trashFile(file);
		this.record({ kind: "remove", path: file.path, content });
	}

	private async trashBinary(file: TFile): Promise<void> {
		const data = await this.app.vault.readBinary(file);
		await this.app.fileManager.trashFile(file);
		this.record({ kind: "removeBinary", path: file.path, data });
	}

	private async rename(file: TFile, to: string): Promise<void> {
		const from = file.path;
		await this.app.fileManager.renameFile(file, to);
		this.record({ kind: "rename", from, to });
	}

	/** Undo the last action, unless a note it touched has changed since. */
	async undoLast(): Promise<UndoResult> {
		const app = this.app;
		const fs: UndoFS = {
			exists: (p) => app.vault.getAbstractFileByPath(p) instanceof TFile,
			read: (p) => app.vault.read(this.file(p)),
			write: async (p, c) => {
				await app.vault.process(this.file(p), () => c);
				void this.index.reindexPath(p);
			},
			create: async (p, c) => {
				const f = await this.ensureFile(p);
				await app.vault.process(f, () => c);
				void this.index.reindexPath(p);
			},
			remove: (p) => app.fileManager.trashFile(this.file(p)),
			rename: (from, to) => app.fileManager.renameFile(this.file(from), to),
			createBinary: async (p, data) => {
				const slash = p.lastIndexOf("/");
				if (slash > 0) await this.ensureDir(p.slice(0, slash));
				await app.vault.createBinary(p, data);
			},
		};
		const res = await this.undo.undo(fs);
		this.index.refreshMembers();
		this.index.refreshFilters();
		await this.index.refreshHabits();
		await this.index.refreshGoals();
		return res;
	}

	/** Archive = `status: archived` in the project note's frontmatter; restore removes the property. */
	async setProjectArchived(name: string, archived: boolean): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(this.targetPath(name));
		if (!(file instanceof TFile)) throw new StaleError();
		await this.fm(file, (fm) => {
			if (archived) fm.status = "archived";
			else delete fm.status;
		});
	}

	// ------------------------------------------------------------- plumbing

	private file(path: string): TFile {
		const f = this.app.vault.getAbstractFileByPath(path);
		if (!(f instanceof TFile)) throw new Error(`File not found: ${path}`);
		return f;
	}

	private childIndent(lines: string[], i: number, end: number): string {
		if (end > i) return /^\s*/.exec(lines[i + 1])![0];
		const parent = /^\s*/.exec(lines[i])![0];
		const vault = this.app.vault as unknown as { getConfig?: (key: string) => unknown };
		const cfg = vault.getConfig?.bind(vault);
		const useTab = cfg ? cfg("useTab") !== false : true;
		const size = (cfg ? Number(cfg("tabSize")) : 4) || 4;
		return parent + (useTab ? "\t" : " ".repeat(size));
	}

	private async mutate(task: Task, fn: (lines: string[], i: number, end: number) => void): Promise<void> {
		let stale = false;
		await this.proc(this.file(task.path), (data) => {
			const eol = data.includes("\r\n") ? "\r\n" : "\n";
			const lines = data.split(/\r?\n/);
			const i = locate(lines, task);
			if (i < 0) {
				stale = true;
				return data;
			}
			const end = blockEnd(lines, i, indentWidth(/^\s*/.exec(lines[i])![0]));
			fn(lines, i, end);
			return lines.join(eol);
		});
		if (stale) {
			void this.index.reindexPath(task.path);
			throw new StaleError();
		}
	}

	/** Wrap an operation: report stale/cycle/IO errors as notices instead of throwing. */
	async run<T>(op: () => Promise<T>): Promise<T | undefined> {
		try {
			return await op();
		} catch (e) {
			if (e instanceof StaleError) new Notice(t("task.stale"));
			else if (e instanceof CycleError) new Notice(t("task.dep.cycle"));
			else if (e instanceof BlockedError) new Notice(t("task.completeBlocked"));
			else if (e instanceof NestError) new Notice(t("task.nest.invalid"));
			else if (e instanceof ProjectCycleError) new Notice(t("project.cycle"));
			else if (e instanceof ProjectExistsError) new Notice(t("project.exists"));
			else if (e instanceof MemberExistsError) new Notice(t("member.exists"));
			else if (e instanceof GoalExistsError) new Notice(t("goals.exists"));
			else {
				console.error("[obdoist]", e);
				new Notice(t("notice.writeFailed") + (e instanceof Error ? e.message : String(e)));
			}
			return undefined;
		}
	}

	// ------------------------------------------------------------ line edits

	update(task: Task, patch: LinePatch): Promise<void> {
		return this.mutate(task, (lines, i) => {
			lines[i] = patchLine(lines[i], patch);
		});
	}

	/**
	 * Give each task a `🆔`, so its calendar event follows it through a rename or a move to another note.
	 * Not an undo step: nobody asked for it, and a stray entry would make Undo of the user's own action fail.
	 * The id comes from the note and the title, so two devices that do this at once write the same one.
	 */
	async assignIds(tasks: Task[]): Promise<void> {
		const taken = new Set(this.index.byId.keys());
		for (const task of tasks) {
			if (task.id) continue;
			const id = stableId(`${this.settings().refSalt}\u0000${task.path}\u0000${task.titleRaw}`, taken);
			taken.add(id);
			await this.mutate(task, (lines, i) => {
				lines[i] = patchLine(lines[i], { id });
			});
		}
	}

	/** Edits that came back from a calendar, one undo step for all of them. Finishing or reopening does what a click would, next occurrence and habit log included. */
	async applyCalendarChanges(list: Array<{ task: Task; patch: LinePatch; done?: boolean }>): Promise<void> {
		for (const { task, patch, done } of list) {
			let now = task;
			if (Object.keys(patch).length) {
				await this.update(task, patch);
				const raw = patchLine(task.raw, patch);
				const line = parseLine(raw);
				now = { ...task, raw, ...(line ? { title: line.title, titleRaw: line.titleRaw } : {}) };
			}
			if (done === undefined || done === now.done) continue;
			// a flexible habit already checked today: a second check would take it back
			const p = done ? parseLine(now.raw) : null;
			if (p?.habitId && this.habitsOn() && effectiveTarget(p.recurrence, p.target) && (await this.readHabit(p.habitId))?.entries.get(today()) === "done") continue;
			try {
				await this.toggle(now);
			} catch (e) {
				// it waits for another task: it stays open, and the next upload takes the mark off the event
				if (!(e instanceof BlockedError)) throw e;
			}
		}
	}

	setLabels(task: Task, labels: string[]): Promise<void> {
		return this.mutate(task, (lines, i) => {
			lines[i] = patchLine(lines[i], { labels });
		});
	}

	/** Mark a task as started (`[/]`) or not (`[ ]`). Starting a finished task reopens it. Starting a nested task also starts every parent. Stopping it stops each parent that no longer has an in-progress sub-task. */
	setInProgress(task: Task, on: boolean): Promise<void> {
		return this.mutate(task, (lines, i) => {
			this.writeInProgress(lines, i, on);
			if (on) this.startParents(lines, i);
			else this.stopParents(lines, i);
		});
	}

	private writeInProgress(lines: string[], i: number, on: boolean): void {
		const p = parseLine(lines[i]);
		if (!p || (on && p.status === "/")) return;
		lines[i] = patchLine(lines[i], { status: on ? "/" : " ", doneDate: null, cancelledDate: null });
	}

	/** An in-progress sub-task means the work above it has started too. */
	private startParents(lines: string[], i: number): void {
		let cur = i;
		for (;;) {
			const parent = this.parentTaskIndex(lines, cur);
			if (parent < 0) return;
			this.writeInProgress(lines, parent, true);
			cur = parent;
		}
	}

	/** Stop parents while nothing nested under them is still in progress. A sibling that is still started keeps its parent started. */
	private stopParents(lines: string[], i: number): void {
		let cur = i;
		for (;;) {
			const parent = this.parentTaskIndex(lines, cur);
			if (parent < 0) return;
			if (this.descendantInProgress(lines, parent)) return;
			const p = parseLine(lines[parent]);
			if (p?.status === "/") this.writeInProgress(lines, parent, false);
			cur = parent;
		}
	}

	private descendantInProgress(lines: string[], i: number): boolean {
		const p = parseLine(lines[i]);
		if (!p) return false;
		const end = blockEnd(lines, i, indentWidth(p.indent));
		for (let j = i + 1; j <= end; j++) if (parseLine(lines[j])?.status === "/") return true;
		return false;
	}

	/**
	 * Cancel a task (`[-]` and ❌ today) or restore it (`[ ]`, ❌ gone).
	 * Unlike completing, this does not create the next occurrence or write the habit log.
	 */
	setCancelled(task: Task, on: boolean): Promise<void> {
		if (on) return this.update(task, { status: "-", cancelledDate: today(), doneDate: null });
		return this.update(task, { status: " ", cancelledDate: null, doneDate: null });
	}

	// ------------------------------------------------------------- toggling

	private habitsOn(): boolean {
		return !!this.settings().habitsFolder;
	}

	private takenHabitIds(): Set<string> {
		const taken = new Set<string>(this.index.habits.keys());
		for (const x of this.index.all) if (x.habitId) taken.add(x.habitId);
		return taken;
	}

	private habitFile(id: string): TFile | null {
		const f = this.app.vault.getAbstractFileByPath(habitPath(this.settings().habitsFolder, id));
		return f instanceof TFile ? f : null;
	}

	private async readHabit(id: string): Promise<HabitLog | null> {
		const f = this.habitFile(id);
		return f ? parseHabitLog(await this.app.vault.read(f), f.path) : null;
	}

	async toggle(task: Task): Promise<void> {
		// a task blocked by an unfinished one cannot be completed (it can still be reopened)
		if (!task.done && task.isBlocked) throw new BlockedError();
		const p = parseLine(task.raw);
		const target = p && !task.done && this.habitsOn() ? effectiveTarget(p.recurrence, p.target) : undefined;
		if (p && target) return this.toggleFlexible(task, p, target);
		await this.toggleAndLog(task);
	}

	/** Complete or reopen, and write what happened to the habit log (recurring tasks only). */
	private async toggleAndLog(task: Task, period = false): Promise<void> {
		let outcome: ToggleOutcome | undefined;
		const bubbled: ToggleOutcome[] = [];
		await this.mutate(task, (lines, i) => {
			outcome = this.toggleLine(lines, i, { habit: this.habitsOn(), period }, bubbled);
		});
		await this.logOutcome(task, outcome);
		await this.logBubbled(task, bubbled);
	}

	/** Habit logs of parents completed because their sub-tasks were all done, and of sub-tasks reopened with their parent. */
	private async logBubbled(task: Task, bubbled: ToggleOutcome[]): Promise<void> {
		for (const extra of bubbled) {
			if (extra.kind === "reopen") {
				await this.logOutcome(task, extra);
				continue;
			}
			if (extra.kind !== "complete" || !extra.habit) continue;
			const title = extra.habit.title;
			await this.logHabit(
				{ ...task, title, titleRaw: title, project: extra.habit.project ?? task.project, goal: extra.habit.goal },
				{ ...extra.habit, project: extra.habit.project ?? task.project, goal: extra.habit.goal },
				today(),
				"done",
			);
		}
	}

	private async logOutcome(task: Task, outcome: ToggleOutcome | undefined): Promise<void> {
		if (!outcome || !this.habitsOn()) return;
		if (outcome.kind === "reopen") {
			// the day this completion counted for no longer does
			if (outcome.habitId && outcome.date && this.habitFile(outcome.habitId)) await this.writeHabitDay(outcome.habitId, outcome.date, null);
			return;
		}
		if (outcome.habit) await this.logHabit(task, { ...outcome.habit, title: task.title, project: task.project, goal: outcome.habit.goal }, today(), "done");
	}

	/**
	 * A flexible habit (`🔁 every week` + `🎯 3`): each check logs today; the line stays open until the
	 * target of the week/month is reached, and then it completes and moves to the next period.
	 * Checking again the same day takes today's entry back.
	 */
	private async toggleFlexible(task: Task, p: ParsedLine, target: number): Promise<void> {
		const todayS = today();
		const unit = parseRecurrence(p.recurrence!)!.unit as "week" | "month";
		const per = periodOf(unit, todayS, this.settings().weekStart);
		let t = task;
		if (!p.habitId) {
			// the line needs its habit id first (a block id of the user's own: no habit log, plain behaviour)
			let raw = "";
			await this.mutate(task, (lines, i) => {
				lines[i] = patchLine(lines[i], { habitId: newHabitId(this.takenHabitIds()) });
				raw = lines[i];
			});
			t = { ...task, raw };
			if (!parseLine(raw)?.habitId) return this.toggleAndLog(t);
		}
		const id = parseLine(t.raw)!.habitId!;
		const ref = { id, title: task.title, project: task.project, goal: p.goal, rule: p.recurrence!, target, anchor: p.scheduled ?? p.due ?? p.start };
		const log = await this.readHabit(id);
		const days = [...(log?.entries ?? [])].filter(([d, s]) => s === "done" && d >= per.start && d <= per.end).map(([d]) => d);
		if (days.includes(todayS)) {
			await this.writeHabitDay(id, todayS, null); // second check on the same day: take it back
			return;
		}
		if (days.length + 1 >= target) {
			await this.toggleAndLog(t, true);
			return;
		}
		await this.logHabit(t, ref, todayS, "done");
	}

	/**
	 * Skip this occurrence of a recurring task on purpose: the dates move to the next one with no
	 * completed copy, and the habit log records the skipped day (it breaks no streak).
	 */
	async skipHabit(task: Task): Promise<void> {
		const todayS = today();
		let ref: { id: string; day: string; rule: string; target?: number } | undefined;
		await this.mutate(task, (lines, i) => {
			const p = parseLine(lines[i]);
			if (!p?.recurrence || isDoneStatus(p.status)) return;
			const base = p.scheduled ?? p.due ?? p.start;
			const next = nextOccurrence(p.recurrence, base, todayS);
			if (!next) return;
			const line = !p.habitId && this.habitsOn() ? patchLine(lines[i], { habitId: newHabitId(this.takenHabitIds()) }) : lines[i];
			lines[i] = patchLine(line, this.shiftDates(p, next, base));
			const id = parseLine(lines[i])?.habitId;
			if (id) ref = { id, day: base ?? todayS, rule: p.recurrence, target: p.target };
		});
		if (!ref || !this.habitsOn()) return;
		await this.logHabit(task, { id: ref.id, title: task.title, project: task.project, goal: task.goal, rule: ref.rule, target: ref.target }, ref.day, "skip");
	}

	/** Mark a day of a habit as done, skipped, or (null) nothing, in its log only. */
	async setHabitDay(habitId: string, date: string, state: HabitState | null): Promise<void> {
		if (!this.habitFile(habitId)) throw new StaleError();
		await this.writeHabitDay(habitId, date, state);
	}

	/**
	 * Take back today's completion of a habit. The finished task opens again and the occurrence that finishing it
	 * created goes away, so there are never two open ones. When that occurrence is no longer as it was created,
	 * the task stays as it is: only the log changes, and the answer is false.
	 */
	async clearHabitToday(habitId: string): Promise<boolean> {
		if (!this.habitFile(habitId)) throw new StaleError();
		const todayS = today();
		const finished = this.index.all.find((x) => x.habitId === habitId && x.done && !x.cancelled && x.doneDate === todayS);
		let whole = !finished;
		if (finished) {
			await this.mutate(finished, (lines, i, end) => {
				const block = lines.slice(i, end + 1);
				this.toggleLine(block, 0, { bubble: false });
				const again = [...block];
				const p = parseLine(again[0]);
				this.toggleLine(again, 0, { habit: true, period: !!effectiveTarget(p?.recurrence, p?.target), bubble: false });
				const created = again.slice(block.length);
				const at = end + 1;
				const same = created.every((line, k) => lines[at + k] === line);
				// something was added under it: it is a task of its own by now
				const grown = created.length > 0 && blockEnd(lines, at, indentWidth(/^\s*/.exec(lines[at] ?? "")![0])) >= at + created.length;
				if (!same || grown) return;
				lines.splice(i, block.length + created.length, ...block);
				whole = true;
			});
		}
		await this.writeHabitDay(habitId, todayS, null);
		return whole;
	}

	private async writeHabitDay(id: string, date: string, state: HabitState | null): Promise<void> {
		const f = this.habitFile(id);
		if (f) await this.proc(f, (data) => setEntry(data, date, state));
	}

	/** Write `state` for `date` in the task's habit log, creating the log (seeded with past completions) on first use. */
	private async logHabit(
		task: Task,
		h: { id: string; title: string; project?: string; goal?: string; rule: string; target?: number; anchor?: string },
		date: string,
		state: HabitState,
	): Promise<void> {
		const path = habitPath(this.settings().habitsFolder, h.id);
		h = { ...h, title: plainTitle(h.title) || h.title }; // a task titled `[[Go to the gym]]` is logged as `Go to the gym`
		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) {
			await this.proc(existing, (data) => updateMeta(setEntry(data, date, state), { title: h.title, project: h.project, goal: h.goal, schedule: scheduleSeg(date, h.rule, h.target) }));
			return;
		}
		// first completion: the past completions of this same recurring task in the same note count too
		const entries = this.pastCompletions(task, date, h.rule);
		entries.set(date, state);
		const first = [h.anchor ?? date, date, ...entries.keys()].sort()[0];
		const file = await this.ensureFile(path);
		await this.proc(file, () => renderHabitLog({ id: h.id, title: h.title, project: h.project, goal: h.goal, schedule: [scheduleSeg(first, h.rule, h.target)], entries }));
	}

	/** Completed copies of this recurring task in its note that follow the same rule, as done days for a new habit log. */
	private pastCompletions(task: Task, date: string, ruleText: string): Map<string, HabitState> {
		const rule = scheduleSeg(date, ruleText).rule;
		const entries = new Map<string, HabitState>();
		for (const x of this.index.all) {
			if (x.path !== task.path || x.titleRaw !== task.titleRaw || !x.done || x.cancelled || !x.doneDate || !x.recurrence) continue;
			const r = parseRecurrence(x.recurrence);
			if (r && scheduleSeg(date, x.recurrence).rule === rule) entries.set(x.doneDate, "done");
		}
		return entries;
	}

	/**
	 * The habit id of a recurring task. A task never completed or skipped has none yet, so this gives it its `^hb-` id
	 * and an empty log (seeded with earlier completions of the same task). Null when habits are off, the task does not
	 * repeat, or its line already carries a block id of its own.
	 */
	async ensureHabit(task: Task): Promise<string | null> {
		if (!this.habitsOn() || !task.recurrence || !parseRecurrence(task.recurrence)) return null;
		const ref: { id?: string; anchor?: string } = { id: task.habitId };
		await this.mutate(task, (lines, i) => {
			const p = parseLine(lines[i]);
			if (!p?.recurrence) return;
			ref.anchor = p.scheduled ?? p.due ?? p.start;
			if (!p.habitId) lines[i] = patchLine(lines[i], { habitId: newHabitId(this.takenHabitIds()) });
			ref.id = parseLine(lines[i])?.habitId;
		});
		const id = ref.id;
		if (!id) return null;
		if (!this.habitFile(id)) {
			const date = ref.anchor ?? today();
			const entries = this.pastCompletions(task, date, task.recurrence);
			const first = [date, ...entries.keys()].sort()[0];
			const file = await this.ensureFile(habitPath(this.settings().habitsFolder, id));
			const title = plainTitle(task.title) || task.title;
			await this.proc(file, () => renderHabitLog({ id, title, project: task.project, goal: task.goal, schedule: [scheduleSeg(first, task.recurrence!, task.target)], entries }));
		}
		await this.index.refreshHabits();
		return id;
	}

	/** The date fields of the next occurrence of a recurring task (next = its date, base = the date it is moved from). */
	private shiftDates(p: ParsedLine, next: string, base: string | undefined): LinePatch {
		const patch: LinePatch = {};
		if (base) {
			const delta = diffDays(next, base);
			if (p.due) patch.due = addDays(p.due, delta);
			if (p.scheduled) patch.scheduled = addDays(p.scheduled, delta);
			if (p.start) patch.start = addDays(p.start, delta);
		} else patch.due = next;
		return patch;
	}

	/**
	 * Complete or reopen the task on line `i`; completing a recurring one inserts its next occurrence after its block.
	 * `habit` also gives a recurring task its `^hb-` id (so it can be logged); `period` moves a flexible habit to the
	 * start of the next week/month instead of the next date of its rule.
	 * Completing also completes open sub-tasks, and completes an open parent once every sub-task is done.
	 * `bubble: false` skips that parent step (the caller completes the parent itself, after later edits).
	 */
	private toggleLine(lines: string[], i: number, opts: { habit?: boolean; period?: boolean; bubble?: boolean } = {}, bubbled?: ToggleOutcome[]): ToggleOutcome | undefined {
		const p = parseLine(lines[i]);
		if (!p) return;
		const end = blockEnd(lines, i, indentWidth(/^\s*/.exec(lines[i])![0]));
		const todayS = today();
		if (isDoneStatus(p.status)) {
			const checked = p.status === "x" || p.status === "X";
			lines[i] = patchLine(lines[i], { status: " ", doneDate: null, cancelledDate: null });
			// unticking the parent unticks completed sub-tasks; cancelled ones stay cancelled
			if (checked) for (const extra of this.reopenSubtasks(lines, i + 1, end)) bubbled?.push(extra);
			return { kind: "reopen", habitId: p.habitId, date: p.doneDate };
		}
		let original = lines[i];
		const ruleText = p.recurrence;
		const recurring = !!ruleText && !!parseRecurrence(ruleText);
		if (opts.habit && recurring && !p.habitId) original = patchLine(original, { habitId: newHabitId(this.takenHabitIds()) });
		const habitId = parseLine(original)?.habitId; // stays empty when the line already has a block id of its own
		lines[i] = patchLine(original, { status: "x", doneDate: todayS });
		// the whole subtree is done with the parent: open sub-tasks (any depth) get today's done date.
		// already done lines keep their date; cancelled lines stay cancelled.
		this.completeSubtasks(lines, i + 1, end, todayS);
		const habit = opts.habit && recurring && habitId && ruleText ? { id: habitId, title: p.title, project: undefined, goal: p.goal, rule: ruleText, target: p.target, anchor: p.scheduled ?? p.due ?? p.start } : undefined;
		if (ruleText && recurring) {
			const base = p.scheduled ?? p.due ?? p.start;
			const target = effectiveTarget(ruleText, p.target);
			const rule = parseRecurrence(ruleText);
			let next: string | null;
			if (opts.period && target && rule) {
				const start = periodOf(rule.unit as "week" | "month", todayS, this.settings().weekStart).next;
				next = withinEnd(start, rule.until) ? start : null;
			} else next = nextOccurrence(ruleText, base, todayS);
			if (next) {
				const patch: LinePatch = { status: " ", doneDate: null, id: null, ...this.shiftDates(p, next, base) };
				if (p.created) patch.created = todayS;
				const copy = [patchLine(original, patch)];
				for (const c of directChildren(lines, i, end)) if (c.kind === "desc") copy.push(c.raw);
				lines.splice(end + 1, 0, ...copy);
			}
		}
		this.completeParent(lines, i, opts, bubbled);
		return { kind: "complete", habit };
	}

	/** The task line this one is nested under, or -1. */
	private parentTaskIndex(lines: string[], i: number): number {
		const self = parseLine(lines[i]);
		if (!self) return -1;
		const width = indentWidth(self.indent);
		if (width === 0) return -1;
		for (let j = i - 1; j >= 0; j--) {
			const ln = lines[j];
			if (ln.trim() === "" || !/^\s*(?:[-*+]|\d+[.)])\s+/.test(ln)) return -1;
			const p = parseLine(ln);
			if (p && indentWidth(p.indent) < width) return j;
		}
		return -1;
	}

	/** Every sub-task that is not cancelled is checked. A parent with none does not count. */
	private openChildrenDone(lines: string[], i: number): boolean {
		const p = parseLine(lines[i]);
		if (!p) return false;
		const end = blockEnd(lines, i, indentWidth(p.indent));
		const active = directChildren(lines, i, end).filter((c) => c.kind === "task" && parseLine(c.raw)?.status !== "-");
		return active.length > 0 && active.every((c) => {
			const status = parseLine(c.raw)?.status;
			return status === "x" || status === "X";
		});
	}

	private unfinishedBlocker(p: ParsedLine): boolean {
		return p.blockedBy.some((id) => {
			const b = this.index.byId.get(id);
			return !!b && !b.done;
		});
	}

	/** Complete the parent (and its parent, and so on) once every one of its sub-tasks is done. */
	private completeParent(lines: string[], i: number, opts: { habit?: boolean; bubble?: boolean }, bubbled?: ToggleOutcome[]): void {
		if (opts.bubble === false) return;
		const parent = this.parentTaskIndex(lines, i);
		if (parent < 0) return;
		const p = parseLine(lines[parent]);
		if (!p || isDoneStatus(p.status) || this.unfinishedBlocker(p) || !this.openChildrenDone(lines, parent)) return;
		const outcome = this.toggleLine(lines, parent, { habit: opts.habit }, bubbled);
		if (outcome) bubbled?.push(outcome);
	}

	/** Mark every open task from line `from` through `end`. Done and cancelled lines are left untouched. */
	private completeSubtasks(lines: string[], from: number, end: number, todayS: string): void {
		for (let j = from; j <= end; j++) {
			const child = parseLine(lines[j]);
			if (!child || isDoneStatus(child.status)) continue;
			lines[j] = patchLine(lines[j], { status: "x", doneDate: todayS });
		}
	}

	/** Untick completed sub-tasks. Cancelled lines stay cancelled. Recurring ones report the day to drop from the habit log. */
	private reopenSubtasks(lines: string[], from: number, end: number): ToggleOutcome[] {
		const out: ToggleOutcome[] = [];
		for (let j = from; j <= end; j++) {
			const child = parseLine(lines[j]);
			if (!child || (child.status !== "x" && child.status !== "X")) continue;
			lines[j] = patchLine(lines[j], { status: " ", doneDate: null, cancelledDate: null });
			if (child.habitId && child.doneDate) out.push({ kind: "reopen", habitId: child.habitId, date: child.doneDate });
		}
		return out;
	}

	/**
	 * Remove the task and its child lines.
	 * `true` also trashes every linked note. A list trashes only those paths.
	 * `withHabits` lists habit ids whose log goes to the trash too (only those the removed block carries).
	 */
	delete(task: Task, withNotes: boolean | readonly string[] = false, withHabits: readonly string[] = []): Promise<void> {
		return this.deleteTask(task, withNotes, withHabits);
	}

	private async deleteTask(task: Task, withNotes: boolean | readonly string[], withHabits: readonly string[] = []): Promise<void> {
		const res = await this.removeTasks([task], withNotes, withHabits);
		if (res.error) throw res.error;
	}

	/**
	 * Delete several tasks as one step. Each note is written once however many of its tasks go, and the
	 * linked notes are checked and trashed together. A task that is no longer there does not stop the rest,
	 * and keeps its notes.
	 */
	async deleteMany(tasks: Task[], withNotes: boolean | readonly string[] = false, withHabits: readonly string[] = []): Promise<{ ok: number; failed: number; blocked: number }> {
		const { ok, failed, error } = await this.removeTasks(tasks, withNotes, withHabits);
		if (error && !(error instanceof StaleError)) console.error("[obdoist]", error);
		return { ok, failed, blocked: 0 };
	}

	private async removeTasks(tasks: Task[], withNotes: boolean | readonly string[], withHabits: readonly string[]): Promise<{ ok: number; failed: number; error?: Error }> {
		const byPath = new Map<string, Task[]>();
		for (const task of tasks) {
			const list = byPath.get(task.path);
			if (list) list.push(task);
			else byPath.set(task.path, [task]);
		}
		const removed: Task[] = [];
		let error: Error | undefined;
		for (const [path, list] of byPath) {
			let done: Task[] = [];
			try {
				await this.proc(this.file(path), (data) => {
					done = [];
					const eol = data.includes("\r\n") ? "\r\n" : "\n";
					const lines = data.split(/\r?\n/);
					const drop = new Set<number>();
					for (const task of list) {
						const i = locate(lines, task, drop);
						if (i < 0) continue;
						const end = blockEnd(lines, i, indentWidth(/^\s*/.exec(lines[i])![0]));
						for (let k = i; k <= end; k++) drop.add(k);
						done.push(task);
					}
					return drop.size ? lines.filter((_, k) => !drop.has(k)).join(eol) : data;
				});
			} catch (e) {
				error = e instanceof Error ? e : new Error(String(e));
				continue;
			}
			removed.push(...done);
			if (done.length < list.length) {
				error ??= new StaleError();
				void this.index.reindexPath(path);
			}
		}

		const gone = removed.flatMap((x) => this.subtree(x));
		if (withNotes === true) await this.removeOwnedNotes(gone);
		else if (Array.isArray(withNotes) && withNotes.length) await this.removeOwnedNotes(gone, new Set(withNotes));
		if (withHabits.length && this.habitsOn()) {
			const own = new Set(gone.map((x) => x.habitId));
			for (const id of withHabits) {
				const file = own.has(id) ? this.habitFile(id) : null;
				if (file) await this.trash(file);
			}
		}
		return { ok: removed.length, failed: tasks.length - removed.length, error };
	}

	/** Trash a habit log (and with it the history). The task, if any, keeps its `^hb-` id. */
	async deleteHabit(id: string): Promise<void> {
		const file = this.habitFile(id);
		if (!file) throw new StaleError();
		await this.trash(file);
	}

	/**
	 * Habits the deletion could take with it: the log of each deleted recurring task, unless another open
	 * occurrence outside the deletion still writes to it (finished copies are only history).
	 */
	deletionHabits(tasks: Task[]): { id: string; name: string }[] {
		if (!this.habitsOn()) return [];
		const all = tasks.flatMap((x) => this.subtree(x));
		const keys = new Set(all.map((x) => x.key));
		const out = new Map<string, { id: string; name: string }>();
		for (const x of all) {
			const log = x.habitId ? this.index.habits.get(x.habitId) : undefined;
			if (!log || out.has(log.id)) continue;
			if (this.index.all.some((o) => !keys.has(o.key) && o.habitId === log.id && !o.done && !o.cancelled)) continue;
			out.set(log.id, { id: log.id, name: log.title });
		}
		return [...out.values()];
	}

	/** The task and the sub-tasks its block takes with it. */
	private subtree(task: Task): Task[] {
		const out: Task[] = [];
		const walk = (t: Task) => {
			out.push(t);
			for (const s of t.subtasks ?? []) walk(s);
		};
		walk(task);
		return out;
	}

	private notesFolderPath(): string {
		return normalizePath((this.settings().notesFolder || "Obdoist/notes").replace(/\/+$/, ""));
	}

	/** Notes linked from these tasks, skipping a task that links its own file. */
	private noteFiles(tasks: Task[]): TFile[] {
		const skip = new Set(tasks.map((t) => t.path));
		const seen = new Set<string>();
		const files: TFile[] = [];
		for (const t of tasks) {
			const link = titleNoteLink(t.title) ?? titleNoteLink(t.titleRaw);
			if (!link) continue;
			const path = this.resolveLink(link);
			if (!path || skip.has(path) || seen.has(path)) continue;
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile)) continue;
			seen.add(path);
			files.push(file);
		}
		return files;
	}

	/**
	 * Notes a deletion would offer to trash, and how many other tasks still link them.
	 * `tasks` is the selection; sub-tasks of each one are included.
	 */
	deletionNotes(tasks: Task[]): { notes: { path: string; name: string; shared: number }[]; shared: number } {
		const all: Task[] = [];
		const keys = new Set<string>();
		for (const t of tasks) {
			for (const s of this.subtree(t)) {
				if (keys.has(s.key)) continue;
				keys.add(s.key);
				all.push(s);
			}
		}
		const notes = this.noteFiles(all).map((f) => ({ path: f.path, name: f.basename }));
		const paths = new Set(notes.map((n) => n.path));
		const linkedBy = new Map<string, number>();
		let shared = 0;
		const resolved = new Map<string, string | undefined>(); // a link nobody can resolve scans the vault: do it once
		for (const t of paths.size ? this.index.all : []) {
			if (keys.has(t.key)) continue;
			const link = titleNoteLink(t.title) ?? titleNoteLink(t.titleRaw);
			if (!link) continue;
			if (!resolved.has(link)) resolved.set(link, this.resolveLink(link));
			const path = resolved.get(link);
			if (!path || !paths.has(path)) continue;
			shared++;
			linkedBy.set(path, (linkedBy.get(path) ?? 0) + 1);
		}
		return { notes: notes.map((n) => ({ ...n, shared: linkedBy.get(n.path) ?? 0 })), shared };
	}

	/**
	 * Trash each linked note, and attachments under `files/` that no note outside this set uses.
	 * `only` limits the trash to those paths; omitted, every linked note goes.
	 */
	private async removeOwnedNotes(tasks: Task[], only?: Set<string>): Promise<void> {
		let notes = this.noteFiles(tasks);
		if (only) notes = notes.filter((n) => only.has(n.path));
		if (!notes.length) return;
		const own = new Set(notes.map((n) => n.path));
		const folder = this.notesFolderPath();
		const attachments = new Map<string, TFile>();
		for (const note of notes) {
			const text = await this.app.vault.read(note);
			for (const target of embedTargets(text)) {
				const resolved = this.resolveLink(target);
				if (!resolved || !isOwnedAttachment(resolved, folder) || own.has(resolved)) continue;
				const file = this.app.vault.getAbstractFileByPath(resolved);
				if (file instanceof TFile) attachments.set(file.path, file);
			}
		}
		// only an attachment can be in use elsewhere, so without one there is no need to look at the vault
		if (attachments.size) {
			const elsewhere = await this.outsideLinks(own);
			const unused = [...attachments.values()].filter((file) => ![...elsewhere].some((target) => linkPointsAt(target, file.path)));
			await inBatches(unused, (file) => this.trashBinary(file));
		}
		await inBatches(notes, async (note) => {
			if (this.app.vault.getAbstractFileByPath(note.path) instanceof TFile) await this.trash(note);
		});
	}

	/** Link targets in every markdown file except the notes about to be deleted. Read from the metadata cache; a file it has not seen is read from disk. */
	private async outsideLinks(ownNotes: Set<string>): Promise<Set<string>> {
		const out = new Set<string>();
		const unread: TFile[] = [];
		for (const f of this.app.vault.getMarkdownFiles?.() ?? []) {
			if (ownNotes.has(f.path)) continue;
			const cache = this.app.metadataCache?.getFileCache?.(f);
			if (!cache) {
				unread.push(f);
				continue;
			}
			for (const ref of [...(cache.links ?? []), ...(cache.embeds ?? []), ...(cache.frontmatterLinks ?? [])]) {
				const target = ref.link.split("#")[0].trim();
				if (target) out.add(target);
			}
		}
		await inBatches(unread, async (f) => {
			for (const target of wikiTargets(await this.app.vault.cachedRead(f))) out.add(target);
		});
		return out;
	}

	// ------------------------------------------------- description / comments

	private applyDescription(lines: string[], i: number, end: number, text: string): void {
		const ci = this.childIndent(lines, i, end);
		const kids = directChildren(lines, i, end);
		const desc = kids.filter((c) => c.kind === "desc");
		const at = desc.length ? desc[0].line : i + 1;
		for (let k = desc.length - 1; k >= 0; k--) lines.splice(desc[k].line, 1);
		const fresh = text
			.split(/\r?\n/)
			.map((l) => l.trimEnd())
			.filter((l, idx, arr) => l !== "" || (idx > 0 && idx < arr.length - 1))
			.map((l) => `${ci}- > ${l}`);
		lines.splice(at, 0, ...fresh);
	}

	setDescription(task: Task, text: string): Promise<void> {
		return this.mutate(task, (lines, i, end) => this.applyDescription(lines, i, end, text));
	}

	/**
	 * Apply EVERYTHING the detail dialog collected as ONE write on the task's block
	 * (so the lines are never stale between edits), then optionally move the task.
	 * Sub-tasks and comments are matched by their exact line text (identical sub-task lines also by their order).
	 */
	async saveDetails(task: Task, opts: DetailEdits): Promise<void> {
		const patch: LinePatch = { ...(opts.patch ?? {}) };

		// dependencies: new blockers need an id and must not create a cycle; do that before touching the task
		let finalBlocked = task.isBlocked;
		if (opts.blockers) {
			for (const b of opts.blockers.tasks) if (!task.blockers.includes(b) && wouldCycle(task, b)) throw new CycleError();
			const taken = new Set(this.index.byId.keys());
			const ids: string[] = [];
			for (const b of opts.blockers.tasks) {
				let id = b.id;
				if (!id) {
					id = genId(taken);
					taken.add(id);
					await this.update(b, { id });
				}
				ids.push(id);
			}
			patch.blockedBy = [...ids, ...opts.blockers.missing];
			finalBlocked = opts.blockers.tasks.some((b) => !b.done);
		}
		if (opts.toggleDone && !task.done && finalBlocked) throw new BlockedError();

		const linkedTitle = await this.materializeNote(patch.title ?? task.title, opts.attachments ?? [], !!opts.makeNote);
		if (linkedTitle !== task.title) {
			patch.title = linkedTitle;
			// the detail dialog keeps tags off the title field; putting them back stops a new link from dropping them
			if (patch.labels === undefined) patch.labels = task.labels;
		}

		// completing is done afterwards through `toggle` (so a recurring task is logged as a habit), unless the
		// task also changes note: the block that moves must already hold the result
		const moving = opts.project !== undefined && this.targetPath(opts.project ?? undefined) !== task.path;
		const toggleAfter = !!opts.toggleDone && !moving;
		const bubbled: ToggleOutcome[] = [];
		let parentOutcome: ToggleOutcome | undefined;
		let block: string[] = [];
		await this.mutate(task, (lines, i, end0) => {
			const width = indentWidth(/^\s*/.exec(lines[i])![0]);
			let end = end0;
			const refresh = () => (end = blockEnd(lines, i, width));
			const locate = (ref: SubtaskRef): number => {
				const { raw, nth } = typeof ref === "string" ? { raw: ref, nth: 0 } : ref;
				let seen = 0;
				for (let j = i + 1; j <= end; j++) if (lines[j] === raw && seen++ === nth) return j;
				return -1;
			};
			const find = (ref: SubtaskRef): number => {
				const j = locate(ref);
				if (j < 0) throw new StaleError();
				return j;
			};

			// sub-task toggles and comment edits/deletes touch existing lines: run bottom to top so indices stay valid.
			// bubble is off here: a new sub-task later in this save must count before the parent can complete.
			const ops: { j: number; run: () => void }[] = [];
			const toggled = new Set((opts.subtaskToggles ?? []).map(find));
			for (const j of toggled) ops.push({ j, run: () => this.toggleLine(lines, j, { bubble: false }) });
			// sub-tasks in between, which a tick under them may complete (the task itself is seen to further down).
			// Being above what was ticked, each runs after it
			if (!opts.toggleDone) {
				const kept = new Set((opts.keepOpenSubtasks ?? []).map(locate));
				const between = new Set<number>();
				for (const j of toggled) for (let k = this.parentTaskIndex(lines, j); k > i; k = this.parentTaskIndex(lines, k)) if (!toggled.has(k) && !kept.has(k)) between.add(k);
				for (const k of between) {
					ops.push({
						j: k,
						run: () => {
							const cur = parseLine(lines[k]);
							if (!cur || isDoneStatus(cur.status) || this.unfinishedBlocker(cur) || !this.openChildrenDone(lines, k)) return;
							const outcome = this.toggleLine(lines, k, { habit: this.habitsOn(), bubble: false });
							if (outcome) bubbled.push(outcome);
						},
					});
				}
			}
			for (const e of opts.commentEdits ?? []) {
				const j = find(e.raw);
				ops.push({
					j,
					run: () => {
						const c = classifyChild(lines[j]);
						const indent = /^\s*/.exec(lines[j])![0];
						const clean = e.text.replace(/\r?\n+/g, " ").trim();
						if (!clean) lines.splice(j, 1);
						else lines[j] = `${indent}- ${c.ts}: ${c.authorRaw ? `👤 [[${c.authorRaw}]] ` : ""}${clean}`;
					},
				});
			}
			for (const raw of opts.commentDeletes ?? []) {
				const j = find(raw);
				ops.push({ j, run: () => lines.splice(j, 1) });
			}
			for (const op of ops.sort((a, b) => b.j - a.j)) op.run();
			refresh();

			if (opts.description !== undefined) {
				this.applyDescription(lines, i, end, opts.description);
				refresh();
			}
			for (const c of opts.commentAdds ?? []) {
				const clean = c.text.replace(/\r?\n+/g, " ").trim();
				if (!clean) continue;
				const who = c.author ? sanitizeMemberName(c.author) : "";
				const ci = this.childIndent(lines, i, end);
				let after = i;
				for (const k of directChildren(lines, i, end)) if (k.kind === "desc" || k.kind === "comment") after = Math.max(after, k.line);
				lines.splice(after + 1, 0, `${ci}- ${isoLocal()}: ${who ? `👤 [[${who}]] ` : ""}${clean}`);
				refresh();
			}
			for (const title of opts.newSubtasks ?? []) {
				const clean = title.trim();
				if (!clean) continue;
				const ci = this.childIndent(lines, i, end);
				lines.splice(end + 1, 0, this.buildLine({ title: clean }, ci));
				refresh();
			}

			if (Object.keys(patch).length) lines[i] = patchLine(lines[i], patch);
			if (opts.toggleDone && !toggleAfter) this.toggleLine(lines, i, { habit: this.habitsOn() }, bubbled); // last: a recurring task adds its next occurrence after the block
			else if (!opts.toggleDone && !task.done && !opts.keepParentOpen) {
				const cur = parseLine(lines[i]);
				if (cur && !isDoneStatus(cur.status) && !this.unfinishedBlocker(cur) && this.openChildrenDone(lines, i))
					parentOutcome = this.toggleLine(lines, i, { habit: this.habitsOn() }, bubbled);
			}
			refresh();
			block = lines.slice(i, end + 1);
		});
		if (!toggleAfter) {
			await this.logOutcome(task, parentOutcome);
			await this.logBubbled(task, bubbled);
		}
		if (toggleAfter) {
			await this.toggle({ ...task, raw: block[0], isBlocked: finalBlocked });
			return;
		}
		if (opts.project === undefined) return;
		const project = opts.project ?? undefined;
		if (this.targetPath(project) === task.path) return;
		await this.appendBlock(project, block, task.indent);
		await this.delete({ ...task, raw: block[0] }); // remove from the source only after the copy succeeded
	}

	/** Append a task block to the inbox, or into a project note (a section, or the zone above the first one). */
	private async appendBlock(project: string | undefined, block: string[], stripIndent: string, section: SectionRef | null = null): Promise<void> {
		const body = block.map((l) => (stripIndent && l.startsWith(stripIndent) ? l.slice(stripIndent.length) : l));
		const file = await this.ensureFile(this.targetPath(project));
		await this.proc(file, (data) => {
			const eol = data.includes("\r\n") ? "\r\n" : "\n";
			if (project) {
				const lines = data.split(/\r?\n/);
				insertBlock(lines, sectionInsertionIndex(lines, section), body);
				const out = lines.join(eol);
				return out.endsWith(eol) ? out : out + eol;
			}
			const base = data.length && !data.endsWith("\n") ? data + eol : data;
			return base + body.join(eol) + eol;
		});
	}

	/** `author` is a member note name; it is written as `👤 [[Author]]` right after the timestamp. */
	addComment(task: Task, text: string, author?: string): Promise<void> {
		const clean = text.replace(/\r?\n+/g, " ").trim();
		if (!clean) return Promise.resolve();
		const who = author ? sanitizeMemberName(author) : "";
		return this.mutate(task, (lines, i, end) => {
			const ci = this.childIndent(lines, i, end);
			const kids = directChildren(lines, i, end);
			let after = i;
			for (const k of kids) if (k.kind === "desc" || k.kind === "comment") after = Math.max(after, k.line);
			lines.splice(after + 1, 0, `${ci}- ${isoLocal()}: ${who ? `👤 [[${who}]] ` : ""}${clean}`);
		});
	}

	private childIdx(lines: string[], i: number, task: Task, child: ChildLine): number {
		const idx = child.line + (i - task.line);
		return lines[idx] === child.raw ? idx : -1;
	}

	editComment(task: Task, child: ChildLine, text: string): Promise<void> {
		const clean = text.replace(/\r?\n+/g, " ").trim();
		return this.mutate(task, (lines, i) => {
			const idx = this.childIdx(lines, i, task, child);
			if (idx < 0) throw new StaleError();
			if (!clean) {
				lines.splice(idx, 1);
				return;
			}
			const indent = /^\s*/.exec(lines[idx])![0];
			lines[idx] = `${indent}- ${child.ts}: ${child.authorRaw ? `👤 [[${child.authorRaw}]] ` : ""}${clean}`;
		});
	}

	deleteComment(task: Task, child: ChildLine): Promise<void> {
		return this.editComment(task, child, "");
	}

	// ------------------------------------------------------------ dependencies

	async addDependency(task: Task, blocker: Task): Promise<void> {
		if (wouldCycle(task, blocker)) throw new CycleError();
		let id = blocker.id;
		if (!id) {
			id = genId(this.index.byId);
			await this.update(blocker, { id });
		}
		const next = [...new Set([...task.blockedBy, id])];
		await this.update(task, { blockedBy: next });
	}

	removeDependency(task: Task, id: string): Promise<void> {
		return this.update(task, { blockedBy: task.blockedBy.filter((x) => x !== id) });
	}

	// ------------------------------------------------------------------ create

	private async ensureDir(dir: string): Promise<void> {
		const p = normalizePath(dir);
		if (!p) return;
		let acc = "";
		for (const part of p.split("/")) {
			if (!part) continue;
			acc = acc ? `${acc}/${part}` : part;
			if (!this.app.vault.getAbstractFileByPath(acc)) await this.app.vault.createFolder(acc);
		}
	}

	private async ensureFile(path: string): Promise<TFile> {
		const p = normalizePath(path);
		const existing = this.app.vault.getAbstractFileByPath(p);
		if (existing instanceof TFile) return existing;
		const slash = p.lastIndexOf("/");
		if (slash > 0) await this.ensureDir(p.slice(0, slash));
		const created = await this.app.vault.create(p, "");
		this.record({ kind: "create", path: created.path, content: "" });
		return created;
	}

	/** Vault path of `link` when the file is already there. */
	private resolveLink(link: string): string | undefined {
		const dest = this.app.metadataCache?.getFirstLinkpathDest(link, "");
		if (dest instanceof TFile) return dest.path;
		const raw = link.trim().replace(/\\/g, "/");
		const asFile = (p: string) => {
			const hit = this.app.vault.getAbstractFileByPath(normalizePath(p));
			return hit instanceof TFile ? hit.path : undefined;
		};
		if (raw.includes("/")) return asFile(raw) ?? (raw.toLowerCase().endsWith(".md") ? undefined : asFile(`${raw}.md`));
		const name = raw.replace(/\.md$/i, "").toLowerCase();
		const notes = (this.app.vault.getMarkdownFiles?.() ?? []).filter((f) => f.basename.toLowerCase() === name);
		if (notes.length === 1) return notes[0].path;
		const any = (this.app.vault.getFiles?.() ?? []).filter((f) => f.path.split("/").pop()!.toLowerCase() === raw.toLowerCase());
		return any.length === 1 ? any[0].path : undefined;
	}

	/** Another markdown file already uses this basename, so a short wikilink would be ambiguous. */
	private otherBasename(base: string, except: string): boolean {
		const want = base.toLowerCase();
		return (this.app.vault.getMarkdownFiles?.() ?? []).some((f) => f.path !== except && f.basename.toLowerCase() === want);
	}

	private async writeBinary(path: string, data: ArrayBuffer): Promise<string> {
		const p = normalizePath(path);
		const slash = p.lastIndexOf("/");
		if (slash > 0) await this.ensureDir(p.slice(0, slash));
		const created = await this.app.vault.createBinary(p, data);
		this.record({ kind: "createBinary", path: created.path });
		return created.path;
	}

	/** Copy an image into `<folder>/files` under a free name. Returns the wikilink an avatar or a cover holds. */
	private async storeImage(folder: string, image: PendingFile): Promise<string> {
		const dir = normalizePath(`${folder.replace(/\/+$/, "")}/files`);
		const name = uniqueAttachmentName(image.name, (n) => !!this.app.vault.getAbstractFileByPath(normalizePath(`${dir}/${n}`)));
		return `[[${await this.writeBinary(`${dir}/${name}`, image.data)}]]`;
	}

	/**
	 * Create or extend the note a task points at, and copy attachments into `<notesFolder>/files`.
	 * Returns the title to write on the line. Does nothing when there is nothing to attach and the
	 * user did not ask for a note.
	 */
	private async materializeNote(title: string, files: PendingFile[], makeNote: boolean): Promise<string> {
		if (!files.length && !makeNote) return title;
		const folder = normalizePath((this.settings().notesFolder || "Obdoist/notes").replace(/\/+$/, ""));
		const linked = titleNoteLink(title);
		let resolvedPath: string | undefined;
		let destExists = false;
		let taken = false;
		if (linked) {
			resolvedPath = this.resolveLink(linked);
			const dest = pathForLink(linked, folder);
			destExists = !!dest && this.app.vault.getAbstractFileByPath(normalizePath(dest)) instanceof TFile;
		} else if (!noteBaseName(title)) {
			new Notice(t("note.unnamed"));
			return title;
		} else {
			const path = normalizePath(`${folder}/${noteBaseName(title)}.md`);
			destExists = this.app.vault.getAbstractFileByPath(path) instanceof TFile;
			taken = this.otherBasename(noteBaseName(title), path);
		}
		const plan = planTaskNote({ title, notesFolder: folder, resolvedPath, destExists, basenameTakenElsewhere: taken });
		if (!plan) {
			new Notice(t("note.unnamed"));
			return title;
		}
		const embeds: string[] = [];
		const used = new Set<string>();
		const filesDir = normalizePath(`${folder}/files`);
		for (const f of files) {
			const name = uniqueAttachmentName(f.name, (n) => used.has(n) || this.app.vault.getAbstractFileByPath(normalizePath(`${filesDir}/${n}`)) instanceof TFile);
			used.add(name);
			embeds.push(await this.writeBinary(`${filesDir}/${name}`, f.data));
		}
		const existed = this.app.vault.getAbstractFileByPath(normalizePath(plan.path)) instanceof TFile;
		const note = await this.ensureFile(plan.path);
		if (existed) {
			if (embeds.length) await this.proc(note, (data) => appendEmbeds(data, embeds));
		} else {
			await this.proc(note, () => newNoteBody(plan.heading, embeds));
		}
		return plan.title;
	}

	targetPath(project?: string): string {
		const s = this.settings();
		if (project) return normalizePath(safeVaultPath(`${s.projectsFolder}/${project}.md`) || "Obdoist/projects/untitled.md");
		return normalizePath(safeVaultPath(inboxFileOf(s.inboxFile)) || "tasks/active.md");
	}

	/** `every week x3` → `🔁 every week` + `🎯 3`. */
	private recurrencePatch(text: string | undefined): LinePatch {
		if (!text?.trim()) return {};
		const { rule, target } = splitRule(text);
		const n = effectiveTarget(rule, target);
		return n ? { recurrence: rule, target: n } : { recurrence: rule };
	}

	private buildLine(n: NewTask, indent: string, deps: LinePatch = {}): string {
		let line = `${indent}- [ ] ${n.title.trim()}`;
		// the default only makes sense with a date to count back from
		const reminders = n.reminders === undefined ? (n.due ? this.settings().defaultReminders : []) : n.reminders;
		line = patchLine(line, {
			time: n.time ?? undefined,
			scheduled: n.due ?? undefined, // NewTask.due is the task's date: written as ⏳
			due: n.deadline ?? undefined,
			assignee: n.assignee,
			goal: n.goal,
			...this.recurrencePatch(n.recurrence),
			priority: n.priority && n.priority < 4 ? n.priority : undefined,
			created: today(),
			reminders: reminders.length ? reminders : undefined,
			...deps,
		});
		return line;
	}

	async addTask(n: NewTask): Promise<string> {
		const blockers = [...new Set(n.blockedBy ?? [])];
		const blocked = [...new Set(n.blocks ?? [])];
		// a task cannot wait on one it also blocks, directly or through other tasks
		for (const b of blockers) for (const c of blocked) if (wouldCycle(c, b)) throw new CycleError();
		const title = await this.materializeNote(n.title, n.attachments ?? [], !!n.makeNote);
		n = { ...n, title };

		// blockers need an id before the new line can point at it. Do that first, so a failure leaves nothing half written.
		const taken = new Set(this.index.byId.keys());
		const blockerIds: string[] = [];
		let parent = n.parent;
		for (const b of blockers) {
			let id = b.id;
			if (!id) {
				id = genId(taken);
				taken.add(id);
				await this.update(b, { id });
				// the parent's line just changed: write the new child under the line as it is now
				if (parent && b === parent) parent = { ...parent, raw: patchLine(parent.raw, { id }) };
			}
			blockerIds.push(id);
		}
		const ownId = blocked.length ? genId(taken) : undefined;
		const deps: LinePatch = {};
		if (blockerIds.length) deps.blockedBy = blockerIds;
		if (ownId) deps.id = ownId;
		const subs = (n.subtasks ?? []).map((s) => s.trim()).filter(Boolean);

		const block = (indent: string): string[] => {
			const out = [this.buildLine(n, indent, deps)];
			if (n.description) for (const l of n.description.split(/\r?\n/)) out.push(`${indent}\t- > ${l}`);
			for (const s of subs) out.push(this.buildLine({ title: s }, `${indent}\t`));
			return out;
		};

		let path: string;
		if (parent) {
			const host = parent;
			await this.mutate(host, (lines, i, end) => {
				lines.splice(end + 1, 0, ...block(this.childIndent(lines, i, end)));
			});
			path = host.path;
		} else {
			path = this.targetPath(n.project);
			const file = await this.ensureFile(path);
			const out = block("");
			if (n.project) {
				await this.proc(file, (data) => {
					const eol = data.includes("\r\n") ? "\r\n" : "\n";
					const lines = data.split(/\r?\n/);
					insertBlock(lines, sectionInsertionIndex(lines, n.section ?? null), out);
					const joined = lines.join(eol);
					return joined.endsWith(eol) ? joined : joined + eol;
				});
			} else {
				await this.proc(file, (data) => {
					const eol = data.includes("\r\n") ? "\r\n" : "\n";
					const base = data.length && !data.endsWith("\n") ? data + eol : data;
					return base + out.join(eol) + eol;
				});
			}
		}

		// the task exists now: point the tasks it blocks at its id. One that fails does not undo the rest.
		let failed = 0;
		for (const c of blocked) {
			try {
				await this.update(c, { blockedBy: [...new Set([...c.blockedBy, ownId!])] });
			} catch (e) {
				failed++;
				if (!(e instanceof StaleError)) console.error("[obdoist]", e);
			}
		}
		if (failed) new Notice(t("task.stale"));
		return path;
	}

	/** Several new tasks, one undo step. Order is the order they are written. */
	async addTasks(items: NewTask[]): Promise<number> {
		for (const item of items) await this.addTask(item);
		return items.length;
	}

	/**
	 * Move a task block into another project note (or the inbox when `project` is undefined).
	 * `section` picks a heading in that note; null is the zone above the first section.
	 * Omitted, a project move still lands in that zone. Inside the same note, nothing
	 * moves unless `section` is given.
	 */
	async moveTask(task: Task, project?: string, section?: SectionRef | null): Promise<void> {
		if (this.targetPath(project) === task.path) {
			if (section !== undefined) await this.moveToSection(task, section);
			return;
		}
		let block: string[] = [];
		await this.mutate(task, (lines, i, end) => {
			block = lines.slice(i, end + 1);
		});
		await this.appendBlock(project, block, task.indent, project ? (section ?? null) : null);
		await this.delete(task); // remove from the source only after the copy succeeded
	}

	/**
	 * Apply `op` to each task, one after another (writes to the same note must not
	 * overlap). A task that fails, or is blocked, does not stop the rest. Each task
	 * gets ONE operation: a Task's `raw` is out of date as soon as it has been written.
	 */
	async bulk(tasks: Task[], op: (task: Task) => Promise<void>): Promise<{ ok: number; failed: number; blocked: number }> {
		const res = { ok: 0, failed: 0, blocked: 0 };
		for (const task of tasks) {
			try {
				await op(task);
				res.ok++;
			} catch (e) {
				if (e instanceof BlockedError) res.blocked++;
				else {
					res.failed++;
					if (!(e instanceof StaleError)) console.error("[obdoist]", e);
				}
			}
		}
		return res;
	}

	// ----------------------------------------------------------------- nesting

	/** Can `task` become a sub-task of `target`? (not itself, not under itself, not already its child) */
	static canNest(task: Task, target: Task): boolean {
		if (task === target || task.parent === target) return false;
		for (let p: Task | undefined = target; p; p = p.parent) if (p === task) return false;
		return true;
	}

	/** Can `task` sit beside `target`? Not itself, and not inside its own block. Works across notes. */
	static canPlace(task: Task, target: Task): boolean {
		if (task === target) return false;
		for (let p: Task | undefined = target; p; p = p.parent) if (p === task) return false;
		return true;
	}

	/** Can `task` be placed right before/after `target`? Same note, and not inside its own block. */
	static canReorder(task: Task, target: Task): boolean {
		return task.path === target.path && TaskEditor.canPlace(task, target);
	}

	/**
	 * Move `task` (with its sub-tasks and description) right before or after
	 * `target`, at the level of `target`: it becomes its sibling, wherever that is.
	 */
	async reorderTask(task: Task, target: Task, where: "before" | "after"): Promise<void> {
		if (!TaskEditor.canReorder(task, target)) throw new NestError();
		await this.relocateInFile(task, target, where);
	}

	/**
	 * Put `task` (with its block) immediately before or after `target`, at
	 * `target`'s level. Same note, or another: the block is copied first and
	 * removed from the source only afterwards.
	 */
	async placeTask(task: Task, target: Task, where: "before" | "after"): Promise<void> {
		if (!TaskEditor.canPlace(task, target)) throw new NestError();
		if (task.path === target.path) {
			await this.relocateInFile(task, target, where);
			return;
		}
		let block: string[] = [];
		await this.mutate(task, (lines, i, end) => {
			block = lines.slice(i, end + 1);
		});
		await this.mutate(target, (lines, i, end) => {
			const indent = /^\s*/.exec(lines[i])![0];
			lines.splice(where === "before" ? i : end + 1, 0, ...TaskEditor.reindent(block, task.indent, indent));
		});
		await this.delete(task);
	}

	/** Re-indent a block whose first line had indent `from` so it starts at indent `to`. */
	private static reindent(block: string[], from: string, to: string): string[] {
		return block.map((l) => (l.startsWith(from) ? to + l.slice(from.length) : l));
	}

	/**
	 * Make `task` a sub-task of `parent` (last child). Works across notes: the
	 * block is copied first and removed from the source only afterwards.
	 */
	async nestTask(task: Task, parent: Task): Promise<void> {
		if (!TaskEditor.canNest(task, parent)) throw new NestError();
		if (task.path !== parent.path) {
			let block: string[] = [];
			await this.mutate(task, (lines, i, end) => {
				block = lines.slice(i, end + 1);
			});
			await this.mutate(parent, (lines, i, end) => {
				const ci = this.childIndent(lines, i, end);
				lines.splice(end + 1, 0, ...TaskEditor.reindent(block, task.indent, ci));
			});
			await this.delete(task);
			return;
		}
		await this.relocateInFile(task, parent, "child");
	}

	/** Promote a sub-task to a sibling placed right after its parent. */
	async unnestTask(task: Task): Promise<void> {
		if (!task.parent) return;
		await this.relocateInFile(task, task.parent, "sibling");
	}

	private async relocateInFile(task: Task, anchor: Task, mode: "child" | "sibling" | "before" | "after"): Promise<void> {
		let stale = false;
		await this.proc(this.file(task.path), (data) => {
			const eol = data.includes("\r\n") ? "\r\n" : "\n";
			const lines = data.split(/\r?\n/);
			const ti = locate(lines, task);
			const ai0 = locate(lines, anchor);
			if (ti < 0 || ai0 < 0) {
				stale = true;
				return data;
			}
			const te = blockEnd(lines, ti, indentWidth(/^\s*/.exec(lines[ti])![0]));
			if (ai0 >= ti && ai0 <= te) throw new NestError(); // anchor lives inside the moved block
			const block = lines.splice(ti, te - ti + 1);
			const ai = locate(lines, anchor);
			if (ai < 0) {
				stale = true;
				return data;
			}
			const ae = blockEnd(lines, ai, indentWidth(/^\s*/.exec(lines[ai])![0]));
			const indent = mode === "child" ? this.childIndent(lines, ai, ae) : /^\s*/.exec(lines[ai])![0];
			lines.splice(mode === "before" ? ai : ae + 1, 0, ...TaskEditor.reindent(block, task.indent, indent));
			return lines.join(eol);
		});
		if (stale) {
			void this.index.reindexPath(task.path);
			throw new StaleError();
		}
	}

	// ------------------------------------------------------------------ labels

	/** A label name: drop a leading `#` and refuse spaces or marks a task tag cannot hold. */
	static labelName(raw: string): string {
		const name = raw.trim().replace(/^#+/, "");
		return isLabelName(name) ? name : "";
	}

	/**
	 * Rename a label on every task line that has it. A line that already has the new
	 * name drops the old one. Descriptions, comments, wikilinks and inline code are
	 * left alone. Returns the name it now has, the current name when nothing changed,
	 * or undefined when the name is unusable.
	 */
	async renameLabel(from: string, raw: string): Promise<string | undefined> {
		const next = TaskEditor.labelName(raw);
		if (!next) return undefined;
		if (next === from) return from;
		const paths = [...new Set(this.index.all.filter((t) => t.labels.includes(from)).map((t) => t.path))];
		for (const path of paths) {
			await this.proc(this.file(path), (data) => {
				const eol = data.includes("\r\n") ? "\r\n" : "\n";
				const lines = data.split(/\r?\n/);
				for (let i = 0; i < lines.length; i++) {
					if (!parseLine(lines[i])?.labels.includes(from)) continue;
					lines[i] = renameLabelInText(lines[i], from, next);
				}
				return lines.join(eol);
			});
			await this.index.reindexPath(path);
		}
		await this.rewriteFilterQueries((q) => rewriteLabelQuery(q, from, next));
		return next;
	}

	// ---------------------------------------------------------------- projects

	/** Project names become file names: drop what Obsidian forbids in them. */
	static projectName(raw: string): string {
		return raw.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
	}

	/**
	 * Create a project note (`# Tasks`) in the projects folder, under `parent` when given
	 * (`parent: "[[Parent]]"` in its frontmatter). `description` is the paragraph under that heading.
	 * Returns its name, or undefined if the name is unusable.
	 */
	async createProject(raw: string, parent?: string, description = ""): Promise<string | undefined> {
		const name = TaskEditor.projectName(raw);
		if (!name) return undefined;
		const existing = this.app.vault.getAbstractFileByPath(this.targetPath(name));
		if (existing instanceof TFile) return name; // already there: just open it
		const file = await this.ensureFile(this.targetPath(name));
		const head = parent && parent !== name ? `---\nparent: "[[${parent}]]"\n---\n` : "";
		const desc = descriptionLines(description);
		const body = desc.length ? `# Tasks\n${desc.join("\n")}\n` : `# Tasks\n`;
		await this.proc(file, (data) => data || `${head}${body}`);
		return name;
	}

	/**
	 * Rename a project note. Sub-projects whose `parent:` still names it, and habit logs
	 * that record it, follow. Returns the name it now has, the current name when nothing
	 * changed, or undefined when the name is unusable. Refuses a name another project has.
	 */
	async renameProject(name: string, raw: string): Promise<string | undefined> {
		const next = TaskEditor.projectName(raw);
		if (!next) return undefined;
		if (next === name) return name;
		const file = this.app.vault.getAbstractFileByPath(this.targetPath(name));
		if (!(file instanceof TFile)) throw new StaleError();
		if (this.projectTaken(file, next)) throw new ProjectExistsError();
		const children = [...this.index.childrenOf(name)];
		const logs = [...this.index.habits.values()].filter((h) => h.project === name && h.path);
		await this.rename(file, this.targetPath(next));
		for (const child of children) {
			const childFile = this.app.vault.getAbstractFileByPath(this.targetPath(child));
			if (!(childFile instanceof TFile)) continue;
			if (parseFrontmatterParent(await this.app.vault.read(childFile)) !== name) continue;
			await this.setProjectParent(child, next);
		}
		for (const h of logs) {
			const logFile = this.app.vault.getAbstractFileByPath(h.path!);
			if (!(logFile instanceof TFile)) continue;
			await this.proc(logFile, (data) => {
				const log = parseHabitLog(data, h.path);
				if (log?.project !== name) return data;
				return updateMeta(data, { title: log.title, project: next });
			});
		}
		await this.rewriteFilterQueries((q) => rewriteProjectQuery(q, name, next));
		return next;
	}

	/** True when another project note already has `name` (case-insensitive, like a file name). */
	private projectTaken(file: TFile, name: string): boolean {
		const target = this.targetPath(name);
		const other = this.app.vault.getAbstractFileByPath(target);
		if (other && other !== file) return true;
		const folder = normalizePath(this.settings().projectsFolder);
		const key = name.toLowerCase();
		for (const f of this.app.vault.getMarkdownFiles()) {
			if (f === file) continue;
			if (f.path !== normalizePath(`${folder}/${f.basename}.md`)) continue;
			if (f.basename.toLowerCase() === key) return true;
		}
		return false;
	}

	/** Put a project under `parent` (null = top level) by writing its `parent:` property. */
	async setProjectParent(name: string, parent: string | null): Promise<void> {
		const path = this.targetPath(name);
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) throw new StaleError();
		if (parent) {
			if (!(this.app.vault.getAbstractFileByPath(this.targetPath(parent)) instanceof TFile)) throw new StaleError();
			if (parent === name || this.index.descendantsOf(name).includes(parent)) throw new ProjectCycleError();
		}
		await this.fm(file, (fm: Record<string, unknown>) => {
			if (parent) fm.parent = `[[${parent}]]`;
			else delete fm.parent;
		});
		await this.index.reindexPath(path);
	}

	/** Another goal already has this name, or a note already sits at the path a new one would take. */
	private goalNameTaken(file: TFile | null, dir: string, name: string): boolean {
		const key = goalKey(name);
		if (this.index.goals.some((g) => g.key === key && g.path !== file?.path)) return true;
		const other = this.app.vault.getAbstractFileByPath(normalizePath(`${dir}/${name}.md`));
		return !!other && other !== file;
	}

	/**
	 * Create a goal note in the goals folder. The body is a heading plus empty sections;
	 * the page reads the frontmatter. Returns the note name, or undefined when the name
	 * or the folder is missing. `image` is copied into the vault and becomes the cover.
	 */
	async createGoal(fields: GoalFields, image?: PendingFile): Promise<string | undefined> {
		const folder = this.settings().goalsFolder.replace(/\/+$/, "");
		const name = TaskEditor.projectName(fields.name);
		if (!folder || !name) return undefined;
		if (this.goalNameTaken(null, folder, name)) throw new GoalExistsError();
		if (image) fields = { ...fields, cover: await this.storeImage(folder, image) };
		const file = await this.ensureFile(normalizePath(`${folder}/${name}.md`));
		await this.proc(file, (data) => (data.trim() ? data : renderNewGoal({ ...fields, name })));
		await this.index.refreshGoals();
		return name;
	}

	/**
	 * Write the dialog onto the goal note. A new name renames the file and retargets the
	 * tasks and habit logs that point at it. `image` is copied into the vault and becomes the cover.
	 * Returns the note name it has now.
	 */
	async updateGoal(goal: Goal, fields: GoalFields, image?: PendingFile): Promise<string> {
		const found = this.app.vault.getAbstractFileByPath(goal.path);
		if (!(found instanceof TFile)) throw new StaleError();
		let file: TFile = found;
		const name = TaskEditor.projectName(fields.name);
		if (!name) return goal.note;
		const dir = goal.path.includes("/") ? goal.path.slice(0, goal.path.lastIndexOf("/")) : "";
		if (name !== goal.note) {
			if (this.goalNameTaken(file, dir, name)) throw new GoalExistsError();
			await this.retargetGoal(goal.note, name);
			const next = normalizePath(`${dir ? dir + "/" : ""}${name}.md`);
			await this.rename(file, next);
			const moved = this.app.vault.getAbstractFileByPath(next);
			if (!(moved instanceof TFile)) throw new StaleError();
			file = moved;
		}
		if (image) fields = { ...fields, cover: await this.storeImage(this.settings().goalsFolder, image) };
		await this.fm(file, (fm) => applyGoalFrontmatter(fm, { ...fields, name }));
		if (name !== goal.note) await this.proc(file, (data) => renameGoalHeading(data, goal.note, name));
		await this.index.refreshGoals();
		return name;
	}

	/** Trash the goal note. Tasks that link it keep the link. */
	async deleteGoal(goal: Goal): Promise<boolean> {
		const file = this.app.vault.getAbstractFileByPath(goal.path);
		if (!(file instanceof TFile)) return false;
		await this.trash(file);
		await this.index.refreshGoals();
		return true;
	}

	/** Rewrite `🧭 [[from]]` on task lines and `goal:` on habit logs. */
	private async retargetGoal(from: string, to: string): Promise<void> {
		const key = goalKey(from);
		const paths = [...new Set(this.index.all.filter((task) => task.goal && goalKey(task.goal) === key).map((task) => task.path))];
		for (const path of paths) {
			await this.proc(this.file(path), (data) => renameGoalInText(data, from, to));
			await this.index.reindexPath(path);
		}
		for (const log of this.index.habits.values()) {
			if (!log.path || !log.goal || goalKey(log.goal) !== key) continue;
			const logFile = this.app.vault.getAbstractFileByPath(log.path);
			if (!(logFile instanceof TFile)) continue;
			await this.proc(logFile, (data) => {
				const parsed = parseHabitLog(data, log.path);
				if (!parsed?.goal || goalKey(parsed.goal) !== key) return data;
				return updateMeta(data, { title: parsed.title, project: parsed.project, goal: to });
			});
		}
	}

	/** Rewrite the goal note's text. A change that no longer applies (the note moved on) is a stale edit. */
	private async editGoalText(goal: Goal, fn: (data: string) => string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(goal.path);
		if (!(file instanceof TFile)) throw new StaleError();
		await this.proc(file, (data) => {
			const out = fn(data);
			if (out === data) throw new StaleError();
			return out;
		});
		await this.index.refreshGoals();
	}

	/** Tick or untick a key result in the goal note. */
	toggleKeyResult(goal: Goal, kr: KeyResult): Promise<void> {
		return this.editGoalText(goal, (data) => toggleKeyResultText(data, kr));
	}

	/** Add an open key result to the goal note. */
	addKeyResult(goal: Goal, text: string): Promise<void> {
		return this.editGoalText(goal, (data) => addKeyResultText(data, text));
	}

	/** Reword a key result. */
	editKeyResult(goal: Goal, kr: KeyResult, text: string): Promise<void> {
		return this.editGoalText(goal, (data) => editKeyResultText(data, kr, text));
	}

	/** Move a key result to position `to` among the key results. */
	moveKeyResult(goal: Goal, kr: KeyResult, to: number): Promise<void> {
		return this.editGoalText(goal, (data) => moveKeyResultText(data, kr, to));
	}

	/** Remove a key result line from the goal note. */
	removeKeyResult(goal: Goal, kr: KeyResult): Promise<void> {
		return this.editGoalText(goal, (data) => removeKeyResultText(data, kr));
	}

	/** Write a goal's `start` and/or `end`: what dragging its bar on the timeline does. */
	async setGoalDates(goal: Goal, patch: GoalDatesPatch): Promise<void> {
		if (patch.start === undefined && patch.end === undefined) return;
		const file = this.app.vault.getAbstractFileByPath(goal.path);
		if (!(file instanceof TFile)) throw new StaleError();
		await this.fm(file, (fm: Record<string, unknown>) => {
			if (patch.start !== undefined) fm.start = patch.start;
			if (patch.end !== undefined) fm.end = patch.end;
		});
		await this.index.refreshGoals();
	}

	/** Set a goal's `status` (pause it, let it go, finish it) without opening the dialog. */
	async setGoalStatus(path: string, status: GoalStatus): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) throw new StaleError();
		await this.fm(file, (fm: Record<string, unknown>) => {
			fm.status = status;
		});
		await this.index.refreshGoals();
	}

	/** Colour a project's `#` in the sidebar (`color:` in its note); null removes the property. A hex is stored lower-case. */
	async setProjectColor(name: string, color: ProjectColor | null): Promise<void> {
		const stored = color == null ? null : normalizeColor(color);
		if (color != null && !stored) return;
		const path = this.targetPath(name);
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) throw new StaleError();
		await this.fm(file, (fm: Record<string, unknown>) => {
			if (stored) fm.color = stored;
			else delete fm.color;
		});
		await this.index.reindexPath(path);
	}

	/**
	 * Send the project note, and the tasks inside it, to the trash. Its sub-projects move up
	 * to the deleted project's parent (or to the top level). No-op when the note is missing.
	 */
	async deleteProject(name: string): Promise<boolean> {
		const existing = this.app.vault.getAbstractFileByPath(this.targetPath(name));
		if (!(existing instanceof TFile)) return false;
		const grand = this.index.ancestorsOf(name)[0] ?? null; // nearest ancestor that exists
		for (const child of this.index.childrenOf(name)) await this.setProjectParent(child, grand);
		await this.trash(existing);
		return true;
	}

	// ----------------------------------------------------------------- members

	/**
	 * Create a member note (the note name is the name; `color` / `avatar` go in the frontmatter when given) in the members
	 * folder, or reuse the existing one (then `fields` are ignored). `image` is copied into the vault and becomes the avatar.
	 */
	async createMember(raw: string, fields: MemberFields = {}, image?: PendingFile): Promise<Member | undefined> {
		const name = sanitizeMemberName(raw);
		if (!name) return undefined;
		const path = normalizePath(`${this.settings().membersFolder}/${name}.md`);
		const existing = this.app.vault.getAbstractFileByPath(path);
		const fm: Record<string, unknown> = {};
		if (!(existing instanceof TFile)) {
			if (image) fields = { ...fields, avatar: await this.storeImage(this.settings().membersFolder, image) };
			const file = await this.ensureFile(path);
			const color = fields.color?.trim();
			const avatar = fields.avatar?.trim();
			const email = fields.email?.trim();
			const emailProp = this.settings().memberEmailProp?.trim() || DEFAULT_EMAIL_PROP;
			if ((color && isCssColor(color)) || (avatar && parseAvatar(avatar)) || (email && isEmail(email))) {
				await this.fm(file, (f: Record<string, unknown>) => {
					if (color && isCssColor(color)) f.color = color;
					if (avatar && parseAvatar(avatar)) f.avatar = avatar;
					if (email && isEmail(email)) f[emailProp] = email;
				});
				if (color && isCssColor(color)) fm.color = color;
				if (avatar && parseAvatar(avatar)) fm.avatar = avatar;
				if (email && isEmail(email)) fm[emailProp] = email;
			}
		}
		this.index.refreshMembers();
		return memberFromFile(path, name, fm, this.settings().memberEmailProp);
	}

	/**
	 * Change a member: `name` renames the note too (links in tasks follow when Obsidian's
	 * "Automatically update internal links" is on); `color` and
	 * `avatar` and `email` set (string) or remove (null) their property; the email goes in the property the settings name
	 * (the one the note already uses, when it differs only in case). Other frontmatter is left alone.
	 * Invalid colours, avatars and emails are ignored. `image` is copied into the vault and becomes the avatar.
	 * Returns the member as it is now.
	 */
	async updateMember(member: Member, edits: MemberEdits, image?: PendingFile): Promise<Member> {
		const file = this.app.vault.getAbstractFileByPath(member.path);
		if (!(file instanceof TFile)) throw new StaleError();
		let { path, note, name } = member;
		const clean = edits.name === undefined ? "" : sanitizeMemberName(edits.name);
		if (clean && clean !== member.name) {
			const key = memberKey(clean);
			if (this.index.members.some((m) => m.path !== member.path && m.key === key)) throw new MemberExistsError();
			const dir = member.path.includes("/") ? member.path.slice(0, member.path.lastIndexOf("/")) : "";
			const target = normalizePath(`${dir ? dir + "/" : ""}${clean}.md`);
			const other = this.app.vault.getAbstractFileByPath(target);
			if (other && other !== file) throw new MemberExistsError();
			if (target !== member.path) await this.rename(file, target);
			path = target;
			note = clean;
			name = clean;
		}
		if (image) edits = { ...edits, avatar: await this.storeImage(this.settings().membersFolder, image) };
		let color = member.color;
		let avatar = member.avatar;
		let email = member.email;
		const newColor = edits.color === undefined ? undefined : edits.color === null ? null : isCssColor(edits.color) ? edits.color.trim() : undefined;
		const newAvatar = edits.avatar === undefined ? undefined : edits.avatar === null ? null : parseAvatar(edits.avatar) ? edits.avatar.trim() : undefined;
		const newEmail = edits.email === undefined ? undefined : edits.email === null ? null : isEmail(edits.email) ? edits.email.trim() : undefined;
		const emailProp = this.settings().memberEmailProp?.trim() || DEFAULT_EMAIL_PROP;
		await this.fm(file, (fm: Record<string, unknown>) => {
			if (newColor === null) delete fm.color;
			else if (newColor) fm.color = newColor;
			if (newAvatar === null) delete fm.avatar;
			else if (newAvatar) fm.avatar = newAvatar;
			const emailKey = emailKeyIn(fm, emailProp) ?? emailProp;
			if (newEmail === null) delete fm[emailKey];
			else if (newEmail) fm[emailKey] = newEmail;
		});
		if (newColor !== undefined) color = newColor ?? undefined;
		if (newAvatar !== undefined) avatar = newAvatar ?? undefined;
		if (newEmail !== undefined) email = newEmail ?? undefined;
		// filters that name the member by `assigned:` follow the new note name
		if (note !== member.note) {
			const others = this.index.members.filter((m) => m.path !== member.path && m.path !== path).map((m) => m.note);
			await this.rewriteFilterQueries((q) => rewriteAssignedQuery(q, member.note, note, others));
		}
		this.index.refreshMembers();
		return { ...member, key: memberKey(note), name, note, path, color, avatar, email };
	}

	/** Send the member's note to the trash. Tasks that mention them keep the text. No-op when the note is missing. */
	async deleteMember(member: Member): Promise<boolean> {
		const file = this.app.vault.getAbstractFileByPath(member.path);
		if (!(file instanceof TFile)) return false;
		await this.trash(file);
		this.index.refreshMembers();
		return true;
	}

	// ----------------------------------------------------------------- filters

	/**
	 * Create a custom filter: a note in the filters folder with `type: filter`, a new `id` and the
	 * query. A taken name gets a number (`Name 2`). Returns undefined when the name or the query is
	 * empty or there is no filters folder.
	 */
	createFilter(fields: FilterFields): Promise<CustomFilter | undefined> {
		return this.importFilter(fields);
	}

	/**
	 * Write a filter note with the given `id`, as the migration from `data.json` does. It is not an undo
	 * step: nobody asked for it, so there is no toast.
	 */
	async importFilter(fields: FilterFields, id?: string): Promise<CustomFilter | undefined> {
		const folder = this.settings().filtersFolder.trim().replace(/\/+$/, "");
		const name = fields.name.trim();
		const query = fields.query.replace(/\s+/g, " ").trim();
		if (!folder || !name || !query) return undefined;
		const taken = new Set(this.index.filters.map((f) => f.id));
		const filter: CustomFilter = { id: id ?? genId(taken), name, query, color: fields.color?.trim() || undefined };
		const path = normalizePath(freeFilterPath(folder, name, (p) => !!this.app.vault.getAbstractFileByPath(normalizePath(p))));
		const file = await this.ensureFile(path);
		await this.proc(file, () => renderFilterNote(filter));
		// the note's name stands for the filter's name unless a character forced it to differ
		const made: CustomFilter = { ...filter, name: filterFileName(name) === name ? file.basename : name, path };
		this.index.upsertFilter(made);
		return made;
	}

	/** A copy of `source` under `name` with a new id. */
	async duplicateFilter(source: CustomFilter, name: string): Promise<CustomFilter | undefined> {
		return this.createFilter({ name, query: source.query, color: source.color });
	}

	/**
	 * Change a filter: `name` renames the note too (the id, and so every pin and layout, stays), `query`
	 * and `color` are properties. Other frontmatter and the text of the note are left alone.
	 */
	async updateFilter(filter: CustomFilter, edits: FilterEdits): Promise<CustomFilter> {
		const file = filter.path ? this.app.vault.getAbstractFileByPath(filter.path) : null;
		if (!(file instanceof TFile)) throw new StaleError();
		let path = file.path;
		let name = filter.name;
		const next = edits.name === undefined ? "" : edits.name.trim();
		if (next && next !== filter.name) {
			name = next;
			const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
			const wanted = filterFileName(next);
			if (wanted && wanted !== file.basename) {
				const target = normalizePath(freeFilterPath(dir, next, (p) => p !== path && !!this.app.vault.getAbstractFileByPath(normalizePath(p))));
				await this.rename(file, target);
				path = target;
			}
			// the note's name stands for the filter's name unless a character forced it to differ
			if (filterFileName(next) === next) name = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
		}
		const query = edits.query === undefined ? filter.query : edits.query.replace(/\s+/g, " ").trim() || filter.query;
		const color = edits.color === undefined ? filter.color : edits.color?.trim() || undefined;
		await this.fm(file, (fm: Record<string, unknown>) => {
			fm.type = "filter";
			fm.id = filter.id;
			if (filterFileName(name) === name) delete fm.name;
			else fm.name = name;
			fm.query = query;
			if (color) fm.color = color;
			else delete fm.color;
		});
		const updated: CustomFilter = { ...filter, name, query, color, path };
		this.index.upsertFilter(updated);
		return updated;
	}

	/** Send the filter's note to the trash. No-op when the note is missing. */
	async deleteFilter(filter: CustomFilter): Promise<boolean> {
		const file = filter.path ? this.app.vault.getAbstractFileByPath(filter.path) : null;
		if (!(file instanceof TFile)) return false;
		await this.trash(file);
		this.index.dropFilter(filter.id);
		return true;
	}

	/**
	 * Write `rewrite(query)` into every filter note whose query it changes. A rename of a project or a label
	 * calls it with the matching `rewrite*Query`. Returns how many notes changed.
	 */
	async rewriteFilterQueries(rewrite: (query: string) => string): Promise<number> {
		let n = 0;
		for (const f of [...this.index.filters]) {
			const next = rewrite(f.query);
			if (next === f.query) continue;
			const file = f.path ? this.app.vault.getAbstractFileByPath(f.path) : null;
			if (!(file instanceof TFile)) continue;
			await this.fm(file, (fm: Record<string, unknown>) => {
				fm.query = next;
			});
			this.index.upsertFilter({ ...f, query: next });
			n++;
		}
		return n;
	}

	// ---------------------------------------------------------------- sections

	/** Move a task block to the end of a section (null = zone above the first section) of its own note. */
	async moveToSection(task: Task, ref: SectionRef | null): Promise<void> {
		if ((task.sectionLine ?? null) === (ref?.line ?? null)) return;
		await this.mutate(task, (lines, i, end) => {
			const strip = /^\s*/.exec(lines[i])![0];
			const block = lines.splice(i, end - i + 1).map((l) => (strip && l.startsWith(strip) ? l.slice(strip.length) : l));
			insertBlock(lines, sectionInsertionIndex(lines, ref), block);
		});
	}

	private async editHeading(path: string, ref: SectionRef, fn: (lines: string[], at: number) => void): Promise<void> {
		let stale = false;
		await this.proc(this.file(path), (data) => {
			const eol = data.includes("\r\n") ? "\r\n" : "\n";
			const lines = data.split(/\r?\n/);
			const at = findSectionHeading(lines, ref);
			if (at < 0) {
				stale = true;
				return data;
			}
			fn(lines, at);
			return lines.join(eol);
		});
		if (stale) {
			void this.index.reindexPath(path);
			throw new StaleError();
		}
	}

	renameSection(path: string, ref: SectionRef, name: string): Promise<void> {
		const clean = name.replace(/\s+/g, " ").trim();
		if (!clean) return Promise.resolve();
		return this.editHeading(path, ref, (lines, at) => {
			const m = /^(#{1,6})\s+/.exec(lines[at])!;
			lines[at] = `${m[1]} ${clean}`;
		});
	}

	/** Set (or clear, with empty text) the paragraph that describes a section, right under its heading. */
	setSectionDescription(path: string, ref: SectionRef, text: string): Promise<void> {
		return this.editHeading(path, ref, (lines, at) => writeDescription(lines, at, text));
	}

	/** Set (or clear) the paragraph that describes a project, under its `#` heading (or at the top when it has none). */
	async setProjectDescription(name: string, text: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(this.targetPath(name));
		if (!(file instanceof TFile)) throw new StaleError();
		await this.proc(file, (data) => {
			const eol = data.includes("\r\n") ? "\r\n" : "\n";
			const lines = data.split(/\r?\n/);
			writeDescription(lines, projectDescriptionAnchor(lines), text);
			return lines.join(eol);
		});
	}

	/** Reorder sections: put `ref` (with everything under it) before/after `target`, in the same note. */
	async moveSection(path: string, ref: SectionRef, target: SectionRef, where: "before" | "after"): Promise<void> {
		let stale = false;
		await this.proc(this.file(path), (data) => {
			const eol = data.includes("\r\n") ? "\r\n" : "\n";
			const lines = data.split(/\r?\n/);
			try {
				if (!moveSectionLines(lines, ref, target, where)) return data;
			} catch (e) {
				if (!(e instanceof StaleError)) throw e;
				stale = true;
				return data;
			}
			return lines.join(eol);
		});
		if (stale) {
			void this.index.reindexPath(path);
			throw new StaleError();
		}
	}

	/** Removes only the heading line; its tasks stay in the note (they join the previous section). */
	deleteSection(path: string, ref: SectionRef): Promise<void> {
		return this.editHeading(path, ref, (lines, at) => {
			lines.splice(at, 1);
		});
	}

	/** Append a new `## name` section at the end of a project note (created if missing). */
	async addSection(project: string, name: string, description = ""): Promise<void> {
		const clean = name.replace(/\s+/g, " ").trim();
		if (!clean) return;
		const desc = description
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);
		const file = await this.ensureFile(this.targetPath(project));
		await this.proc(file, (data) => {
			const eol = data.includes("\r\n") ? "\r\n" : "\n";
			const base = data.replace(/\s+$/, "");
			// description right under the heading, then a blank line so tasks added later stay separate
			const block = [`## ${clean}`, ...desc, ...(desc.length ? [""] : [])].join(eol);
			return `${base}${base ? eol + eol : ""}${block}${eol}`;
		});
	}
}
