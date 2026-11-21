/**
 * Dates, Todoist-style, on top of the Tasks emoji format:
 *   ⏳ scheduled  = the task's DATE (when you plan to do it)
 *   📅 due        = its DEADLINE (only when a ⏳ date exists as well)
 * A task that only has 📅 (older notes, other tools) uses it as its date.
 * A repeating task has a date and no deadline: 📅 beside ⏳ is not one.
 */
import type { LinePatch } from "./codec";
import { parseNatural } from "./dates";
import type { Task } from "./model";

type Dates = Pick<Task, "scheduled" | "due"> & { recurrence?: string | null };

export const taskDate = (x: Dates): string | undefined => x.scheduled ?? x.due;

/** 📅 counts as a deadline only next to ⏳, and never on a repeating task. */
export const taskDeadline = (x: Dates): string | undefined => (x.scheduled && x.due && !x.recurrence?.trim() ? x.due : undefined);

/** Patch that sets (or clears, with null) a task's date. Date-only-in-📅 tasks are migrated to ⏳. */
export function datePatch(x: Dates, date: string | null): LinePatch {
	if (date === null) {
		// clearing the date of a repeating task also drops the deadline, so the old 📅 does not become the date
		if (x.recurrence?.trim() && x.scheduled && x.due) return { scheduled: null, due: null };
		return x.scheduled ? { scheduled: null } : { due: null };
	}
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

/** Date, time and repeat as the task dialog edits them. The deadline is not one of these. */
export interface ScheduleDraft {
	date: string;
	time: string;
	recurrence: string;
}

/**
 * Which of those fields the title has already supplied during this edit.
 * Removing the phrase clears the field. A saved value the title never mentioned stays.
 */
export interface ScheduleLink {
	date: boolean;
	time: boolean;
	recurrence: boolean;
}

export const UNLINKED_SCHEDULE: ScheduleLink = { date: false, time: false, recurrence: false };

/**
 * The title was rewritten, so the schedule follows it again. A recognised date,
 * time or repeat replaces that field. The words stay in the title. A field the
 * title had set, and no longer mentions, is cleared.
 */
export function scheduleFromTitle(title: string, draft: ScheduleDraft, linked: ScheduleLink, now = new Date()): ScheduleLink {
	const nl = parseNatural(title, now);
	const next: ScheduleLink = { ...linked };
	if (nl.due) {
		draft.date = nl.due;
		next.date = true;
	} else if (linked.date) {
		draft.date = "";
		next.date = false;
	}
	if (nl.time) {
		draft.time = nl.time;
		next.time = true;
	} else if (linked.time) {
		draft.time = "";
		next.time = false;
	}
	if (nl.recurrence) {
		draft.recurrence = nl.recurrence;
		next.recurrence = true;
	} else if (linked.recurrence) {
		draft.recurrence = "";
		next.recurrence = false;
	}
	return next;
}
