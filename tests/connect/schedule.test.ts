import { describe, expect, it } from "vitest";
import { bellsForSchedule, buildSchedule, taskRef, wireIdentity, wireReminderKey, type ScheduleTask } from "../../src/connect/schedule";
import { findByRef, landing, parseOpenLink } from "../../src/connect/link";
import type { Task } from "../../src/model";
import { connectAccountUrl } from "../../src/connect/client";
import { reminderKey, taskReminderIdentity } from "../../src/reminders";
import type { HabitLog } from "../../src/habitlog";
import { fireAt } from "../../src/reminders";

const task = (patch: Partial<ScheduleTask> = {}): ScheduleTask => ({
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
			vaultKey: "11111111-1111-4111-8111-111111111111",
		});
		// "Me" goes last, not out: on a shared vault it may name the other person, and the server skips the sender
		expect(schedule.assignments.map((row) => row.memberKey)).toEqual(["ana lopez", "christen"]);
	});

	it("reports the member notes with their address, for a vault that has a key", () => {
		const base = {
			tasks: [],
			habits: [],
			todayS: "2026-11-21",
			now: new Date("2026-11-21T08:00:00Z"),
			reminderTime: "09:00",
			digestHour: "09:00",
			weekStart: 1,
			me: "",
			seen: [],
			timezone: "UTC",
			members: [{ key: "ana lopez", email: "ana@ejemplo.org" }, { key: "irene soler" }, { key: "bad@name", email: "x@y.org" }],
		};
		const vaultKey = "11111111-1111-4111-8111-111111111111";
		expect(buildSchedule({ ...base, vaultKey }).members).toEqual([{ memberKey: "ana lopez", email: "ana@ejemplo.org" }, { memberKey: "irene soler" }]);
		expect(buildSchedule(base).members, "no key, no member list").toBeUndefined();
		expect(buildSchedule({ ...base, vaultKey, members: [] }).members, "an empty list clears the server's").toEqual([]);
		expect(buildSchedule({ ...base, vaultKey }).assignments.every((row) => !("email" in row))).toBe(true);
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
		expect(connectAccountUrl("es", "Work & Home")).toBe("https://connect.obdoist.com/es/account?vault=Work%20%26%20Home");
		expect(connectAccountUrl("es")).toBe("https://connect.obdoist.com/es/account");
	});
});

describe("links back from an email", () => {
	const base = {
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

	it("gives a task a handle that is stable, salted, and short", () => {
		const a = task({ title: "Call Ana", titleRaw: "Call Ana", path: "Obdoist/projects/Home.md" });
		const ref = taskRef("salt-1", a);
		expect(ref).toBe(taskRef("salt-1", { ...a }));
		expect(ref).not.toBe(taskRef("salt-2", a));
		expect(ref).not.toBe(taskRef("salt-1", { ...a, titleRaw: "Call Bea" }));
		expect(ref).toMatch(/^[a-z0-9]{6,24}$/);
		expect(ref).not.toContain("Home");
	});

	it("uses the task id when there is one, so a moved line keeps its handle", () => {
		const a = task({ id: "abc123", path: "Obdoist/inbox.md" });
		expect(taskRef("s", a)).toBe(taskRef("s", { ...a, path: "Obdoist/projects/Home.md", titleRaw: "Renamed" }));
	});

	it("puts the handle on digest rows, bells and assignments only when there is a salt", () => {
		const dueToday = task({ id: "t1", title: "Today", due: "2026-11-21", time: "10:00", reminders: [{ n: 0, unit: "m" }], assignee: "Ana" });
		const vaultKey = "11111111-1111-4111-8111-111111111111";
		const withSalt = buildSchedule({ ...base, tasks: [dueToday], refSalt: "s", vaultKey });
		expect(withSalt.digest.today[0].ref).toBe(taskRef("s", dueToday));
		expect(withSalt.bells[0].ref).toBe(taskRef("s", dueToday));
		expect(withSalt.assignments[0].ref).toBe(taskRef("s", dueToday));
		const without = buildSchedule({ ...base, tasks: [dueToday], vaultKey });
		expect(without.digest.today[0].ref).toBeUndefined();
		expect(without.assignments[0].ref).toBeUndefined();
		expect(withSalt.links).toBe(true);
		expect(without.links).toBeUndefined();
		expect(JSON.stringify(withSalt)).not.toContain("inbox.md");
	});

	it("also gives a recurring task a handle, and finds it again", () => {
		const water = { ...task({ title: "Water the plants", titleRaw: "Water the plants #home", due: "2026-11-21", time: "22:04", reminders: [{ n: 0, unit: "m" }] }), habitId: "hb-plant1", key: "k", line: 12 } as unknown as Task & ScheduleTask;
		const schedule = buildSchedule({ ...base, tasks: [water], refSalt: "s", now: new Date("2026-11-21T21:00:00Z") });
		expect(schedule.digest.today[0].ref).toBe(taskRef("s", water));
		expect(schedule.bells[0].ref).toBe(taskRef("s", water));
		expect(findByRef([water], "s", schedule.bells[0].ref!)).toBe(water);
	});

	it("sends a priority above the default and leaves the grey one out", () => {
		const schedule = buildSchedule({
			...base,
			tasks: [
				task({ id: "a", title: "Urgent", due: "2026-11-20", priority: 1 }),
				task({ id: "b", title: "Soon", due: "2026-11-21", time: "10:00", reminders: [{ n: 0, unit: "m" }], priority: 2, assignee: "Ana López" }),
				task({ id: "c", title: "Normal", due: "2026-11-21", priority: 4 }),
			],
			vaultKey: "11111111-1111-4111-8111-111111111111",
			me: "christen",
		});
		expect(schedule.digest.overdue.map((row) => row.priority)).toEqual([1]);
		expect(schedule.digest.today.map((row) => row.priority)).toEqual([2, undefined]);
		expect(schedule.bells.map((row) => row.priority)).toEqual([2]);
		expect(schedule.assignments.map((row) => row.priority)).toEqual([2]);
	});

	it("shows a wikilink as its text", () => {
		const schedule = buildSchedule({
			...base,
			tasks: [task({ title: "[[Review the planters]]", due: "2026-11-20" }), task({ title: "See [[Plan|the plan]] now", due: "2026-11-20" })],
		});
		expect(schedule.digest.overdue.map((row) => row.title)).toEqual(["Review the planters", "See the plan now"]);
	});

	it("reads a link and lands on the task, then the project, then the inbox", () => {
		const open = { ...task({ id: "t1", title: "Call Ana" }), project: "Home", key: "k1", line: 0 } as unknown as Task;
		const done = { ...open, key: "k2", id: "t2", done: true } as unknown as Task;
		const ref = taskRef("s", open);
		expect(findByRef([done, open], "s", ref)).toBe(open);
		expect(findByRef([done], "s", taskRef("s", done)), "the calendar keeps an event of a finished task").toBe(done);
		expect(findByRef([open], "other", ref)).toBeNull();
		expect(landing(open, "Elsewhere")).toEqual({ nav: { type: "project", name: "Home" }, task: open });
		expect(landing(null, "Garden")).toEqual({ nav: { type: "project", name: "Garden" }, task: null });
		expect(landing(null)).toEqual({ nav: { type: "inbox" }, task: null });
		expect(parseOpenLink({ vault: " Tasks ", ref: "abc", project: "" })).toEqual({ vault: "Tasks", ref: "abc", project: undefined });
		expect(parseOpenLink({ ref: "x".repeat(40) }).ref).toBeUndefined();
	});
});

describe("keys that leave the vault", () => {
	const SALT = "salt-of-this-vault";
	const base = {
		habits: [],
		todayS: "2026-11-21",
		now: new Date("2026-11-21T08:00:00Z"),
		reminderTime: "09:00",
		digestHour: "09:00",
		weekStart: 1,
		me: "christen",
		timezone: "UTC",
		vaultKey: "11111111-1111-4111-8111-111111111111",
		refSalt: SALT,
	};
	const ring = { due: "2026-11-21", time: "10:00", reminders: [{ n: 0, unit: "m" as const }] };
	const fireKey = (t: ScheduleTask) => reminderKey(taskReminderIdentity(t), fireAt("2026-11-21", "10:00", { n: 0, unit: "m" })!);

	it("keeps an id and a habit id, and hashes a line key so no path or text goes up", () => {
		expect(wireIdentity(SALT, "id:abc123")).toBe("id:abc123");
		expect(wireIdentity(SALT, "habit:h1")).toBe("habit:h1");
		const line = `line:Obdoist/inbox.md\u0000- [ ] Call Ana ⏳ 2026-11-21`;
		const wire = wireIdentity(SALT, line);
		expect(wire).toMatch(/^line:[0-9a-z]{6,12}$/);
		expect(wire).not.toContain("inbox");
		expect(wire).toBe(wireIdentity(SALT, line));
		expect(wireIdentity("another salt", line)).not.toBe(wire);
		expect(wireIdentity(SALT, `${line} edited`)).not.toBe(wire);
	});

	it("a bell and an assignment of a task with no id carry the hash, and neither the path nor the line", () => {
		const plain = task({ title: "Call Ana", titleRaw: "- [ ] Call Ana 🔔 0m", assignee: "Ana", ...ring, path: "Private/diary.md" });
		const schedule = buildSchedule({ ...base, tasks: [plain], seen: [], now: new Date("2026-11-21T08:30:00Z") });
		const json = JSON.stringify(schedule);
		expect(json).not.toContain("diary");
		expect(json).not.toContain("Call Ana 🔔");
		expect(schedule.bells[0].key).toMatch(/^line:[0-9a-z]+\|\d+$/);
		expect(schedule.assignments[0].key).toMatch(/^line:[0-9a-z]+$/);
		expect(schedule.bells[0].key.length).toBeLessThan(200);
	});

	it("an id keeps its key as it was, so nothing already sent is sent again", () => {
		const withId = task({ id: "t1", title: "Call Ana", assignee: "Ana", ...ring });
		const schedule = buildSchedule({ ...base, tasks: [withId], seen: [], now: new Date("2026-11-21T08:30:00Z") });
		expect(schedule.bells[0].key).toBe(fireKey(withId));
		expect(schedule.assignments[0].key).toBe("id:t1");
	});

	it("what rang here is dropped by its local key and reported in the key the server knows", () => {
		const plain = task({ title: "Call Ana", titleRaw: "- [ ] Call Ana 🔔 0m", ...ring });
		const local = fireKey(plain);
		const now = new Date("2026-11-21T08:30:00Z");
		const first = buildSchedule({ ...base, tasks: [plain], seen: [], now });
		const again = buildSchedule({ ...base, tasks: [plain], seen: [local], now });
		expect(again.bells).toEqual([]);
		expect(again.seen).toEqual([first.bells[0].key]);
		expect(wireReminderKey(SALT, local)).toBe(first.bells[0].key);
		expect(wireReminderKey(SALT, "id:t1|1700000000000")).toBe("id:t1|1700000000000");
	});

	it("leaves out what the server would refuse the whole upload for", () => {
		const long = "x".repeat(130);
		const rows = [
			task({ id: "a", title: "  [[ ]]  ", project: "   ", assignee: "Ana", ...ring }),
			task({ id: "b", title: "Far", assignee: long, ...ring }),
		];
		const schedule = buildSchedule({ ...base, tasks: rows, seen: [], now: new Date("2026-11-21T08:30:00Z") });
		expect(schedule.bells.map((bell) => [bell.title, "project" in bell])).toContainEqual(["—", false]);
		expect(schedule.digest.today.every((row) => row.title.length > 0 && !("project" in row && !row.project))).toBe(true);
		expect(schedule.assignments.map((row) => row.memberKey)).toEqual(["ana"]);
		const members = buildSchedule({
			...base,
			tasks: [],
			seen: [],
			members: [{ key: "ana", email: "not an address" }, { key: "bea", email: `${"b".repeat(250)}@x.org` }, { key: "cy", email: " cy@x.org " }, { key: long }],
		}).members;
		expect(members).toEqual([{ memberKey: "ana" }, { memberKey: "bea" }, { memberKey: "cy", email: "cy@x.org" }]);
	});
});
