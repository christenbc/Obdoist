import type { SectionRef } from "../editor";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import { navKey, type NavTarget, type Task } from "../model";
import { structuralDrag } from "./dragset";
import { setToastLink } from "./UndoToast";

/** Where a task lives after it is sent to `project` (no project means the inbox). */
export function placeOf(project?: string): NavTarget {
	return project ? { type: "project", name: project } : { type: "inbox" };
}

/** The move would take the task off the screen the user is looking at. */
export function leavesView(from: NavTarget, project?: string): boolean {
	return navKey(placeOf(project)) !== navKey(from);
}

function arm(plugin: ObdoistPlugin, from: NavTarget, project?: string): void {
	if (!leavesView(from, project)) return;
	const name = project ?? t("nav.inbox");
	setToastLink({
		label: t("toast.open", name),
		onClick: () => plugin.openTasks(placeOf(project)),
	});
}

/**
 * Move one task. The undo toast then offers to open the project (or inbox)
 * it landed in, when that is not the screen already open.
 */
export async function relocateTask(
	plugin: ObdoistPlugin,
	from: NavTarget,
	task: Task,
	project?: string,
	section?: SectionRef | null,
): Promise<void> {
	arm(plugin, from, project);
	try {
		await plugin.editor.run(() => plugin.editor.moveTask(task, project, section));
	} finally {
		setToastLink(null);
	}
}

/**
 * The dragged tasks that dropping on `project` (none means the inbox) would really move: a sub-task
 * travels with its parent, and a task that already lives in that note stays where it is.
 */
export function tasksToRelocate(tasks: Task[], targetPath: string): Task[] {
	return structuralDrag(tasks).filter((x) => x.path !== targetPath);
}

/** After adding a task: offer to open the project (or inbox) it went to, unless it is already on screen. */
export function armAddedLink(plugin: ObdoistPlugin, project?: string): void {
	const from = plugin.currentNav();
	if (from) arm(plugin, from, project);
	else setToastLink({ label: t("toast.open", project ?? t("nav.inbox")), onClick: () => plugin.openTasks(placeOf(project)) });
}

/** Queue the same link before a batch move. Clear it afterwards; the toast keeps its own copy. */
export function armPlaceLink(plugin: ObdoistPlugin, from: NavTarget, project?: string): void {
	arm(plugin, from, project);
}

export function clearPlaceLink(): void {
	setToastLink(null);
}
