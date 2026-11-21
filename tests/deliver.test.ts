import { describe, expect, it } from "vitest";
import { bellsForSchedule, buildSchedule, type DeliverTask } from "../src/deliver";
import { deliverAccountUrl } from "../src/deliverSync";
import { reminderKey, taskReminderIdentity } from "../src/reminders";
import type { HabitLog } from "../src/habitlog";
import { fireAt } from "../src/reminders";

const task = (patch: Partial<DeliverTask> = {}): DeliverTask => ({
	done: false,
	cancelled: false,
	reminders: [],
	path: "Obdoist/inbox.md",
	titleRaw: "Call Ana",
	title: "Call Ana",
	...patch,
});

describe("buildSchedule", () => {
	it("splits overdue from today and leaves paths out", () => {
		const schedule = buildSchedule({
			tasks: [
				task({ title: "Old", due: "2026-11-20" }),
				task({ title: "Today", due: "2026-11-21", assignee: "Ana" }),
				task({ title: "Later", due: "2026-11-22" }),
				task({ title: "Done", due: "2026-11-20", done: true }),
			],
			habits: [],
			todayS: "2026-11-21",
			now: new Date("2026-11-21T08:00:00Z"),
			reminderTime: "09:00",
			digestHour: "09:00",
			weekStart: 1,
			me: "christen",
			seen: [],
			timezone: "UTC",
		});
		expect(schedule.digest.overdue.map((row) => row.title)).toEqual(["Old"]);
		expect(schedule.digest.today.map((row) => row.who)).toEqual(["Ana"]);
		expect(JSON.stringify(schedule)).not.toContain("inbox.md");
	});

	it("keeps a bell inside 48 hours and drops one that already rang here", () => {
		const sample = task({
			id: "t1",
			due: "2026-11-21",
			time: "10:00",
			reminders: [{ n: 0, unit: "m" }],
		});
		const fire = fireAt("2026-11-21", "10:00", { n: 0, unit: "m" })!;
		const key = reminderKey(taskReminderIdentity(sample), fire);
		const now = new Date(fire.getTime() - 60 * 60 * 1000);
		expect(bellsForSchedule([sample], now, "09:00", new Set()).map((bell) => bell.key)).toEqual([key]);
		expect(bellsForSchedule([sample], now, "09:00", new Set([key]))).toEqual([]);
		const far = task({ id: "t2", due: "2026-12-21", time: "10:00", reminders: [{ n: 0, unit: "m" }] });
		expect(bellsForSchedule([far], now, "09:00", new Set())).toEqual([]);
	});

	it("does not turn a member address into an assignment", () => {
		const schedule = buildSchedule({
			tasks: [
				task({ id: "a", title: "Mine", assignee: "Christen", due: "2026-11-21" }),
				task({ id: "b", title: "Mail", assignee: "ana@example.com", due: "2026-11-21" }),
				task({ id: "c", title: "Ana", assignee: "Ana López", due: "2026-11-22" }),
			],
			habits: [],
			todayS: "2026-11-21",
			now: new Date("2026-11-21T08:00:00Z"),
			reminderTime: "09:00",
			digestHour: "09:00",
			weekStart: 1,
			me: "christen",
			seen: [],
			timezone: "UTC",
			vaultId: "11111111-1111-4111-8111-111111111111",
		});
		expect(schedule.assignments.map((row) => row.memberKey)).toEqual(["ana lopez"]);
	});

	it("includes a habit still pending today", () => {
		const habit: HabitLog = {
			id: "hb-1",
			title: "Meditate",
			schedule: [{ from: "2026-11-01", rule: "every day" }],
			entries: new Map(),
		};
		const schedule = buildSchedule({
			tasks: [],
			habits: [habit],
			todayS: "2026-11-21",
			now: new Date("2026-11-21T08:00:00Z"),
			reminderTime: "09:00",
			digestHour: "09:00",
			weekStart: 1,
			me: "",
			seen: [],
			timezone: "UTC",
		});
		expect(schedule.digest.habits.map((row) => row.title)).toEqual(["Meditate"]);
		expect(schedule.assignments).toEqual([]);
	});
});

describe("one account, several vaults", () => {
	const input = {
		tasks: [task({ title: "Today", due: "2026-11-21" })],
		habits: [],
		todayS: "2026-11-21",
		now: new Date("2026-11-21T08:00:00Z"),
		reminderTime: "09:00",
		digestHour: "09:00",
		weekStart: 1,
		me: "christen",
		seen: [],
		timezone: "UTC",
	};

	it("tells the server which vault the upload is from", () => {
		const schedule = buildSchedule({ ...input, vaultKey: "3f9a2c10-5b7e-4d21-8a6c-0e1f2a3b4c5d", vaultName: "Work" });
		expect(schedule.vaultKey).toBe("3f9a2c10-5b7e-4d21-8a6c-0e1f2a3b4c5d");
		expect(schedule.vaultName).toBe("Work");
		expect(buildSchedule(input).vaultKey).toBeUndefined();
	});

	it("opens the account page for this vault so the sign-in link comes back to it", () => {
		expect(deliverAccountUrl("es", "Work & Home")).toBe("https://deliver.obdoist.com/es/account?vault=Work%20%26%20Home");
		expect(deliverAccountUrl("es")).toBe("https://deliver.obdoist.com/es/account");
	});
});
