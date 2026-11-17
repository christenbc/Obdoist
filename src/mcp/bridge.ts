/**
 * The app's implementation of {@link ObdoistApi}. Every write goes through
 * TaskEditor, so the view updates and undo keeps working.
 */
import { FileSystemAdapter } from "obsidian";
import { today } from "../dates";
import { BlockedError, CycleError, StaleError, type SectionRef } from "../editor";
import { summarize } from "../habits";
import type ObdoistPlugin from "../main";
import type { Task } from "../model";
import type { AddTaskInput, ApiResult, CommentInput, ObdoistApi, TaskRef, UpdateTaskInput, Written } from "./api";
import { resolveTask, runQuery, toDetail, toView } from "./tasks";

const TOKEN_KEY = "mcp-token";

declare const require: ((id: string) => { randomBytes: (n: number) => { toString: (enc: string) => string } }) | undefined;

function randomToken(): string {
	if (typeof require !== "function") throw new Error("Node is not available");
	return require("crypto").randomBytes(32).toString("hex");
}

export function vaultKey(plugin: ObdoistPlugin): string {
	const adapter = plugin.app.vault.adapter;
	return adapter instanceof FileSystemAdapter ? adapter.getBasePath() : plugin.app.vault.getName();
}

/** Per vault, on this device. Not written to data.json, so Sync does not carry it. */
export function mcpToken(plugin: ObdoistPlugin): string {
	const cur = plugin.app.loadLocalStorage(TOKEN_KEY);
	if (typeof cur === "string" && /^[a-f0-9]{64}$/.test(cur)) return cur;
	const next = randomToken();
	plugin.app.saveLocalStorage(TOKEN_KEY, next);
	return next;
}

export function createApi(plugin: ObdoistPlugin): ObdoistApi {
	let tail = Promise.resolve();
	const lock = <T>(fn: () => Promise<T>): Promise<T> => {
		const run = tail.then(fn, fn);
		tail = run.then(
			() => undefined,
			() => undefined,
		);
		return run;
	};

	const ready = async () => {
		await plugin.index.ensureBuilt();
	};

	const find = (ref: TaskRef): Task | ApiResult<never> => {
		const task = resolveTask(plugin.index.all, ref);
		return task ?? { ok: false, error: "Task not found." };
	};

	const written = async (path: string, line: number, beforeRaw: string, habitId?: string): Promise<ApiResult<Written>> => {
		await plugin.index.reindexPath(path);
		const tasks = plugin.index.all.filter((t) => t.path === path);
		const task = tasks.find((t) => t.line === line) ?? tasks.find((t) => t.raw === beforeRaw);
		if (!task) return { ok: false, error: "The task was written, but it could not be read back." };
		const id = task.habitId ?? habitId;
		const next = id ? tasks.find((t) => t.habitId === id && !t.done && !t.cancelled && t.line !== task.line) : undefined;
		return { ok: true, data: { task: toView(task), line: task.raw, next: next?.raw } };
	};

	return {
		queryTasks: (query) =>
			lock(async () => {
				await ready();
				return runQuery(plugin.index.activeTasks, query, today(), plugin.settings.me);
			}),

		getTask: (ref) =>
			lock(async () => {
				await ready();
				const task = find(ref);
				if ("ok" in task) return task;
				return { ok: true, data: toDetail(task) };
			}),

		listProjects: () =>
			lock(async () => {
				await ready();
				const data = plugin.index.projectNames(true).map((name) => ({
					name,
					parent: plugin.index.parentOf(name),
					archived: plugin.index.archived.has(name),
				}));
				return { ok: true, data };
			}),

		listMembers: () =>
			lock(async () => {
				await ready();
				plugin.index.refreshMembers();
				return {
					ok: true,
					data: plugin.index.members.map((m) => ({ name: m.name, note: m.note, email: m.email })),
				};
			}),

		habitSummary: () =>
			lock(async () => {
				await ready();
				await plugin.index.refreshHabits();
				const rows = summarize([...plugin.index.habits.values()], today(), plugin.settings.weekStart);
				return {
					ok: true,
					data: rows.map((h) => ({
						id: h.id,
						title: h.title,
						project: h.project,
						streak: h.stats.current,
						best: h.stats.best,
						rate30: h.stats.rate30,
						target: h.target,
					})),
				};
			}),

		addTask: (input) => lock(() => addTask(plugin, input)),

		updateTask: (input) =>
			lock(async () => {
				await ready();
				const task = find(input);
				if ("ok" in task) return task;
				const patch: Parameters<ObdoistPlugin["editor"]["update"]>[1] = {};
				if (input.title !== undefined) patch.title = input.title;
				if (input.date !== undefined) patch.scheduled = input.date;
				if (input.deadline !== undefined) patch.due = input.deadline;
				if (input.priority !== undefined) patch.priority = input.priority as 1 | 2 | 3 | 4;
				if (input.labels !== undefined) patch.labels = input.labels;
				if (input.assignee !== undefined) patch.assignee = input.assignee;
				try {
					await plugin.editor.update(task, patch);
				} catch (e) {
					return failed(e);
				}
				return written(task.path, task.line, task.raw, task.habitId);
			}),

		completeTask: (ref) =>
			lock(async () => {
				await ready();
				const task = find(ref);
				if ("ok" in task) return task;
				if (task.cancelled) return { ok: false, error: "This task is cancelled. Reopen it first." };
				if (task.done) return { ok: true, data: { task: toView(task), line: task.raw } };
				try {
					await plugin.editor.toggle(task);
				} catch (e) {
					return failed(e);
				}
				return written(task.path, task.line, task.raw, task.habitId);
			}),

		reopenTask: (ref) =>
			lock(async () => {
				await ready();
				const task = find(ref);
				if ("ok" in task) return task;
				if (!task.done && !task.cancelled) return { ok: true, data: { task: toView(task), line: task.raw } };
				try {
					if (task.cancelled) await plugin.editor.setCancelled(task, false);
					else await plugin.editor.toggle(task);
				} catch (e) {
					return failed(e);
				}
				return written(task.path, task.line, task.raw, task.habitId);
			}),

		cancelTask: (ref) =>
			lock(async () => {
				await ready();
				const task = find(ref);
				if ("ok" in task) return task;
				if (task.cancelled) return { ok: true, data: { task: toView(task), line: task.raw } };
				try {
					await plugin.editor.setCancelled(task, true);
				} catch (e) {
					return failed(e);
				}
				return written(task.path, task.line, task.raw, task.habitId);
			}),

		skipHabit: (ref) =>
			lock(async () => {
				await ready();
				const task = find(ref);
				if ("ok" in task) return task;
				if (!task.recurrence || task.done || task.cancelled) return { ok: false, error: "Only an open repeating task can be skipped." };
				try {
					await plugin.editor.skipHabit(task);
				} catch (e) {
					return failed(e);
				}
				return written(task.path, task.line, task.raw, task.habitId);
			}),

		addComment: (input) =>
			lock(async () => {
				await ready();
				const task = find(input);
				if ("ok" in task) return task;
				const author = input.author ?? memberName(plugin);
				try {
					await plugin.editor.addComment(task, input.text, author);
				} catch (e) {
					return failed(e);
				}
				await plugin.index.reindexPath(task.path);
				const next = plugin.index.all.find((t) => t.path === task.path && t.line === task.line);
				if (!next) return { ok: false, error: "The comment was written, but the task could not be read back." };
				const comment = next.comments[next.comments.length - 1];
				return { ok: true, data: { task: toView(next), line: next.raw, comment: comment?.raw } };
			}),
	};
}

async function addTask(plugin: ObdoistPlugin, input: AddTaskInput): Promise<ApiResult<Written>> {
	await plugin.index.ensureBuilt();
	let section: SectionRef | undefined;
	if (input.section) {
		if (!input.project) return { ok: false, error: "A section needs a project." };
		const path = plugin.editor.targetPath(input.project);
		const hit = plugin.index.sectionsOf(path).find((s) => s.name === input.section);
		if (!hit) return { ok: false, error: "Section not found." };
		section = { name: hit.name, line: hit.line };
	}
	const title = withLabels(input.title, input.labels);
	const path = plugin.editor.targetPath(input.project);
	const before = new Set(plugin.index.all.filter((t) => t.path === path).map((t) => t.raw));
	try {
		await plugin.editor.addTask({
			title,
			due: input.date,
			deadline: input.deadline,
			time: input.time,
			priority: input.priority as 1 | 2 | 3 | 4 | undefined,
			assignee: input.assignee,
			recurrence: input.recurrence,
			description: input.description,
			project: input.project,
			section,
		});
	} catch (e) {
		return failed(e);
	}
	await plugin.index.reindexPath(path);
	const added = plugin.index.all.filter((t) => t.path === path && !before.has(t.raw)).sort((a, b) => b.line - a.line);
	const task = added[0] ?? plugin.index.all.filter((t) => t.path === path).sort((a, b) => b.line - a.line)[0];
	if (!task) return { ok: false, error: "The task was written, but it could not be read back." };
	return { ok: true, data: { task: toView(task), line: task.raw } };
}

function withLabels(title: string, labels: string[] | undefined): string {
	let out = title.trim();
	for (const raw of labels ?? []) {
		const label = raw.replace(/^#/, "").trim();
		if (!label || out.includes(`#${label}`)) continue;
		out += ` #${label}`;
	}
	return out;
}

function memberName(plugin: ObdoistPlugin): string | undefined {
	if (!plugin.settings.me) return undefined;
	return plugin.index.members.find((m) => m.key === plugin.settings.me)?.note;
}

function failed(e: unknown): ApiResult<never> {
	if (e instanceof BlockedError) return { ok: false, error: "This task is blocked by an unfinished one." };
	if (e instanceof StaleError) return { ok: false, error: "The task changed in the file. Read it again and retry." };
	if (e instanceof CycleError) return { ok: false, error: "That change would create a cycle." };
	return { ok: false, error: e instanceof Error && e.message ? e.message : "Could not write the task." };
}
