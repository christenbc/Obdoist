import { describe, expect, it } from "vitest";
import { ymd } from "../src/dates";
import type { ReminderOffset } from "../src/model";
import {
	REMINDER_CATCHUP_MS,
	addReminder,
	dueReminders,
	fireAt,
	formatReminderList,
	normalizeReminders,
	pruneReminded,
	reminderKey,
	shouldNotify,
	taskReminderIdentity,
	toggleReminder,
} from "../src/reminders";

const at = (date: string, time: string, offset: ReminderOffset) => fireAt(date, time, offset)!;

describe("reminder instants", () => {
	it("subtracts minutes and keeps a calendar day for 1d", () => {
		const halfHour = at("2026-11-20", "18:30", { n: 30, unit: "m" });
		expect(halfHour.getHours()).toBe(18);
		expect(halfHour.getMinutes()).toBe(0);

		const midnight = at("2026-11-20", "00:10", { n: 30, unit: "m" });
		expect(ymd(midnight)).toBe("2026-11-19");
		expect(midnight.getHours()).toBe(23);
		expect(midnight.getMinutes()).toBe(40);

		const day = at("2026-03-29", "09:00", { n: 1, unit: "d" });
		expect(ymd(day)).toBe("2026-03-28");
		expect(day.getHours()).toBe(9);
		expect(day.getMinutes()).toBe(0);
	});

	it("sorts and dedupes, and 0 of any unit is 0m", () => {
		expect(formatReminderList([{ n: 30, unit: "m" }, { n: 1, unit: "d" }, { n: 30, unit: "m" }, { n: 0, unit: "h" }])).toBe("1d,30m,0m");
	});

	it("stops adding at eight", () => {
		const eight = normalizeReminders([
			{ n: 0, unit: "m" },
			{ n: 5, unit: "m" },
			{ n: 15, unit: "m" },
			{ n: 30, unit: "m" },
			{ n: 1, unit: "h" },
			{ n: 2, unit: "h" },
			{ n: 1, unit: "d" },
			{ n: 2, unit: "d" },
		]);
		expect(addReminder(eight, { n: 3, unit: "d" })).toEqual(eight);
		expect(toggleReminder([{ n: 30, unit: "m" }], { n: 30, unit: "m" })).toEqual([]);
	});
});

describe("when a reminder is due", () => {
	const task = {
		done: false,
		cancelled: false,
		reminders: [{ n: 30, unit: "m" as const }],
		time: "18:30",
		path: "a.md",
		titleRaw: "Call",
	};
	const fire = at("2026-11-20", "18:30", task.reminders[0]);

	it("fires at the instant, through the catch-up window, and not after", () => {
		expect(dueReminders(task, "2026-11-20", fire, "09:00", new Set())).toHaveLength(1);
		expect(dueReminders(task, "2026-11-20", new Date(fire.getTime() - 1), "09:00", new Set())).toHaveLength(0);
		expect(dueReminders(task, "2026-11-20", new Date(fire.getTime() + REMINDER_CATCHUP_MS), "09:00", new Set())).toHaveLength(1);
		expect(dueReminders(task, "2026-11-20", new Date(fire.getTime() + REMINDER_CATCHUP_MS + 1), "09:00", new Set())).toHaveLength(0);
	});

	it("skips a done task, a task with no date, and one already announced", () => {
		expect(dueReminders({ ...task, done: true }, "2026-11-20", fire, "09:00", new Set())).toEqual([]);
		expect(dueReminders(task, undefined, fire, "09:00", new Set())).toEqual([]);
		const key = reminderKey(taskReminderIdentity(task), fire);
		expect(dueReminders(task, "2026-11-20", fire, "09:00", new Set([key]))).toEqual([]);
	});

	it("uses the default clock when the task has no time", () => {
		const open = { ...task, time: undefined, reminders: [{ n: 0, unit: "m" as const }] };
		const nine = at("2026-11-20", "09:00", { n: 0, unit: "m" });
		expect(dueReminders(open, "2026-11-20", nine, "09:00", new Set())).toHaveLength(1);
		expect(dueReminders(open, "2026-11-20", new Date(nine.getTime() - 1), "09:00", new Set())).toHaveLength(0);
	});

	it("drops ledger entries older than two days", () => {
		const old = fire.getTime() - 3 * 24 * 60 * 60 * 1000;
		const fresh = fire.getTime();
		const keys = pruneReminded([`id:a|${old}`, `id:a|${fresh}`], new Date(fresh));
		expect(keys).toEqual([`id:a|${fresh}`]);
	});

	it("treats the catch-up window as closed once the instant is too old", () => {
		expect(shouldNotify(fire.getTime() + REMINDER_CATCHUP_MS, fire.getTime())).toBe(true);
		expect(shouldNotify(fire.getTime() + REMINDER_CATCHUP_MS + 1, fire.getTime())).toBe(false);
	});
});
