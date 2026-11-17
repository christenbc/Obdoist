/**
 * What an AI client can ask Obdoist to do.
 *
 * No Obsidian, no HTTP. The plugin implements this with the task editor while
 * the app is open. A later process for Obsidian Headless can implement the
 * same interface by reading the notes, and the tool list stays here.
 */

export interface TaskView {
	title: string;
	status: "open" | "in_progress" | "done" | "cancelled";
	path: string;
	/** 1-based line of the task in the note */
	line: number;
	/** the task line as it is written */
	raw: string;
	/** ⏳ planned date */
	date?: string;
	/** 📅 deadline */
	deadline?: string;
	start?: string;
	priority: number;
	labels: string[];
	project?: string;
	section?: string;
	assignee?: string;
	recurrence?: string;
	/** 🆔 */
	id?: string;
	/** ^hb-… without the caret */
	habitId?: string;
	blocked: boolean;
	time?: string;
}

export interface TaskDetail extends TaskView {
	description: string[];
	comments: { text: string; author?: string; at?: string }[];
	subtasks: { title: string; done: boolean; line: number }[];
}

export interface TaskRef {
	/** task id (🆔) or habit id (`hb-…` or `^hb-…`) */
	id?: string;
	path?: string;
	/** 1-based */
	line?: number;
}

export interface QueryData {
	tasks: TaskView[];
	total: number;
	truncated: boolean;
}

export interface Written {
	task: TaskView;
	/** the line this call wrote */
	line: string;
	/** the new open occurrence, when completing a repeating task created one */
	next?: string;
	/** the comment line, when this call added one */
	comment?: string;
}

export interface AddTaskInput {
	title: string;
	/** ⏳ YYYY-MM-DD */
	date?: string;
	/** 📅 YYYY-MM-DD */
	deadline?: string;
	time?: string;
	priority?: number;
	labels?: string[];
	assignee?: string;
	recurrence?: string;
	description?: string;
	/** project note name; omitted adds to the inbox */
	project?: string;
	/** heading in that project */
	section?: string;
}

export interface UpdateTaskInput extends TaskRef {
	title?: string;
	/** null clears it */
	date?: string | null;
	deadline?: string | null;
	priority?: number;
	labels?: string[];
	/** null clears it */
	assignee?: string | null;
}

export interface CommentInput extends TaskRef {
	text: string;
	/** member note name; omitted signs with Me when that is set */
	author?: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

export interface ObdoistApi {
	queryTasks(query: string): Promise<ApiResult<QueryData>>;
	getTask(ref: TaskRef): Promise<ApiResult<TaskDetail>>;
	listProjects(): Promise<ApiResult<{ name: string; parent?: string; archived: boolean }[]>>;
	listMembers(): Promise<ApiResult<{ name: string; note: string; email?: string }[]>>;
	habitSummary(): Promise<ApiResult<{ id: string; title: string; project?: string; streak: number; best: number; rate30: number | null; target?: number }[]>>;
	addTask(input: AddTaskInput): Promise<ApiResult<Written>>;
	updateTask(input: UpdateTaskInput): Promise<ApiResult<Written>>;
	completeTask(ref: TaskRef): Promise<ApiResult<Written>>;
	reopenTask(ref: TaskRef): Promise<ApiResult<Written>>;
	cancelTask(ref: TaskRef): Promise<ApiResult<Written>>;
	skipHabit(ref: TaskRef): Promise<ApiResult<Written>>;
	addComment(input: CommentInput): Promise<ApiResult<Written>>;
}
