import type { App } from "obsidian";
import type { Task } from "../model";

/**
 * Open the note that contains the task, on that line.
 * Source mode puts the cursor there and flashes the line.
 * Reading mode scrolls to the block and flashes it (and unfolds a collapsed heading).
 */
export function openTaskSource(app: App, task: Pick<Task, "path" | "line">): Promise<void> {
	return app.workspace.openLinkText(task.path, "", false, { eState: { line: task.line, focus: true } });
}
