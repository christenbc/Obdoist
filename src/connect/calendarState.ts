import type { CalendarLink } from "./calendarSync";
import type { CalendarProviderId } from "./calendarPlan";
import type { Settings } from "../settings";

type State = Pick<
	Settings,
	"calendarSync" | "calendarFilter" | "calendarTitle" | "calendarDuration" | "calendarReminders" | "calendarLinks" | "calendarOffered" | "calendarUploaded" | "calendarSkipped" | "calendarLastOk" | "calendarLastError"
>;

const provider = (x: unknown): x is CalendarProviderId => x === "google" || x === "microsoft";

/** Saved calendar-sync settings made safe to use: a wrong type or a value out of range falls back to the default. */
export function cleanCalendarSync(saved: Partial<Record<keyof State, unknown>>): State {
	const duration = typeof saved.calendarDuration === "number" ? saved.calendarDuration : Number(saved.calendarDuration);
	const links: CalendarLink[] = [];
	if (Array.isArray(saved.calendarLinks)) {
		for (const raw of saved.calendarLinks) {
			const l = raw as Partial<CalendarLink> | null;
			if (!l || !provider(l.provider) || (l.status !== "ok" && l.status !== "reauth")) continue;
			links.push({ provider: l.provider, status: l.status, calendarName: String(l.calendarName ?? ""), email: String(l.email ?? ""), lastSyncAt: typeof l.lastSyncAt === "string" ? l.lastSyncAt : null });
		}
	}
	const skipped: Record<string, string> = {};
	if (saved.calendarSkipped && typeof saved.calendarSkipped === "object") {
		for (const [ref, key] of Object.entries(saved.calendarSkipped)) if (typeof key === "string") skipped[ref] = key;
	}
	return {
		calendarSync: saved.calendarSync === true,
		calendarFilter: typeof saved.calendarFilter === "string" ? saved.calendarFilter : "",
		calendarTitle: saved.calendarTitle === "generic" ? "generic" : "task",
		calendarDuration: Number.isInteger(duration) && duration >= 5 && duration <= 480 ? duration : 30,
		calendarReminders: saved.calendarReminders === "calendar" || saved.calendarReminders === "obdoist" ? saved.calendarReminders : "both",
		calendarLinks: links,
		calendarOffered: Array.isArray(saved.calendarOffered) ? saved.calendarOffered.filter(provider) : [],
		calendarUploaded: saved.calendarUploaded === true,
		calendarSkipped: skipped,
		calendarLastOk: typeof saved.calendarLastOk === "string" ? saved.calendarLastOk : "",
		calendarLastError: typeof saved.calendarLastError === "string" ? saved.calendarLastError : "",
	};
}
