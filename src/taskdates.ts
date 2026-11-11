/**
 * Dates, Todoist-style, on top of the Tasks emoji format:
 *   ⏳ scheduled  = the task's DATE (when you plan to do it)
 *   📅 due        = its DEADLINE (only when a ⏳ date exists as well)
 * A task that only has 📅 (older notes, other tools) uses it as its date.
 */
import type { LinePatch } from "./codec";
import type { Task } from "./model";

type Dates = Pick<Task, "scheduled" | "due">;

export const taskDate = (x: Dates): string | undefined => x.scheduled ?? x.due;

export const taskDeadline = (x: Dates): string | undefined => (x.scheduled ? x.due : undefined);

/** Patch that sets (or clears, with null) a task's date. Date-only-in-📅 tasks are migrated to ⏳. */
export function datePatch(x: Dates, date: string | null): LinePatch {
	if (date === null) return x.scheduled ? { scheduled: null } : { due: null };
	return x.scheduled || !x.due ? { scheduled: date } : { scheduled: date, due: null };
}

/** Patch for the detail dialog's Date and Deadline fields (`base` = values shown when it opened). */
export function detailDatePatch(
	x: Dates,
	draft: { date: string; deadline: string },
	base: { date: string; deadline: string },
): LinePatch {
	const dateChanged = draft.date !== base.date;
	const deadlineChanged = draft.deadline !== base.deadline;
	if (!dateChanged && !deadlineChanged) return {};
	const legacy = !x.scheduled && !!x.due; // the 📅 is really the date
	if (legacy && !deadlineChanged) return datePatch(x, draft.date || null);
	return { scheduled: draft.date || null, due: draft.deadline || null };
}
