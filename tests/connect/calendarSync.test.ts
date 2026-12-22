import { describe, expect, it } from "vitest";
import type { LinePatch } from "../../src/codec";
import { CalendarSync, type CalendarHost, type CalendarLink, type CalendarState, type HttpResult } from "../../src/connect/calendarSync";
import { calendarHash, calendarRef, seriesRef, type CalendarChange, type CalendarOptions } from "../../src/connect/calendarPlan";
import { cleanCalendarSync } from "../../src/connect/calendarState";
import type { Task } from "../../src/model";
import { taskReminderIdentity } from "../../src/reminders";

const SALT = "salt";
const VAULT = "11111111-1111-4111-8111-111111111111";
const GOOGLE: CalendarLink = { provider: "google", status: "ok", calendarName: "Obdoist", email: "ada@example.com", lastSyncAt: null };

const task = (over: Partial<Task> = {}): Task =>
	({
		key: "k",
		path: "Obdoist/inbox.md",
		line: 0,
		done: false,
		cancelled: false,
		scheduled: "2026-04-02",
		time: "10:00",
		reminders: [],
		id: "abc12345",
		titleRaw: "Dentist",
		title: "Dentist",
		...over,
	}) as Task;

interface Call {
	method: string;
	path: string;
	body?: unknown;
}

function setup(over: { state?: Partial<CalendarState>; tasks?: Task[]; responses?: Record<string, (call: Call) => HttpResult> } = {}) {
	const state: CalendarState = { ...cleanCalendarSync({}), calendarSync: true, calendarLinks: [GOOGLE], ...over.state };
	const calls: Call[] = [];
	const applied: Array<Array<{ task: Task; patch: LinePatch }>> = [];
	const assigned: Task[][] = [];
	const reindexed: string[][] = [];
	const notices: string[] = [];
	const clock = { t: Date.parse("2026-04-01T08:00:00Z") };
	const world = { tasks: over.tasks ?? [task()], token: "tok", failApply: false, saves: 0 };
	const host: CalendarHost = {
		state,
		accountToken: () => world.token,
		vaultKey: () => VAULT,
		refSalt: () => SALT,
		genericTitle: () => "Obdoist task",
		timezone: () => "Europe/Madrid",
		todayS: () => "2026-04-01",
		now: () => clock.t,
		ready: () => true,
		tasks: () => world.tasks,
		matcher: () => () => true,
		assignIds: async (list) => {
			assigned.push(list);
			world.tasks = world.tasks.map((x) => (list.includes(x) ? ({ ...x, id: `new${String(assigned.length).padStart(5, "0")}` } as Task) : x));
		},
		applyPatches: async (list) => {
			if (world.failApply) throw new Error("stale");
			applied.push(list);
		},
		reindex: async (paths) => void reindexed.push(paths),
		http: async (method, path, body) => {
			const call: Call = { method, path, body };
			calls.push(call);
			const key = `${method} ${path.split("?")[0]}`;
			const reply = over.responses?.[key];
			if (reply) return reply(call);
			if (key === "PUT /v1/calendar/tasks") return { status: 200, json: { links: state.calendarLinks } };
			if (key === "GET /v1/calendar/changes") return { status: 200, json: { changes: [], links: state.calendarLinks } };
			if (key === "GET /v1/account") return { status: 200, json: { calendars: [GOOGLE], offered: ["google", "microsoft"] } };
			if (key === "POST /v1/calendar/ack") return { status: 204, json: null };
			return { status: 404, json: null };
		},
		save: async () => void world.saves++,
		notify: (m) => void notices.push(m),
	};
	const sync = new CalendarSync(host);
	return { sync, state, calls, applied, assigned, reindexed, notices, clock, world, host };
}

const opts = (s: CalendarState): CalendarOptions => ({ titleMode: s.calendarTitle, genericTitle: "Obdoist task", defaultDuration: s.calendarDuration, reminderMode: s.calendarReminders });
const puts = (calls: Call[]) => calls.filter((c) => c.method === "PUT");

describe("quiet when there is nothing to do", () => {
	it("asks for nothing without an account or with the switch off and nothing uploaded", async () => {
		const noAccount = setup();
		noAccount.world.token = "";
		await noAccount.sync.run();
		expect(noAccount.calls).toEqual([]);
		const off = setup({ state: { calendarSync: false } });
		await off.sync.run();
		expect(off.calls).toEqual([]);
	});

	it("only looks for connections when none are known, and sends no tasks until there is one", async () => {
		const h = setup({ state: { calendarLinks: [] }, responses: { "GET /v1/account": () => ({ status: 200, json: { calendars: [], offered: ["google"] } }) } });
		await h.sync.run();
		expect(h.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /v1/account"]);
		expect(h.state.calendarOffered).toEqual(["google"]);
		await h.sync.run();
		expect(h.calls).toHaveLength(1);
	});

	it("learns of a connection made in the browser and starts sending", async () => {
		const h = setup({ state: { calendarLinks: [] } });
		await h.sync.run();
		expect(h.state.calendarLinks).toEqual([GOOGLE]);
		expect(puts(h.calls)).toHaveLength(1);
	});
});

describe("tasks going out", () => {
	it("sends the tasks that belong, with their start, length and reminders", async () => {
		const t = task({ reminders: [{ n: 30, unit: "m" }] });
		const h = setup({ tasks: [t, task({ id: "done0001", done: true }), task({ id: "notm0001", time: undefined })] });
		await h.sync.run();
		const [put] = puts(h.calls);
		expect(put.path).toBe("/v1/calendar/tasks");
		expect(put.body).toMatchObject({
			v: 2,
			vaultKey: VAULT,
			timezone: "Europe/Madrid",
			items: [
				{ start: "2026-04-02T00:00", allDay: true },
				{ ref: calendarRef(SALT, t), title: "Dentist", start: "2026-04-02T10:00", durationMin: 30, reminders: [30] },
				{ done: true },
			],
		});
		expect(h.state.calendarUploaded).toBe(true);
		expect(h.state.calendarLastOk).not.toBe("");
	});

	it("gives an id to a task that has none, reads the note again, and sends it under the new id", async () => {
		const noId = task({ id: undefined, path: "Obdoist/p.md" });
		const h = setup({ tasks: [noId] });
		await h.sync.run();
		expect(h.assigned).toEqual([[noId]]);
		expect(h.reindexed).toEqual([["Obdoist/p.md"]]);
		const items = (puts(h.calls)[0].body as { items: Array<{ ref: string }> }).items;
		expect(items).toHaveLength(1);
		expect(items[0].ref).toBe(calendarRef(SALT, { ...noId, id: "new00001" } as Task));
	});

	it("does not send again until something changes, links change, or ten minutes pass", async () => {
		const h = setup();
		await h.sync.run();
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(1);
		h.world.tasks = [task({ time: "11:00" })];
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(2);
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(2);
		h.clock.t += 11 * 60_000;
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(3);
	});

	it("sends again when a connection appears or needs reconnecting", async () => {
		const h = setup();
		await h.sync.run();
		const outlook: CalendarLink = { ...GOOGLE, provider: "microsoft" };
		h.state.calendarLinks = [];
		h.host.state.calendarLinks = [GOOGLE];
		const second = setup({
			responses: { "GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [], links: [GOOGLE, outlook] } }) },
		});
		await second.sync.run();
		expect(puts(second.calls)).toHaveLength(1);
		second.clock.t += 61_000;
		await second.sync.run();
		// the links did not change between these two passes: no second upload
		expect(puts(second.calls)).toHaveLength(1);
		second.state.calendarLinks = [GOOGLE];
		second.clock.t += 61_000;
		await second.sync.run();
		expect(puts(second.calls)).toHaveLength(2);
	});

	it("records a failure, waits out the backoff, then tries again", async () => {
		let status = 500;
		const h = setup({ responses: { "PUT /v1/calendar/tasks": () => ({ status, json: null }) } });
		await h.sync.run();
		expect(h.state.calendarLastError).toBe("500");
		status = 200;
		// still inside the 30 seconds: nothing goes out
		h.clock.t += 20_000;
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(1);
		h.clock.t += 11_000;
		await h.sync.run();
		expect(h.state.calendarLastError).toBe("");
		expect(puts(h.calls)).toHaveLength(2);
	});

	it("a 429 waits as long as the server says, and Sync now does not have to wait", async () => {
		let reply: { status: number; json: unknown; retryAfter?: number } = { status: 429, json: null, retryAfter: 300 };
		const h = setup({ responses: { "PUT /v1/calendar/tasks": () => reply } });
		await h.sync.run();
		expect(h.state.calendarLastError).toBe("429");
		reply = { status: 200, json: null };
		h.clock.t += 120_000;
		await h.sync.run();
		expect(puts(h.calls), "two minutes is less than the 300 seconds asked").toHaveLength(1);
		h.clock.t += 181_000;
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(2);
		expect(h.state.calendarLastError).toBe("");

		const forced = setup({ responses: { "PUT /v1/calendar/tasks": () => ({ status: 429, json: null, retryAfter: 3600 }) } });
		await forced.sync.run();
		reply = { status: 200, json: null };
		await forced.sync.run(true);
		expect(puts(forced.calls)).toHaveLength(2);
	});

	it("a full vault limit stops the uploads until the person signs in again", async () => {
		const h = setup({ responses: { "PUT /v1/calendar/tasks": () => ({ status: 422, json: { error: "vaultLimit", limit: 10 } }) } });
		await h.sync.run();
		expect(h.state.calendarLastError).toBe("vaultLimit");
		for (let i = 0; i < 5; i++) {
			h.clock.t += 3_600_000;
			await h.sync.run();
		}
		expect(puts(h.calls), "no request after the block, however long it waits").toHaveLength(1);
		// a new sign-in is a new token
		h.world.token = "tok2";
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(2);
	});

	it("an unpaid or signed-out account is not asked again on every pass", async () => {
		for (const status of [401, 402]) {
			const h = setup({ responses: { "PUT /v1/calendar/tasks": () => ({ status, json: null }) } });
			await h.sync.run();
			h.clock.t += 3_600_000;
			await h.sync.run();
			expect(h.state.calendarLastError).toBe(String(status));
			expect(puts(h.calls)).toHaveLength(1);
		}
	});

	it("a guest leaves the calendar state of a shared vault as it was, and is not asked again", async () => {
		const guest = { status: 200, json: { status: "inactive", guest: true, calendars: [], offered: [] } };
		const refused = () => ({ status: 402, json: null });
		const h = setup({ responses: { "GET /v1/calendar/changes": refused, "GET /v1/account": () => guest }, state: { calendarUploaded: true } });
		const before = JSON.stringify(h.state);
		await h.sync.run();
		expect(h.sync.guest).toBe(true);
		expect(h.sync.active).toBe(false);
		await h.sync.run();
		h.clock.t += 31_000;
		await h.sync.loadLinks();
		expect(JSON.stringify(h.state)).toBe(before);
		expect(h.world.saves).toBe(0);
		expect(h.calls.filter((c) => c.path.startsWith("/v1/calendar"))).toHaveLength(1);
		// another account signing in on this device is judged on its own
		h.world.token = "tok2";
		expect(h.sync.guest).toBe(false);
	});

	it("a guest with the shared switch off does not mark the owner's events as removed", async () => {
		const h = setup({
			state: { calendarSync: false, calendarUploaded: true },
			responses: { "PUT /v1/calendar/tasks": () => ({ status: 402, json: null }), "GET /v1/account": () => ({ status: 200, json: { guest: true } }) },
		});
		await h.sync.run();
		expect(h.state.calendarUploaded).toBe(true);
		expect(h.world.saves).toBe(0);
	});

	it("looking at the connections again within half a minute reuses the last answer", async () => {
		const h = setup();
		await h.sync.loadLinks();
		await h.sync.loadLinks();
		expect(h.calls.filter((c) => c.path === "/v1/account")).toHaveLength(1);
		h.clock.t += 31_000;
		await h.sync.loadLinks();
		expect(h.calls.filter((c) => c.path === "/v1/account")).toHaveLength(2);
	});

	it("turning the sync off sends an empty list once", async () => {
		const h = setup();
		await h.sync.run();
		h.state.calendarSync = false;
		await h.sync.run();
		const last = puts(h.calls).at(-1)?.body as { items: unknown[] };
		expect(last.items).toEqual([]);
		expect(h.state.calendarUploaded).toBe(false);
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(2);
	});

	it("a finished task stays, marked", async () => {
		const h = setup();
		await h.sync.run();
		h.world.tasks = [task({ done: true })];
		await h.sync.run();
		expect((puts(h.calls).at(-1)?.body as { items: unknown[] }).items).toMatchObject([{ ref: calendarRef(SALT, task()), done: true }]);
	});
});

describe("changes coming in", () => {
	const moved = (t: Task, s: CalendarState, over: Partial<CalendarChange> = {}): CalendarChange => ({
		id: "22222222-2222-4222-8222-222222222222",
		ref: calendarRef(SALT, t),
		provider: "google",
		kind: "move",
		start: "2026-04-03T11:15",
		durationMin: 45,
		reminders: null,
		allDay: null,
		title: null,
		done: null,
		baseHash: calendarHash(t, opts(s)),
		...over,
	});

	it("applies a move as one edit, tells the user, reads the note again, and confirms", async () => {
		const t = task();
		const probe = setup();
		const change = moved(t, probe.state);
		const h = setup({ tasks: [t], responses: { "GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [change], links: [GOOGLE] } }) } });
		await h.sync.run();
		expect(h.applied).toEqual([[{ task: t, patch: { scheduled: "2026-04-03", time: "11:15", duration: 45 } }]]);
		expect(h.reindexed[0]).toEqual(["Obdoist/inbox.md"]);
		expect(h.notices).toHaveLength(1);
		expect(h.notices[0]).toContain("1");
		const order = h.calls.map((c) => `${c.method} ${c.path.split("?")[0]}`);
		expect(order).toEqual(["GET /v1/calendar/changes", "POST /v1/calendar/ack", "PUT /v1/calendar/tasks"]);
		expect(h.calls[1].body).toEqual({ vaultKey: VAULT, ids: [change.id] });
	});

	it("leaves a task that changed here alone, and still confirms the change", async () => {
		const t = task();
		const probe = setup();
		const stale = moved(task({ time: "09:00" }), probe.state, { ref: calendarRef(SALT, t) });
		const h = setup({ tasks: [t], responses: { "GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [stale], links: [GOOGLE] } }) } });
		await h.sync.run();
		expect(h.applied).toEqual([]);
		expect(h.notices).toEqual([]);
		expect(h.calls.some((c) => c.path === "/v1/calendar/ack")).toBe(true);
		// the upload goes out with this task's own time, which overwrites the event
		expect((puts(h.calls)[0].body as { items: Array<{ start: string }> }).items[0].start).toBe("2026-04-02T10:00");
	});

	it("confirms a change for a task that is gone", async () => {
		const probe = setup();
		const ghost = moved(task({ id: "gone9999" }), probe.state);
		const h = setup({ responses: { "GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [ghost], links: [GOOGLE] } }) } });
		await h.sync.run();
		expect(h.applied).toEqual([]);
		expect(h.calls.find((c) => c.path === "/v1/calendar/ack")?.body).toEqual({ vaultKey: VAULT, ids: [ghost.id] });
	});

	it("a deleted event leaves the task as it is, and Obdoist rings it again in calendar-only mode", async () => {
		const t = task({ duration: 20, reminders: [{ n: 10, unit: "m" }] });
		const probe = setup();
		const gone = moved(t, probe.state, { kind: "delete", start: null, durationMin: null });
		const reply = { deleted: [calendarRef(SALT, t)] };
		const h = setup({
			tasks: [t],
			state: { calendarReminders: "calendar" },
			responses: {
				"GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [gone], links: [GOOGLE], ...reply } }),
				"PUT /v1/calendar/tasks": () => ({ status: 200, json: { links: [GOOGLE], behind: false, ...reply } }),
			},
		});
		expect(h.sync.covered().size).toBe(1);
		await h.sync.run();
		expect(h.applied).toEqual([]);
		expect(h.state.calendarDeleted).toEqual(reply.deleted);
		expect(h.sync.covered().size).toBe(0);
		// it still goes up: the server is the one that remembers, for every device
		expect((puts(h.calls)[0].body as { items: unknown[] }).items).toHaveLength(1);
		reply.deleted = [];
		h.world.tasks = [{ ...t, time: "11:00" }];
		await h.sync.run();
		expect(h.state.calendarDeleted).toEqual([]);
	});

	it("a list the server left out for being behind another device goes up again", async () => {
		let behind = true;
		const h = setup({ responses: { "PUT /v1/calendar/tasks": () => ({ status: 200, json: { links: [GOOGLE], behind } }) } });
		await h.sync.run();
		behind = false;
		await h.sync.run();
		await h.sync.run();
		expect(puts(h.calls)).toHaveLength(2);
	});

	it("finishing an occurrence of the series finishes the task", async () => {
		const t = task({ recurrence: "every day" });
		const probe = setup();
		const change = moved(t, probe.state, { ref: seriesRef(SALT, t), start: null, durationMin: null, done: true });
		const h = setup({ tasks: [t], responses: { "GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [change], links: [GOOGLE] } }) } });
		await h.sync.run();
		expect(h.applied).toEqual([[{ task: t, patch: {}, done: true }]]);
		expect(h.calls[0].path).toContain("v=2");
	});

	it("applies one change per task even when two calendars both moved it", async () => {
		const t = task();
		const probe = setup();
		const a = moved(t, probe.state, { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", start: "2026-04-03T09:00" });
		const b = moved(t, probe.state, { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", provider: "microsoft", start: "2026-04-04T09:00" });
		const h = setup({ tasks: [t], responses: { "GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [a, b], links: [GOOGLE] } }) } });
		await h.sync.run();
		expect(h.applied).toHaveLength(1);
		expect(h.applied[0]).toHaveLength(1);
		expect(h.applied[0][0].patch).toMatchObject({ scheduled: "2026-04-03" });
		expect((h.calls.find((c) => c.path === "/v1/calendar/ack")?.body as { ids: string[] }).ids).toEqual([a.id, b.id]);
	});

	it("does not confirm when the edit could not be written, so the change comes again", async () => {
		const t = task();
		const probe = setup();
		const change = moved(t, probe.state);
		const h = setup({ tasks: [t], responses: { "GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [change], links: [GOOGLE] } }) } });
		h.world.failApply = true;
		await h.sync.run();
		expect(h.calls.some((c) => c.path === "/v1/calendar/ack")).toBe(false);
		expect(h.state.calendarLastError).toBe("apply");
		// and nothing goes up that would put the old time back on the calendar
		expect(puts(h.calls)).toEqual([]);
	});

	it("ignores rows that are not well formed", async () => {
		const h = setup({ responses: { "GET /v1/calendar/changes": () => ({ status: 200, json: { changes: [null, { id: 1 }, { id: "x", ref: "y", baseHash: "z", provider: "icloud", kind: "move" }], links: [GOOGLE] } }) } });
		await h.sync.run();
		expect(h.applied).toEqual([]);
		expect(h.calls.some((c) => c.path === "/v1/calendar/ack")).toBe(false);
	});

	it("looks at the calendars at most once a minute", async () => {
		const h = setup();
		await h.sync.run();
		await h.sync.run();
		expect(h.calls.filter((c) => c.path.startsWith("/v1/calendar/changes"))).toHaveLength(1);
		h.clock.t += 61_000;
		await h.sync.run();
		expect(h.calls.filter((c) => c.path.startsWith("/v1/calendar/changes"))).toHaveLength(2);
		await h.sync.run(true);
		expect(h.calls.filter((c) => c.path.startsWith("/v1/calendar/changes"))).toHaveLength(3);
	});
});

describe("who reminds", () => {
	it("covers a task only in calendar-only mode, with a working connection", () => {
		const t = task({ reminders: [{ n: 10, unit: "m" }] });
		const other = task({ id: "other001", time: undefined });
		const on = setup({ tasks: [t, other], state: { calendarReminders: "calendar" } });
		expect([...on.sync.covered()]).toEqual([taskReminderIdentity(t)]);
		expect(setup({ tasks: [t], state: { calendarReminders: "both" } }).sync.covered().size).toBe(0);
		expect(setup({ tasks: [t], state: { calendarReminders: "obdoist" } }).sync.covered().size).toBe(0);
		expect(setup({ tasks: [t], state: { calendarReminders: "calendar", calendarSync: false } }).sync.covered().size).toBe(0);
		expect(setup({ tasks: [t], state: { calendarReminders: "calendar", calendarLinks: [{ ...GOOGLE, status: "reauth" }] } }).sync.covered().size).toBe(0);
	});
});

describe("saved settings", () => {
	it("fall back to the defaults when they are not usable", () => {
		expect(cleanCalendarSync({ calendarSync: "yes", calendarDuration: 3, calendarTitle: "x", calendarReminders: "all", calendarLinks: [{ provider: "icloud" }, { provider: "google", status: "ok" }] })).toEqual({
			calendarSync: false,
			calendarFilter: "",
			calendarTitle: "task",
			calendarDuration: 30,
			calendarReminders: "both",
			calendarLinks: [{ provider: "google", status: "ok", calendarName: "", email: "", lastSyncAt: null }],
			calendarOffered: [],
			calendarUploaded: false,
			calendarDeleted: [],
			calendarLastOk: "",
			calendarLastError: "",
		});
		expect(cleanCalendarSync({ calendarSync: true, calendarDuration: 45, calendarTitle: "generic", calendarReminders: "calendar" })).toMatchObject({ calendarSync: true, calendarDuration: 45, calendarTitle: "generic", calendarReminders: "calendar" });
	});
});
