import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { compileFilter } from "../src/query";
import { linkDependencies } from "../src/deps";

const TODAY = "2026-11-11"; // Wednesday
const tasks = (() => {
	const all = [
		...parseFileTasks(
			"inbox.md",
			[
				"- [ ] urgent today 🔺 📅 2026-11-11 #trabajo",
				"- [ ] overdue p2 ⏫ 📅 2026-11-09 #hogar",
				"- [ ] tomorrow thing 🔼 📅 2026-11-12",
				"- [ ] in five days 📅 2026-11-16 #trabajo",
				"- [ ] far away 📅 2026-12-25",
				"- [ ] someday",
				"- [ ] meeting ⏰ 10:00 📅 2026-11-11",
				"- [ ] habit 🔁 every day 📅 2026-11-11",
				"- [ ] with desc",
				"\t- > secret plan",
				"- [ ] blocker 🆔 b1",
				"- [ ] waiting ⛔ b1",
				"- [ ] parent",
				"\t- [ ] child",
				"- [x] finished ✅ 2026-11-10 #trabajo",
			].join("\n"),
		),
		...parseFileTasks("projects/Lanzamiento web.md", "- [ ] ship it 🔺 📅 2026-11-13", {
			projectOf: (p) => (p.startsWith("projects/") ? p.slice(9, -3) : undefined),
		}),
	];
	linkDependencies(all);
	return all;
})();

function run(q: string): string[] {
	const c = compileFilter(q, TODAY);
	if (!c.ok) throw new Error(`${q}: ${c.error.message}`);
	return tasks.filter((x) => (c.includesDone || !x.done) && c.test(x)).map((x) => x.title);
}
const err = (q: string) => {
	const c = compileFilter(q, TODAY);
	if (c.ok) throw new Error(`expected error for: ${q}`);
	return c.error;
};

describe("query terms", () => {
	it("dates", () => {
		expect(run("hoy")).toEqual(["urgent today", "meeting", "habit"]);
		expect(run("today")).toEqual(run("hoy"));
		expect(run("mañana")).toEqual(["tomorrow thing"]);
		expect(run("vencidas")).toEqual(["overdue p2"]);
		expect(run("overdue")).toEqual(run("vencidas"));
		expect(run("sin fecha")).toContain("someday");
		expect(run("no date")).toEqual(run("sin fecha"));
		expect(run("7 días")).toEqual(["urgent today", "tomorrow thing", "in five days", "meeting", "habit", "ship it"]);
		expect(run("next 3 days")).toEqual(["urgent today", "tomorrow thing", "meeting", "habit", "ship it"]);
		expect(run("date: 2026-11-16")).toEqual(["in five days"]);
		expect(run("before: 2026-11-11")).toEqual(["overdue p2"]);
		expect(run("after: viernes")).toContain("in five days");
		expect(run("after: viernes")).not.toContain("tomorrow thing");
		expect(run("before: 15 dic")).toContain("in five days");
		expect(run("before: 15 dic")).not.toContain("far away");
	});

	it("priority, labels, projects", () => {
		expect(run("p1")).toEqual(["urgent today", "ship it"]);
		expect(run("p2")).toEqual(["overdue p2"]);
		expect(run("#trabajo")).toEqual(["urgent today", "in five days"]);
		expect(run("#TRAB*")).toEqual(["urgent today", "in five days"]);
		expect(run('/"Lanzamiento web"')).toEqual(["ship it"]);
		expect(run("/lanzamiento*")).toEqual(["ship it"]);
		expect(run("/inbox")).not.toContain("ship it");
		expect(run("/inbox")).toContain("someday");
	});

	it("states and text", () => {
		expect(run("bloqueadas")).toEqual(["waiting"]);
		expect(run("blocked")).toEqual(["waiting"]);
		expect(run("repetitivas")).toEqual(["habit"]);
		expect(run("subtareas")).toEqual(["child"]);
		expect(run("con hora")).toEqual(["meeting"]);
		expect(run("con descripción")).toEqual(["with desc"]);
		expect(run("search: secret")).toEqual(["with desc"]);
		expect(run('"five days"')).toEqual(["in five days"]);
	});

	it("completed tasks are excluded unless the query asks for them", () => {
		expect(run("#trabajo")).not.toContain("finished");
		expect(run("completadas")).toEqual(["finished"]);
		expect(run("completed & #trabajo")).toEqual(["finished"]);
		expect(compileFilter("completadas", TODAY)).toMatchObject({ ok: true, includesDone: true });
		expect(compileFilter("hoy", TODAY)).toMatchObject({ ok: true, includesDone: false });
	});
});

describe("query operators", () => {
	it("AND, OR, NOT, parentheses and precedence", () => {
		expect(run("p1 & hoy")).toEqual(["urgent today"]);
		expect(run("p1 y hoy")).toEqual(["urgent today"]);
		expect(run("p1 | p2")).toEqual(["urgent today", "overdue p2", "ship it"]);
		expect(run("p1 o p2")).toEqual(run("p1 | p2"));
		expect(run("hoy & !p1")).toEqual(["meeting", "habit"]);
		expect(run("hoy & not p1")).toEqual(run("hoy & !p1"));
		// AND binds tighter than OR:  vencidas | (p1 & hoy)
		expect(run("vencidas | p1 & hoy")).toEqual(["urgent today", "overdue p2"]);
		expect(run("(vencidas | p1) & #hogar")).toEqual(["overdue p2"]);
		expect(run("!(p1 | p2) & #trabajo")).toEqual(["in five days"]);
	});
});

describe("query errors", () => {
	it("reports unknown terms with their position", () => {
		const e = err("p1 & fooo");
		expect(e.pos).toBe(5);
		expect(e.end).toBe(9);
		expect(e.message).toContain("fooo");
	});
	it("detects structural problems", () => {
		expect(err("").message).toBeTruthy();
		expect(err("p1 hoy").pos).toBe(3); // missing operator
		expect(err("(p1 & hoy").pos).toBe(0); // unclosed
		expect(err("p1 & hoy)").pos).toBe(8); // unopened
		expect(err("p1 &").message).toBeTruthy(); // dangling operator
		const dangling = err("p1 & (hoy | )");
		expect([dangling.pos, dangling.end]).toEqual([10, 11]); // points at the dangling "|"
		expect(err("& p1").pos).toBe(0);
		expect(err('"abc').message).toBeTruthy(); // unterminated quote
		expect(err("before:").message).toBeTruthy();
		expect(err("before: nonsense").message).toBeTruthy();
	});
});
