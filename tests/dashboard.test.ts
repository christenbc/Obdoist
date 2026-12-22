import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { buildDashboard, dayHoursSetting, hiddenBlocks, isSomeoneElses, STALE_DAYS } from "../src/dashboard";
import { addDays } from "../src/dates";
import { linkDependencies } from "../src/deps";
import type { Member } from "../src/members";
import type { Task } from "../src/model";

const TODAY = "2026-11-12";

const ana: Member = { key: "ana lopez", name: "Ana López", note: "Ana López", path: "Obdoist/members/Ana López.md" };
const carlos: Member = { key: "carlos ruiz", name: "Carlos Ruiz", note: "Carlos Ruiz", path: "Obdoist/members/Carlos Ruiz.md" };

const projectOf = (p: string) => /projects\/([^/]+)\.md$/.exec(p)?.[1];

function files(entries: [string, string][]): Task[] {
	const all: Task[] = [];
	for (const [path, md] of entries) all.push(...parseFileTasks(path, md, { projectOf }));
	linkDependencies(all);
	return all;
}

function dash(
	entries: [string, string][],
	extra: Partial<Parameters<typeof buildDashboard>[0]> = {},
) {
	const tasks = files(entries);
	const projects = [...new Set(tasks.map((t) => t.project).filter((n): n is string => !!n))];
	return buildDashboard({
		tasks,
		today: TODAY,
		weekStart: 1,
		me: "",
		members: [],
		projects,
		isInbox: (t) => !t.project && t.path === "Obdoist/inbox.md",
		...extra,
	});
}

describe("what to do now", () => {
	const d = dash([
		["Obdoist/inbox.md", ["- [ ] old inbox ➕ 2026-11-01", "- [ ] new inbox ➕ 2026-11-10", "\t- [ ] nested"].join("\n")],
		["notes/loose.md", "- [ ] loose"],
		[
			"Obdoist/projects/Web.md",
			[
				"- [ ] today timed ⏳ 2026-11-12 ⏰ 09:00",
				"- [ ] today plain ⏳ 2026-11-12",
				"- [ ] tomorrow ⏳ 2026-11-13",
				"- [ ] later ⏳ 2026-11-19",
				"- [ ] overdue ⏳ 2026-11-01",
				"- [ ] p1 🔺",
				"- [ ] started 🛫 2026-11-01 ⏳ 2026-11-20",
				"- [ ] starts today 🛫 2026-11-12",
				"- [ ] parent ⏱️ 4h ⏳ 2026-11-12",
				"\t- [ ] child ⏱️ 1h ⏳ 2026-11-12",
				"- [ ] a 🆔 a",
				"- [ ] b ⛔ a 🆔 b",
				"- [ ] c ⛔ b ⏳ 2026-11-12 📅 2026-11-18",
			].join("\n"),
		],
	]);

	it("splits today, the next 7 days and overdue", () => {
		expect(d.now.today).toBe(5); // two dated today, the parent, its child, and the blocked task
		expect(d.now.todayTimed).toBe(1);
		expect(d.now.overdue).toBe(1);
		expect(d.now.oldestOverdueDays).toBe(11);
		expect(d.now.next7).toBe(d.now.today + 1); // tomorrow is in, the 19th is not
		expect(d.now.p1).toBe(1);
		expect(d.now.noDate).toBeGreaterThan(0);
		expect(d.now.shouldHaveStarted).toBe(1);
	});

	it("does not double-count a parent duration when the child has its own", () => {
		expect(d.now.next7Minutes).toBe(60);
	});

	it("counts a blocker of a near deadline through the chain", () => {
		expect(d.now.blockingPath).toBe(2);
	});

	it("counts inbox the way the sidebar does, and tasks outside it", () => {
		expect(d.now.inbox).toBe(2);
		expect(d.now.oldestInboxDays).toBe(11);
		expect(d.hygiene.outside).toBe(1);
	});
});

describe("project health", () => {
	it("uses leaves for progress and keeps a broken dependency from turning the light red", () => {
		const d = dash([[
			"Obdoist/projects/Web.md",
			["- [ ] parent", "\t- [x] done ✅ 2026-11-11", "\t- [ ] open", "- [-] cancelled", "- [ ] broken ⛔ nope ⏳ 2026-11-20"].join("\n"),
		]]);
		const p = d.projects[0];
		expect(p.progress).toBeCloseTo(1 / 3);
		expect(p.leafDone).toBe(1);
		expect(p.leafOpen).toBe(2);
		expect(p.brokenDeps).toBe(1);
		expect(p.health).toBe("amber"); // the open child and the parent have no date; broken deps stay a count
		expect(p.reasons).not.toContain("deadline");
	});

	it("a legacy date-only overdue task is amber, a real missed deadline is red", () => {
		const d = dash([
			["Obdoist/projects/Legacy.md", "- [ ] old 📅 2026-11-01"],
			["Obdoist/projects/Missed.md", "- [ ] both ⏳ 2026-11-10 📅 2026-11-01"],
			["Obdoist/projects/Fine.md", "- [ ] soon ⏳ 2026-11-20"],
		]);
		expect(d.projects.map((p) => [p.name, p.health])).toEqual([
			["Missed", "red"],
			["Legacy", "amber"],
			["Fine", "green"],
		]);
	});

	it("turns red after two quiet weeks, and a recent comment clears it", () => {
		const quiet = dash([["Obdoist/projects/Quiet.md", `- [ ] old ➕ ${addDays(TODAY, -STALE_DAYS)} ⏳ 2026-11-20`]]);
		expect(quiet.projects[0].health).toBe("red");
		expect(quiet.projects[0].reasons).toContain("stale");
		const fresh = dash([["Obdoist/projects/Fresh.md", `- [ ] new ➕ ${addDays(TODAY, -(STALE_DAYS - 1))} ⏳ 2026-11-20`]]);
		expect(fresh.projects[0].health).toBe("green");
		const talked = dash([[
			"Obdoist/projects/Talked.md",
			["- [ ] old ➕ 2026-10-01 ⏳ 2026-11-20", "\t- 2026-11-11T10:00:00+01:00: sigue vivo"].join("\n"),
		]]);
		expect(talked.projects[0].health).toBe("green");
		expect(talked.projects[0].inactiveDays).toBe(1);
	});

	it("does not treat unassigned as a problem until there is a team", () => {
		const solo = dash([["Obdoist/projects/Web.md", "- [ ] a ⏳ 2026-11-20"]]);
		expect(solo.team).toBe(false);
		expect(solo.projects[0].health).toBe("green");
		const team = dash(
			[["Obdoist/projects/Web.md", "- [ ] a ⏳ 2026-11-20"]],
			{ members: [ana, carlos], me: ana.key },
		);
		expect(team.team).toBe(true);
		expect(team.projects[0].health).toBe("amber");
		expect(team.projects[0].reasons).toContain("unassigned");
	});

	it("reads each section and an empty project", () => {
		const d = dash(
			[[
				"Obdoist/projects/Web.md",
				["## Diseño", "- [ ] a ⏳ 2026-11-01", "## Desarrollo", "- [x] b ✅ 2026-11-12 ⏳ 2026-11-12"].join("\n"),
			]],
			{ projects: ["Web", "Empty"] },
		);
		const web = d.projects.find((p) => p.name === "Web")!;
		expect(web.sections.map((s) => [s.name, s.health])).toEqual([
			["Diseño", "amber"],
			["Desarrollo", "green"],
		]);
		expect(d.projects.find((p) => p.name === "Empty")!.progress).toBeNull();
	});
});

describe("people", () => {
	it("a single person sees one load row and no ranking", () => {
		const d = dash(
			[["Obdoist/projects/Web.md", "- [ ] a ⏳ 2026-11-12 ⏱️ 1h 👤 [[Ana López]]"]],
			{ members: [ana], me: ana.key },
		);
		expect(d.team).toBe(false);
		expect(d.people).toHaveLength(1);
		expect(d.people[0].open).toBe(1);
		expect(d.imbalance).toBeNull();
	});

	it("flags someone carrying the week, and unassigned work that has a deadline", () => {
		const d = dash(
			[[
				"Obdoist/projects/Web.md",
				[
					"- [ ] a 👤 [[Ana López]] 🔺 ⏳ 2026-11-12 ⏱️ 3h",
					"- [ ] b 👤 [[Ana López]] 🔺 ⏳ 2026-11-13 ⏱️ 2h",
					"- [ ] c 👤 [[Carlos Ruiz]]",
					"- [ ] orphan ⏳ 2026-11-12 📅 2026-11-18",
					"- [ ] note 👤 [[Ana López]]",
					"\t- 2026-11-10T10:00:00+01:00: 👤 [[Ana López]] hola",
					"\t- 2026-10-01T10:00:00+01:00: 👤 [[Ana López]] viejo",
				].join("\n"),
			]],
			{ members: [ana, carlos], me: ana.key },
		);
		expect(d.imbalance).toEqual({ kind: "minutes", heavyKey: ana.key, lightKey: carlos.key });
		expect(d.unassignedDeadlines).toBe(1);
		const row = d.people.find((p) => p.key === ana.key)!;
		expect(row.weekMinutes).toBe(300);
		expect(row.p1).toBe(2);
		expect(row.comments7).toBe(1);
		expect(d.people.at(-1)!.key).toBe("");
	});

	it("flags a priority monopoly when the hours are shared", () => {
		const d = dash(
			[[
				"Obdoist/projects/Web.md",
				[
					"- [ ] a 👤 [[Ana López]] 🔺 ⏳ 2026-11-12 ⏱️ 1h",
					"- [ ] b 👤 [[Ana López]] 🔺 ⏳ 2026-11-13 ⏱️ 1h",
					"- [ ] c 👤 [[Carlos Ruiz]] ⏳ 2026-11-12 ⏱️ 90m",
				].join("\n"),
			]],
			{ members: [ana, carlos] },
		);
		expect(d.imbalance).toEqual({ kind: "p1", heavyKey: ana.key, lightKey: carlos.key });
	});
});

describe("pace and the week", () => {
	it("keeps a streak that started before the 30-day window, and pauses it for today", () => {
		const lines: string[] = [];
		for (let i = 1; i <= 40; i++) lines.push(`- [x] d${i} ✅ ${addDays(TODAY, -i)}`);
		const d = dash([["Obdoist/projects/Web.md", lines.join("\n")]]);
		expect(d.rhythm.days).toHaveLength(30);
		expect(d.rhythm.days.at(-1)!.date).toBe(TODAY);
		expect(d.rhythm.days.at(-1)!.completed).toBe(0);
		expect(d.rhythm.streak).toBe(40);
	});

	it("compares the same weekdays, and scores punctuality against the written date", () => {
		const d = dash([[
			"Obdoist/projects/Web.md",
			[
				"- [x] on ➕ 2026-11-08 ✅ 2026-11-10 ⏳ 2026-11-10 📅 2026-11-12",
				"- [x] late ➕ 2026-11-01 ✅ 2026-11-12 ⏳ 2026-11-01 📅 2026-11-02",
				"- [x] free ✅ 2026-11-11",
				"- [x] this ✅ 2026-11-12 ⏱️ 1h",
				"- [x] last ✅ 2026-11-03 ⏱️ 30m",
				"- [x] friday ✅ 2026-11-06 ⏱️ 2h",
				"- [ ] young ➕ 2026-11-12",
				"- [ ] older ➕ 2026-11-10",
			].join("\n"),
		]]);
		expect(d.rhythm.onTime).toBe(1);
		expect(d.rhythm.onTimeSample).toBe(2);
		expect(d.rhythm.medianCycle).toBe(Math.round((2 + 11) / 2));
		expect(d.rhythm.medianOpenAge).toBe(1);
		expect(d.rhythm.thisWeekDone).toBe(4);
		expect(d.rhythm.thisWeekMinutes).toBe(60);
		expect(d.rhythm.lastWeekDone).toBe(1);
		expect(d.rhythm.lastWeekMinutes).toBe(30);
	});

	it("marks overlapping times and not times that only touch", () => {
		const d = dash([[
			"Obdoist/projects/Web.md",
			[
				"- [ ] a ⏰ 10:00 ⏱️ 1h ⏳ 2026-11-12",
				"- [ ] b ⏰ 10:30 ⏱️ 30m ⏳ 2026-11-12",
				"- [ ] c ⏰ 12:00 ⏱️ 30m ⏳ 2026-11-12",
				"- [ ] d ⏰ 09:00 ⏳ 2026-11-13",
				"- [ ] e ⏰ 09:00 ⏳ 2026-11-13",
				"- [ ] f ⏰ 10:00 ⏱️ 30m ⏳ 2026-11-14",
				"- [ ] g ⏰ 10:30 ⏱️ 30m ⏳ 2026-11-14",
			].join("\n"),
		]]);
		expect(d.week.map((day) => day.clashes)).toEqual([1, 1, 0, 0, 0, 0, 0]);
		expect(d.clashes.map((c) => [c.a, c.b])).toEqual([
			["a", "b"],
			["d", "e"],
		]);
		expect(d.deadlinesThisWeek).toBe(0);
	});
});

describe("hygiene and the week in review", () => {
	it("speaks up when priority, labels, parents or recurrence stop meaning anything", () => {
		const d = dash([
			["notes/loose.md", "- [ ] loose"],
			[
				"Obdoist/projects/Web.md",
				[
					"- [ ] a 🔺 #contenido ⏳ 2026-11-01",
					"- [ ] b 🔺 #contenido ⏳ 2026-11-01",
					"- [ ] c 🔺 ⏳ 2026-11-20",
					"- [ ] d ⏳ 2026-11-20",
					"- [ ] e 🔺",
					"- [ ] f 🔺",
					"- [ ] parent",
					"\t- [x] done ✅ 2026-11-11",
					"\t- [ ] open",
					"- [ ] again 🔁 every day ⏳ 2026-11-01",
				].join("\n"),
			],
		]);
		expect(d.hygiene.p1Inflated).toBe(true);
		expect(d.hygiene.overdueLabels).toEqual([{ label: "contenido", count: 2 }]);
		expect(d.hygiene.mixedParents).toBe(1);
		expect(d.hygiene.recurringOverdue).toBe(1);
		expect(d.hygiene.outside).toBe(1);
	});

	it("does not call four open tasks inflated when priority 1 is rare, or three when it is common", () => {
		const rare = dash([["a.md", ["- [ ] a 🔺", "- [ ] b", "- [ ] c", "- [ ] d"].join("\n")]]);
		expect(rare.hygiene.p1Inflated).toBe(false);
		const few = dash([["a.md", ["- [ ] a 🔺", "- [ ] b 🔺", "- [ ] c"].join("\n")]]);
		expect(few.hygiene.p1Inflated).toBe(false);
	});

	it("reviews the last 7 days without inventing a percentage change", () => {
		const d = dash([[
			"Obdoist/projects/Web.md",
			[
				"- [x] done ✅ 2026-11-10 ➕ 2026-11-08",
				"- [ ] created ➕ 2026-11-11 ⏳ 2026-11-01",
				"- [ ] note",
				"\t- 2026-11-10T10:00:00+01:00: 👤 [[Ana López]] hola",
				"\t- 2026-10-01T10:00:00+01:00: 👤 [[Ana López]] viejo",
			].join("\n"),
		]]);
		expect(d.review.done).toBe(1);
		expect(d.review.created).toBe(2);
		expect(d.review.slipped).toBe(1);
		expect(d.review.comments).toBe(1);
		expect(d.review.advancedProjects).toEqual(["Web"]);
		expect(d.empty).toBe(false);
	});

	it("is empty when the vault has nothing to summarise", () => {
		const d = buildDashboard({
			tasks: [],
			today: TODAY,
			weekStart: 1,
			me: "",
			members: [],
			projects: [],
			isInbox: () => false,
		});
		expect(d.empty).toBe(true);
		expect(d.rhythm.days).toHaveLength(30);
	});
});

describe("the tasks to do now", () => {
	const lines = [
		"- [ ] plain ⏳ 2026-11-12",
		"- [ ] early ⏰ 09:00 ⏳ 2026-11-12",
		"- [ ] top 🔺 ⏳ 2026-11-12",
		"- [ ] old ⏳ 2026-11-01",
		"- [ ] old and top 🔺 ⏳ 2026-11-10",
		"- [ ] key 🆔 k1",
		"- [ ] waits ⛔ k1 ⏳ 2026-11-12 📅 2026-11-15",
		"- [ ] due ⏳ 2026-11-14 📅 2026-11-12",
		"- [ ] missed ⏳ 2026-11-05 📅 2026-11-08",
		"- [ ] not yet 🛫 2026-11-20 ⏳ 2026-11-12",
		"- [ ] tomorrow ⏳ 2026-11-13",
		"- [ ] someday",
		"- [x] finished ⏳ 2026-11-12 ✅ 2026-11-12",
		"- [ ] hers 👤 [[Ana López]] ⏳ 2026-11-12",
	];
	const focus = (extra = {}) => dash([["Obdoist/projects/Web.md", lines.join("\n")]], extra).focus.map((f) => [f.reason, f.task.title]);

	it("orders by reason, once each, and leaves out what cannot or need not start", () => {
		expect(focus({ me: "carlos ruiz", members: [ana, carlos] })).toEqual([
			["late", "missed"],
			["due", "due"],
			["blocking", "key"],
			["overdue", "old and top"],
			["overdue", "old"],
			["p1", "top"],
			["today", "early"],
			["today", "plain"],
		]);
	});

	it("keeps tasks with an owner when nobody has said who I am", () => {
		expect(focus().map((f) => f[1])).toContain("hers");
	});

	it("tells other people's tasks from mine and from nobody's", () => {
		const [hers, mine, free] = files([["a.md", "- [ ] a 👤 [[Ana López]]\n- [ ] b 👤 [[Carlos Ruiz]]\n- [ ] c"]]);
		expect([hers, mine, free].map((t) => isSomeoneElses(t, "carlos ruiz"))).toEqual([true, false, false]);
		expect(isSomeoneElses(hers, "")).toBe(false);
	});

	it("does not bring forward a blocker already planned for another day", () => {
		const d = dash([["Obdoist/projects/Web.md", ["- [ ] key 🆔 k1 ⏳ 2026-11-13", "- [ ] waits ⛔ k1 ⏳ 2026-11-14 📅 2026-11-15"].join("\n")]]);
		expect(d.focus).toEqual([]);
	});
});

describe("whether the week fits", () => {
	const tasks: [string, string][] = [[
		"Obdoist/projects/Web.md",
		["- [ ] a ⏱️ 3h ⏳ 2026-11-12", "- [ ] b ⏳ 2026-11-12", "- [ ] big ⏱️ 2h ⏳ 2026-11-13", "\t- [ ] part ⏳ 2026-11-13"].join("\n"),
	]];
	const event = (date: string, start: number, end: number, allDay = false) => ({ date, start, end, allDay });
	const events = [event(TODAY, 600, 660), event(TODAY, 630, 720), event(TODAY, 640, 650), event(TODAY, 0, 1440, true)];

	it("adds the calendar, counting events at the same time once and all-day ones never", () => {
		const day = dash(tasks, { events }).week[0];
		expect([day.minutes, day.events, day.over]).toEqual([180, 120, 0]);
	});

	it("says by how much a day goes past the limit", () => {
		expect(dash(tasks, { events, capacity: 240 }).week.map((d) => d.over)).toEqual([60, 0, 0, 0, 0, 0, 0]);
		expect(dash(tasks, { events, capacity: 300 }).week[0].over).toBe(0);
	});

	it("counts the tasks with no duration, except those inside a parent that has one", () => {
		expect(dash(tasks).week.map((d) => d.unsized)).toEqual([1, 0, 0, 0, 0, 0, 0]);
	});
});

describe("the tasks behind a figure", () => {
	it("lists as many as the figure says", () => {
		const d = dash([
			["notes/loose.md", "- [ ] loose"],
			["Obdoist/projects/Web.md", ["- [ ] far ⏳ 2026-12-20", "- [ ] near ⏳ 2026-11-19", "- [ ] edge ⏳ 2026-11-18", "- [ ] again 🔁 every day ⏳ 2026-11-01", "- [ ] parent", "\t- [x] one ✅ 2026-11-11", "\t- [ ] two"].join("\n")],
		]);
		expect(d.lists.later.map((t) => t.title)).toEqual(["near", "far"]);
		expect(d.hygiene.open).toBe(d.now.overdue + d.now.next7 + d.now.noDate + d.lists.later.length);
		expect(d.lists.outside).toHaveLength(d.hygiene.outside);
		expect(d.lists.mixed).toHaveLength(d.hygiene.mixedParents);
		expect(d.lists.recurring).toHaveLength(d.hygiene.recurringOverdue);
		for (const day of d.week) expect(day.list).toHaveLength(day.tasks);
	});
});

describe("saved choices", () => {
	it("reads hours to the half hour, and anything else as no limit", () => {
		expect(["6", "7.4", "6,5", 8, 0.1, 24].map(dayHoursSetting)).toEqual([6, 7.5, 6.5, 8, 0.5, 24]);
		expect(["", "x", 0, -1, 25, null, undefined].map(dayHoursSetting)).toEqual([0, 0, 0, 0, 0, 0, 0]);
	});

	it("keeps only blocks that exist", () => {
		expect(hiddenBlocks(["graph", "nope", "focus", "graph"])).toEqual(["focus", "graph"]);
		expect(hiddenBlocks("graph")).toEqual([]);
	});
});
