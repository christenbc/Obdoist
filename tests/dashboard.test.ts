import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { buildDashboard, STALE_DAYS } from "../src/dashboard";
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
