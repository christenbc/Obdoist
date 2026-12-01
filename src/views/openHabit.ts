import { Notice } from "obsidian";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import type { Task } from "../model";

/**
 * Open the habit page of a recurring task. A task that was never completed or skipped has no habit yet,
 * so its habit log is created first.
 */
export async function openHabit(plugin: ObdoistPlugin, task: Task): Promise<void> {
	const id = await plugin.editor.run(() => plugin.editor.ensureHabit(task));
	if (id === undefined) return; // the write failed and the editor already said so
	if (!id) {
		new Notice(t("habit.unavailable"));
		return;
	}
	plugin.openTasks({ type: "habit", id });
}
