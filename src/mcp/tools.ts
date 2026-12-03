/**
 * MCP tool list. Depends only on {@link ObdoistApi}: no Obsidian, no sockets.
 */
import type { AddTaskInput, ApiResult, CommentInput, ObdoistApi, TaskRef, UpdateTaskInput } from "./api";

export interface ToolSpec {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
}

const REF = {
	type: "object",
	properties: {
		id: { type: "string", description: "Task id (🆔) or habit id (^hb-… or hb-…)." },
		path: { type: "string", description: "Vault path of the note, when id is omitted." },
		line: { type: "integer", minimum: 1, description: "1-based line of the task in that note." },
	},
} as const;

const refProps = REF.properties;

export const TOOLS: ToolSpec[] = [
	{
		name: "query_tasks",
		description:
			"Filter tasks with Obdoist's English query language (the same one as saved filters). Examples: today, overdue, p1 & #work, assigned: me, /\"Web launch\" & !blocked. ⏳ is the planned date; 📅 is the deadline. Returns open tasks unless the query says completed or cancelled. Archived projects are left out.",
		inputSchema: {
			type: "object",
			properties: { query: { type: "string", description: "Filter query. Keywords are English." } },
			required: ["query"],
		},
	},
	{
		name: "get_task",
		description: "One task, with its description, comments and sub-tasks. Pass id, or path and line.",
		inputSchema: { ...REF, required: [] },
	},
	{
		name: "list_projects",
		description: "Project notes, with parent and whether the project is archived.",
		inputSchema: { type: "object", properties: {} },
	},
	{
		name: "list_members",
		description: "People tasks can be assigned to. Use the note name as assignee.",
		inputSchema: { type: "object", properties: {} },
	},
	{
		name: "habit_summary",
		description: "Each habit log: current streak, best streak, and completion rate over the last 30 days.",
		inputSchema: { type: "object", properties: {} },
	},
	{
		name: "add_task",
		description:
			"Add a task to the inbox, or to a project (and optionally a section). The date is the planned day (⏳). The deadline is 📅. A repeating task has no deadline. Returns the line that was written.",
		inputSchema: {
			type: "object",
			properties: {
				title: { type: "string" },
				date: { type: "string", description: "YYYY-MM-DD, written as ⏳." },
				deadline: { type: "string", description: "YYYY-MM-DD, written as 📅. Dropped when the task repeats." },
				time: { type: "string", description: "HH:MM" },
				priority: { type: "integer", minimum: 1, maximum: 4, description: "1 is highest. 4 clears it." },
				labels: { type: "array", items: { type: "string" } },
				assignee: { type: "string", description: "Member note name." },
				recurrence: { type: "string", description: "English rule, such as every day or every week on Monday." },
				description: { type: "string" },
				project: { type: "string", description: "Project note name. Omit for the inbox." },
				section: { type: "string", description: "Heading inside the project." },
			},
			required: ["title"],
		},
	},
	{
		name: "update_task",
		description: "Patch one task. Only the fields you pass change. null clears date, deadline or assignee. A repeating task keeps no deadline. Returns the line.",
		inputSchema: {
			type: "object",
			properties: {
				...refProps,
				title: { type: "string" },
				date: { type: ["string", "null"] },
				deadline: { type: ["string", "null"] },
				priority: { type: "integer", minimum: 1, maximum: 4 },
				labels: { type: "array", items: { type: "string" } },
				assignee: { type: ["string", "null"] },
			},
		},
	},
	{
		name: "complete_task",
		description: "Complete a task the way the app does, including the next date and the habit log when it repeats. A finished task is left as it is.",
		inputSchema: REF,
	},
	{
		name: "reopen_task",
		description: "Reopen a completed or cancelled task. An open task is left as it is.",
		inputSchema: REF,
	},
	{
		name: "cancel_task",
		description: "Cancel a task ([-] and today's ❌). This does not move a repeating task to its next date.",
		inputSchema: REF,
	},
	{
		name: "skip_habit",
		description: "Skip this occurrence of a repeating task and log the day as skipped.",
		inputSchema: REF,
	},
	{
		name: "add_comment",
		description: "Append a comment under a task. author is a member note name; omit it to sign with Me.",
		inputSchema: {
			type: "object",
			properties: { ...refProps, text: { type: "string" }, author: { type: "string" } },
			required: ["text"],
		},
	},
];

export async function callTool(api: ObdoistApi, name: string, raw: unknown): Promise<ApiResult<unknown>> {
	const args = isRecord(raw) ? raw : {};
	switch (name) {
		case "query_tasks": {
			const query = optStr(args.query);
			if (!query) return fail("Pass a query, for example today or p1 & overdue.");
			return api.queryTasks(query);
		}
		case "get_task":
			return withRef(args, (ref) => api.getTask(ref));
		case "list_projects":
			return api.listProjects();
		case "list_members":
			return api.listMembers();
		case "habit_summary":
			return api.habitSummary();
		case "add_task":
			return add(api, args);
		case "update_task":
			return update(api, args);
		case "complete_task":
			return withRef(args, (ref) => api.completeTask(ref));
		case "reopen_task":
			return withRef(args, (ref) => api.reopenTask(ref));
		case "cancel_task":
			return withRef(args, (ref) => api.cancelTask(ref));
		case "skip_habit":
			return withRef(args, (ref) => api.skipHabit(ref));
		case "add_comment":
			return comment(api, args);
		default:
			return fail(`Unknown tool: ${name}`);
	}
}

async function add(api: ObdoistApi, args: Record<string, unknown>): Promise<ApiResult<unknown>> {
	const title = optStr(args.title);
	if (!title) return fail("Pass a title.");
	const input: AddTaskInput = { title };
	const date = ymd(args.date, "date");
	if (date === false) return fail("date must be YYYY-MM-DD.");
	if (date) input.date = date;
	const deadline = ymd(args.deadline, "deadline");
	if (deadline === false) return fail("deadline must be YYYY-MM-DD.");
	if (deadline) input.deadline = deadline;
	const time = optStr(args.time);
	if (args.time !== undefined && !time) return fail("time must be HH:MM.");
	if (time && !/^\d{1,2}:\d{2}$/.test(time)) return fail("time must be HH:MM.");
	if (time) input.time = time;
	const priority = prio(args.priority);
	if (priority === false) return fail("priority must be 1, 2, 3 or 4.");
	if (priority) input.priority = priority;
	const labels = strList(args.labels);
	if (labels === false) return fail("labels must be a list of strings.");
	if (labels) input.labels = labels;
	const assignee = optStr(args.assignee);
	if (assignee) input.assignee = assignee;
	const recurrence = optStr(args.recurrence);
	if (recurrence) input.recurrence = recurrence;
	const description = optStr(args.description);
	if (description) input.description = description;
	const project = optStr(args.project);
	if (project) input.project = project;
	const section = optStr(args.section);
	if (section) input.section = section;
	return api.addTask(input);
}

async function update(api: ObdoistApi, args: Record<string, unknown>): Promise<ApiResult<unknown>> {
	const ref = readRef(args);
	if ("error" in ref) return ref;
	const input: UpdateTaskInput = { ...ref };
	let touched = false;
	if ("title" in args) {
		const title = optStr(args.title);
		if (!title) return fail("title must be text.");
		input.title = title;
		touched = true;
	}
	if ("date" in args) {
		const date = ymd(args.date, "date", true);
		if (date === false) return fail("date must be YYYY-MM-DD or null.");
		input.date = date;
		touched = true;
	}
	if ("deadline" in args) {
		const deadline = ymd(args.deadline, "deadline", true);
		if (deadline === false) return fail("deadline must be YYYY-MM-DD or null.");
		input.deadline = deadline;
		touched = true;
	}
	if ("priority" in args) {
		const priority = prio(args.priority);
		if (priority === false) return fail("priority must be 1, 2, 3 or 4.");
		input.priority = priority;
		touched = true;
	}
	if ("labels" in args) {
		const labels = strList(args.labels);
		if (labels === false) return fail("labels must be a list of strings.");
		input.labels = labels;
		touched = true;
	}
	if ("assignee" in args) {
		if (args.assignee === null) input.assignee = null;
		else {
			const assignee = optStr(args.assignee);
			if (!assignee) return fail("assignee must be a member name or null.");
			input.assignee = assignee;
		}
		touched = true;
	}
	if (!touched) return fail("Pass a field to change.");
	return api.updateTask(input);
}

async function comment(api: ObdoistApi, args: Record<string, unknown>): Promise<ApiResult<unknown>> {
	const ref = readRef(args);
	if ("error" in ref) return ref;
	const text = optStr(args.text);
	if (!text) return fail("Pass the comment text.");
	const input: CommentInput = { ...ref, text };
	const author = optStr(args.author);
	if (author) input.author = author;
	return api.addComment(input);
}

function withRef(args: Record<string, unknown>, go: (ref: TaskRef) => Promise<ApiResult<unknown>>): Promise<ApiResult<unknown>> {
	const ref = readRef(args);
	if ("error" in ref) return Promise.resolve(ref);
	return go(ref);
}

function readRef(args: Record<string, unknown>): TaskRef | { ok: false; error: string } {
	const id = optStr(args.id);
	const path = optStr(args.path);
	const line = args.line;
	if (id) return { id, path, line: typeof line === "number" ? line : undefined };
	if (path && typeof line === "number" && Number.isInteger(line) && line > 0) return { path, line };
	return fail("Pass id (a task id or ^hb-…), or path and line.");
}

function fail(error: string): { ok: false; error: string } {
	return { ok: false, error };
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return !!v && typeof v === "object" && !Array.isArray(v);
}

function optStr(v: unknown): string | undefined {
	return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

/** false = invalid. null when clearing is allowed and the value is null. */
function ymd(v: unknown, _field: string, allowNull = false): string | null | false | undefined {
	if (v === undefined) return undefined;
	if (v === null) return allowNull ? null : false;
	if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
	return v;
}

function prio(v: unknown): number | false | undefined {
	if (v === undefined) return undefined;
	if (v === 1 || v === 2 || v === 3 || v === 4) return v;
	return false;
}

function strList(v: unknown): string[] | false | undefined {
	if (v === undefined) return undefined;
	if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) return false;
	return (v as string[]).map((x) => x.trim()).filter(Boolean);
}
