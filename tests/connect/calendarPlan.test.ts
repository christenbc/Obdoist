import { describe, expect, it } from "vitest";
import {
	CAL_MAX_ITEMS,
	buildItems,
	calendarHash,
	calendarRef,
	coveredIdentities,
	effectiveDuration,
	incomingPatch,
	mergeReminders,
	minutesToOffset,
	needsId,
	reminderMinutes,
	selectForCalendar,
	type CalTask,
	type CalendarChange,
	type CalendarOptions,
} from "../../src/connect/calendarPlan";
import { taskReminderIdentity } from "../../src/reminders";

const TODAY = "2026-04-01";
const opts: CalendarOptions = { titleMode: "task", genericTitle: "Obdoist task", defaultDuration: 30, reminderMode: "both" };

const task = (over: Partial<CalTask> = {}): CalTask => ({
	done: false,
	cancelled: false,
	scheduled: "2026-04-02",
	time: "10:00",
	reminders: [],
	id: "abc12345",
	path: "Obdoist/inbox.md",
	titleRaw: "Dentist",
	title: "Dentist",
	...over,
});

const change = (t: CalTask, over: Partial<CalendarChange> = {}): CalendarChange => ({
	id: "c1",
	ref: calendarRef("salt", t),
	provider: "google",
	kind: "move",
	start: "2026-04-02T10:00",
	durationMin: 30,
	reminders: null,
	baseHash: calendarHash(t, opts),
	...over,
});

describe("what belongs on the calendar", () => {
	it("takes open tasks with a date and a time, inside the window, soonest first", () => {
		const list = [
			task({ id: "late0001", scheduled: "2026-05-01", time: "09:00" }),
			task({ id: "soon0001", scheduled: "2026-04-02", time: "08:00" }),
			task({ id: "done0001", done: true }),
			task({ id: "gone0001", cancelled: true }),
			task({ id: "notm0001", time: undefined }),
			task({ id: "nodt0001", scheduled: undefined, due: undefined }),
			task({ id: "old00001", scheduled: "2026-03-20" }),
			task({ id: "week0001", scheduled: "2026-03-25" }),
			task({ id: "far00001", scheduled: "2026-07-05" }),
			task({ id: "end00001", scheduled: "2026-06-30", time: "23:30" }),
			task({ id: "due00001", scheduled: undefined, due: "2026-04-03" }),
		];
		expect(selectForCalendar(list, TODAY).map((x) => x.id)).toEqual(["week0001", "soon0001", "due00001", "late0001", "end00001"]);
	});

	it("applies the saved filter and stops at 300", () => {
		const list = Array.from({ length: 320 }, (_, i) => task({ id: `t${String(i).padStart(7, "0")}`, time: `${String(8 + (i % 10)).padStart(2, "0")}:00`, titleRaw: i % 2 ? "odd" : "even" }));
		expect(selectForCalendar(list, TODAY, (x) => x.titleRaw === "even")).toHaveLength(160);
		expect(selectForCalendar(list, TODAY)).toHaveLength(CAL_MAX_ITEMS);
	});

	it("knows which tasks still need an id: a habit has its own", () => {
		expect(needsId(task({ id: undefined }))).toBe(true);
		expect(needsId(task({ id: undefined, habitId: "hb-abc123" }))).toBe(false);
		expect(needsId(task())).toBe(false);
	});

	it("reports the identities a calendar covers", () => {
		const a = task({ id: "aaaa0001" });
		const b = task({ id: "bbbb0001", time: undefined });
		expect([...coveredIdentities([a, b], TODAY, () => true)]).toEqual([taskReminderIdentity(a)]);
	});
});

describe("items", () => {
	it("builds start, length, reminders in minutes and a ref of at least six characters", () => {
		const t = task({ duration: 90, reminders: [{ n: 1, unit: "d" }, { n: 30, unit: "m" }, { n: 1, unit: "h" }] });
		const [item] = buildItems([t], "salt", opts);
		expect(item).toMatchObject({ title: "Dentist", start: "2026-04-02T10:00", durationMin: 90, reminders: [1440, 60, 30] });
		expect(item.ref).toMatch(/^[a-z0-9]{6,24}$/);
		expect(item.ref).toBe(calendarRef("salt", t));
		expect(item.hash).toBeTruthy();
	});

	it("uses the default length, a generic title on request, and no reminders in Obdoist-only mode", () => {
		const t = task({ title: "Call [[Ana|her]]", titleRaw: "Call [[Ana|her]]", reminders: [{ n: 5, unit: "m" }] });
		expect(buildItems([t], "salt", opts)[0]).toMatchObject({ title: "Call her", durationMin: 30, reminders: [5] });
		expect(buildItems([t], "salt", { ...opts, titleMode: "generic" })[0].title).toBe("Obdoist task");
		expect(buildItems([t], "salt", { ...opts, reminderMode: "obdoist" })[0].reminders).toEqual([]);
		expect(effectiveDuration(task({ duration: 0 }), opts)).toBe(30);
		expect(effectiveDuration(task({ duration: 5000 }), opts)).toBe(30);
	});

	it("keeps the same ref when the task is renamed or moves to another note, as long as it has an id", () => {
		const a = task({ path: "A.md", titleRaw: "One" });
		const b = task({ path: "B.md", titleRaw: "Two" });
		expect(calendarRef("salt", a)).toBe(calendarRef("salt", b));
		expect(calendarRef("salt", a)).not.toBe(calendarRef("other", a));
	});

	it("hashes the start, length and reminders, not the title", () => {
		const base = calendarHash(task(), opts);
		expect(calendarHash(task({ title: "Other", titleRaw: "Other" }), opts)).toBe(base);
		expect(calendarHash(task({ time: "10:05" }), opts)).not.toBe(base);
		expect(calendarHash(task({ scheduled: "2026-04-03" }), opts)).not.toBe(base);
		expect(calendarHash(task({ duration: 45 }), opts)).not.toBe(base);
		expect(calendarHash(task({ reminders: [{ n: 5, unit: "m" }] }), opts)).not.toBe(base);
		expect(calendarHash(task({ time: "9:00" }), opts)).toBe(calendarHash(task({ time: "09:00" }), opts));
		expect(calendarHash(task({ done: true }), opts)).toBe("");
	});
});

describe("reminders", () => {
	it("converts to minutes and back in the shortest form", () => {
		expect(reminderMinutes([{ n: 1, unit: "w" }, { n: 1, unit: "d" }, { n: 2, unit: "h" }, { n: 0, unit: "m" }, { n: 120, unit: "m" }])).toEqual([10080, 1440, 120, 0]);
		expect(reminderMinutes([{ n: 9, unit: "w" }])).toEqual([]);
		expect([0, 5, 60, 90, 120, 1440, 2880, 10080, 20160, 1500].map(minutesToOffset)).toEqual([
			{ n: 0, unit: "m" },
			{ n: 5, unit: "m" },
			{ n: 1, unit: "h" },
			{ n: 90, unit: "m" },
			{ n: 2, unit: "h" },
			{ n: 1, unit: "d" },
			{ n: 2, unit: "d" },
			{ n: 1, unit: "w" },
			{ n: 2, unit: "w" },
			{ n: 25, unit: "h" },
		]);
	});

	it("keeps the offsets the calendar could not hold", () => {
		const six = [1, 5, 10, 30, 60, 120].map(minutesToOffset);
		// Google holds the five nearest; the calendar now says 10 and 15 instead of all five
		expect(mergeReminders(six, [10, 15], "google")).toEqual([{ n: 2, unit: "h" }, { n: 15, unit: "m" }, { n: 10, unit: "m" }]);
		// Outlook holds only the nearest; the rest stay
		expect(mergeReminders(six, [20], "microsoft")).toEqual([{ n: 2, unit: "h" }, { n: 1, unit: "h" }, { n: 30, unit: "m" }, { n: 20, unit: "m" }, { n: 10, unit: "m" }, { n: 5, unit: "m" }]);
		expect(mergeReminders([{ n: 1, unit: "h" }], [], "google")).toEqual([]);
	});
});

describe("a change coming back", () => {
	it("moves date, time and length, writing the date where the task keeps it", () => {
		const t = task();
		const r = incomingPatch(t, change(t, { start: "2026-04-03T11:15", durationMin: 45 }), opts);
		expect(r).toEqual({ patch: { scheduled: "2026-04-03", time: "11:15", duration: 45 } });
		const due = task({ scheduled: undefined, due: "2026-04-02" });
		expect(incomingPatch(due, change(due, { start: "2026-04-04T10:00" }), opts)).toEqual({ patch: { due: "2026-04-04" } });
	});

	it("does not write what did not change", () => {
		const t = task();
		expect(incomingPatch(t, change(t), opts)).toEqual({ skip: "noop" });
		// a task with no ⏱️ that comes back with the default length stays without one
		expect(incomingPatch(t, change(t, { start: "2026-04-02T10:30", durationMin: 30 }), opts)).toEqual({ patch: { time: "10:30" } });
	});

	it("lets the vault win when the task changed since the server last saw it", () => {
		const t = task();
		const c = change(t, { start: "2026-04-05T10:00" });
		const edited = task({ time: "12:00" });
		expect(incomingPatch(edited, c, opts)).toEqual({ skip: "conflict" });
		expect(incomingPatch(task({ done: true }), c, opts)).toEqual({ skip: "conflict" });
	});

	it("takes the calendar's reminders and keeps the ones it could not hold", () => {
		const t = task({ reminders: [1, 5, 10, 30, 60, 120].map(minutesToOffset) });
		const r = incomingPatch(t, change(t, { reminders: [15, 10, 5, 1] }), opts);
		// the 30 and the 60 were among the five the event held and are gone from it: they go. The 2h never fit: it stays.
		expect(r).toEqual({ patch: { reminders: [{ n: 2, unit: "h" }, { n: 15, unit: "m" }, { n: 10, unit: "m" }, { n: 5, unit: "m" }, { n: 1, unit: "m" }] } });
	});

	it("ignores the calendar's reminders when Obdoist keeps them alone", () => {
		const o = { ...opts, reminderMode: "obdoist" as const };
		const t = task();
		expect(incomingPatch(t, { ...change(t, { reminders: [15] }), baseHash: calendarHash(t, o) }, o)).toEqual({ skip: "noop" });
	});

	it("a delete keeps the date and the bell and drops the time and the length", () => {
		const t = task({ duration: 60, reminders: [{ n: 10, unit: "m" }] });
		expect(incomingPatch(t, change(t, { kind: "delete", start: null, durationMin: null }), opts)).toEqual({ patch: { time: null, duration: null } });
		const plain = task();
		expect(incomingPatch(plain, change(plain, { kind: "delete" }), opts)).toEqual({ patch: { time: null } });
	});

	it("refuses a start it cannot read", () => {
		const t = task();
		expect(incomingPatch(t, change(t, { start: "tomorrow" }), opts)).toEqual({ skip: "noop" });
		expect(incomingPatch(t, change(t, { start: null }), opts)).toEqual({ skip: "noop" });
	});
});

describe("the edit on a real line", () => {
	it("moves a task line and keeps its other tokens", async () => {
		const { patchLine, parseLine } = await import("../../src/codec");
		const line = "- [ ] Dentist #health ⏰ 10:00 ⏱️ 30m 🔔 1h,10m 🆔 abc12345 ⏳ 2026-04-02";
		const p = parseLine(line);
		expect(p).not.toBeNull();
		const t = task({ time: p?.time, duration: p?.duration, reminders: p?.reminders ?? [], scheduled: p?.scheduled });
		const r = incomingPatch(t, change(t, { start: "2026-04-03T11:15", durationMin: 45, reminders: [15] }), opts);
		if (!("patch" in r)) throw new Error("expected a patch");
		const out = patchLine(line, r.patch);
		expect(out).toContain("⏰ 11:15");
		expect(out).toContain("⏱️ 45m");
		expect(out).toContain("⏳ 2026-04-03");
		expect(out).toContain("🆔 abc12345");
		expect(out).toContain("#health");
		// the 1h reminder was held by the event; the calendar now has only 15m
		expect(out).toContain("🔔 15m");
	});

	it("a delete takes the time and length off and leaves the date and the bell", async () => {
		const { patchLine } = await import("../../src/codec");
		const line = "- [ ] Dentist ⏰ 10:00 ⏱️ 30m 🔔 10m 🆔 abc12345 ⏳ 2026-04-02";
		const out = patchLine(line, { time: null, duration: null });
		expect(out).not.toContain("⏰");
		expect(out).not.toContain("⏱️");
		expect(out).toContain("🔔 10m");
		expect(out).toContain("⏳ 2026-04-02");
	});
});
