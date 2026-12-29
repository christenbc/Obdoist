import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { linkDependencies } from "../src/deps";
import { compileFilter, matchesSearch, matchRanges, matchWindow, rewriteAssignedQuery, rewriteLabelQuery, rewriteProjectQuery, translateLegacyQuery } from "../src/query";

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
				"- [-] dropped ❌ 2026-11-10",
				"- [ ] scheduled with deadline ⏳ 2026-12-30 📅 2027-01-10",
				"- [ ] by ana 👤 [[Ana López]] ⏳ 2026-12-31",
				"- [ ] by carlos 👤 [[Carlos Ruiz]] ⏳ 2026-12-31",
			].join("\n"),
		),
		...parseFileTasks("projects/Lanzamiento web.md", "- [ ] ship it 🔺 📅 2026-11-13", {
			projectOf: (p) => (p.startsWith("projects/") ? p.slice(9, -3) : undefined),
		}),
	];
	linkDependencies(all);
	return all;
})();

function run(q: string, me?: string): string[] {
	const c = compileFilter(q, TODAY, { me });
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
		expect(run("today")).toEqual(["urgent today", "meeting", "habit"]);
		expect(run("tomorrow")).toEqual(["tomorrow thing"]);
		expect(run("overdue")).toEqual(["overdue p2"]);
		expect(run("no date")).toContain("someday");
		expect(run("nodate")).toEqual(run("no date"));
		expect(run("7 days")).toEqual(["urgent today", "tomorrow thing", "in five days", "meeting", "habit", "ship it"]);
		expect(run("next 3 days")).toEqual(["urgent today", "tomorrow thing", "meeting", "habit", "ship it"]);
		expect(run("date: 2026-11-16")).toEqual(["in five days"]);
		expect(run("before: 2026-11-11")).toEqual(["overdue p2"]);
		expect(run("after: friday")).toContain("in five days");
		expect(run("after: friday")).not.toContain("tomorrow thing");
		expect(run("before: 15 dec")).toContain("in five days");
		expect(run("before: 15 dec")).not.toContain("far away");
	});

	it("dates use ⏳ first; 📅 is a deadline when both exist", () => {
		expect(run("date: 2026-12-30")).toEqual(["scheduled with deadline"]);
		expect(run("date: 2027-01-10")).toEqual([]); // the deadline is not the date
		expect(run("after: 2026-12-01")).toContain("scheduled with deadline");
		expect(run("deadline")).toEqual(["scheduled with deadline"]);
		expect(run("with deadline")).toEqual(["scheduled with deadline"]);
		expect(run("no deadline")).not.toContain("scheduled with deadline");
		expect(run("deadline: 2027-01-10")).toEqual(["scheduled with deadline"]);
		expect(run("deadline-before: 2027-02-01")).toEqual(["scheduled with deadline"]);
		expect(run("deadline-after: 2027-01-10")).toEqual([]);
		expect(run("deadline-after: 2026-12-31")).toEqual(["scheduled with deadline"]);
		expect(run("deadline overdue")).toEqual([]); // its deadline is in the future
		expect(run("overdue deadline")).toEqual([]);
		// a task with only 📅 keeps using it as its date, and is not a "deadline" task
		expect(run("today")).toContain("urgent today");
		expect(run("deadline")).not.toContain("urgent today");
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
		expect(run("blocked")).toEqual(["waiting"]);
		expect(run("recurring")).toEqual(["habit"]);
		expect(run("subtask")).toEqual(["child"]);
		expect(run("subtasks")).toEqual(["child"]);
		expect(run("time")).toEqual(["meeting"]);
		expect(run("description")).toEqual(["with desc"]);
		expect(run("search: secret")).toEqual(["with desc"]);
		expect(run('"five days"')).toEqual(["in five days"]);
	});

	it("completed tasks are excluded unless the query asks for them", () => {
		expect(run("#trabajo")).not.toContain("finished");
		expect(run("completed")).toEqual(["finished"]);
		expect(run("completed & #trabajo")).toEqual(["finished"]);
		expect(compileFilter("completed", TODAY)).toMatchObject({ ok: true, includesDone: true });
		expect(compileFilter("today", TODAY)).toMatchObject({ ok: true, includesDone: false });
	});

	it("cancelled is its own state, not a completion", () => {
		expect(run("today")).not.toContain("dropped");
		expect(run("completed")).not.toContain("dropped");
		expect(run("cancelled")).toEqual(["dropped"]);
		expect(compileFilter("cancelled", TODAY)).toMatchObject({ ok: true, includesDone: true });
		expect(run("!completed")).toContain("dropped");
	});
});

describe("people terms", () => {
	it("assigned, unassigned and assigned: name", () => {
		expect(run("assigned")).toEqual(["by ana", "by carlos"]);
		expect(run("unassigned")).toContain("someday");
		expect(run("unassigned")).not.toContain("by ana");
		expect(run("assigned: ana")).toEqual(["by ana"]);
		expect(run("assigned: lopez")).toEqual(["by ana"]); // any word of the name
		expect(run('assigned: "Carlos Ruiz"')).toEqual(["by carlos"]);
		expect(run("assigned: ANA & !completed")).toEqual(["by ana"]);
		expect(run("assigned: nobody")).toEqual([]);
	});
	it("assigned: me uses the configured member", () => {
		expect(run("assigned: me", "carlos ruiz")).toEqual(["by carlos"]);
		expect(run("assigned: me")).toEqual([]); // no "Me" configured
	});
});

describe("query operators", () => {
	it("AND, OR, NOT, parentheses and precedence", () => {
		expect(run("p1 & today")).toEqual(["urgent today"]);
		expect(run("p1 and today")).toEqual(["urgent today"]);
		expect(run("p1 | p2")).toEqual(["urgent today", "overdue p2", "ship it"]);
		expect(run("p1 or p2")).toEqual(run("p1 | p2"));
		expect(run("today & !p1")).toEqual(["meeting", "habit"]);
		expect(run("today & not p1")).toEqual(run("today & !p1"));
		// AND binds tighter than OR:  overdue | (p1 & today)
		expect(run("overdue | p1 & today")).toEqual(["urgent today", "overdue p2"]);
		expect(run("(overdue | p1) & #hogar")).toEqual(["overdue p2"]);
		expect(run("!(p1 | p2) & #trabajo")).toEqual(["in five days"]);
	});
});

describe("keywords are English only", () => {
	it("rejects the old Spanish keywords", () => {
		for (const q of ["hoy", "mañana", "vencidas", "sin fecha", "bloqueadas", "completadas", "con límite", "p1 y hoy", "p1 o p2", "fecha: 2026-11-11", "7 días"]) {
			expect(compileFilter(q, TODAY).ok, q).toBe(false);
		}
	});
});

describe("legacy Spanish queries are upgraded", () => {
	it("translates keywords, operators and keyed terms", () => {
		const cases: [string, string][] = [
			["hoy", "today"],
			["p1 y (hoy o vencidas)", "p1 & (today | overdue)"],
			["sin fecha", "no date"],
			["mañana & !bloqueadas", "tomorrow & !blocked"],
			["con hora | con descripción", "time | description"],
			["repetitivas & subtareas & completadas", "recurring & subtasks & completed"],
			["canceladas", "cancelled"],
			["!cancelada", "!cancelled"],
			["con límite", "deadline"],
			["sin límite", "no deadline"],
			["límite vencido", "overdue deadline"],
			["próximos 7 días", "7 days"],
			["7 dias", "7 days"],
			["fecha: 2026-11-11 & antes: viernes", "date: 2026-11-11 & before: viernes"],
			["límite-antes: 2026-12-01", "deadline-before: 2026-12-01"],
			["buscar: hoy", "search: hoy"], // the value of search: is data
			['"sin fecha" & #hoy & /vencidas', '"sin fecha" & #hoy & /vencidas'], // quotes, tags and projects untouched
		];
		for (const [from, to] of cases) expect(translateLegacyQuery(from), from).toBe(to);
	});

	it("is idempotent and leaves English queries alone", () => {
		for (const q of ["p1 & (today | overdue) & #work", "no date", "deadline-after: 2026-01-01", "7 days", "search: hoy"]) {
			expect(translateLegacyQuery(q)).toBe(q);
			expect(translateLegacyQuery(translateLegacyQuery(q))).toBe(q);
		}
	});

	it("goal and no goal, including the old Spanish words", () => {
		const extra = parseFileTasks("inbox.md", ["- [ ] kettle 🧭 [[OBJ-03 - Rutina de salud]] ⏳ 2026-11-11", "- [ ] laundry ⏳ 2026-11-11"].join("\n"));
		const titles = (q: string) => {
			const c = compileFilter(q, TODAY);
			if (!c.ok) throw new Error(c.error.message);
			return extra.filter((x) => c.test(x)).map((x) => x.title);
		};
		expect(titles("goal: salud")).toEqual(["kettle"]);
		expect(titles("goal")).toEqual(["kettle"]);
		expect(titles("!goal")).toEqual(["laundry"]);
		expect(titles("no goal")).toEqual(["laundry"]);
		expect(titles("nogoal")).toEqual(["laundry"]);
		expect(translateLegacyQuery("sin objetivo")).toBe("no goal");
		expect(translateLegacyQuery("objetivo: salud")).toBe("goal: salud");
		expect(titles(translateLegacyQuery("objetivo: salud"))).toEqual(["kettle"]);
	});

	it("upgraded queries compile", () => {
		for (const q of ["p1 y (hoy o vencidas)", "sin fecha", "con límite & !bloqueadas", "próximos 7 días"]) {
			expect(compileFilter(translateLegacyQuery(q), TODAY).ok, q).toBe(true);
		}
	});
});

describe("rewriting a project name inside a query", () => {
	it("replaces an exact project and quotes a name that needs it", () => {
		expect(rewriteProjectQuery('/Casa & p1', "Casa", "Hogar")).toBe("/Hogar & p1");
		expect(rewriteProjectQuery('/"Web launch" | /Other', "Web launch", "Site")).toBe("/Site | /Other");
		expect(rewriteProjectQuery("/casa", "Casa", "Mi casa")).toBe('/"Mi casa"');
	});
	it("leaves wildcards, the inbox and other projects", () => {
		expect(rewriteProjectQuery("/Casa* & /inbox & /Otro", "Casa", "Hogar")).toBe("/Casa* & /inbox & /Otro");
		expect(rewriteProjectQuery("p1 & today", "Casa", "Hogar")).toBe("p1 & today");
		expect(rewriteProjectQuery('/"unclosed', "Casa", "Hogar")).toBe('/"unclosed');
	});
});

describe("rewriting a member name inside a query", () => {
	const others = ["Carlos Ruiz", "Ana Gil"];
	it("follows the whole name, quoting it when needed", () => {
		expect(rewriteAssignedQuery('assigned: "Ana López" & 7 days', "Ana López", "Ana García", others)).toBe('assigned: "Ana García" & 7 days');
		expect(rewriteAssignedQuery("assigned: carlos | p1", "Carlos", "Charly")).toBe("assigned: Charly | p1");
		expect(rewriteAssignedQuery('assigned:"ana lopez"', "Ana López", "Ana", others)).toBe("assigned:Ana");
		expect(rewriteAssignedQuery('assigned: "Ana López" | assigned: "ana lopez"', "Ana López", "Ana L.", others)).toBe('assigned: "Ana L." | assigned: "Ana L."');
	});
	it("tidies a whole name that still matches the new one by prefix", () => {
		expect(rewriteAssignedQuery('assigned: "Ana López"', "Ana López", "Ana López1", others)).toBe('assigned: "Ana López1"');
	});
	it("follows a part of the name only when it picked this member alone and would stop matching", () => {
		expect(rewriteAssignedQuery("assigned: lopez", "Ana López", "Ana García", others)).toBe('assigned: "Ana García"');
		// "ana" also took Ana Gil: it was not about this member
		expect(rewriteAssignedQuery("assigned: ana", "Ana López", "Lía Ruiz", others)).toBe("assigned: ana");
		// still matches the new name, nothing to repair
		expect(rewriteAssignedQuery("assigned: ana", "Ana López", "Ana García", [])).toBe("assigned: ana");
		// the earlier rename chain: the query holds the old name, the note was Ana López1
		expect(rewriteAssignedQuery('assigned: "Ana López"', "Ana López1", "Ana García", others)).toBe('assigned: "Ana García"');
	});
	it("leaves me, other members, other terms, a same-name rename and a broken query", () => {
		expect(rewriteAssignedQuery("assigned: me", "Ana López", "Ana García")).toBe("assigned: me");
		expect(rewriteAssignedQuery('assigned: "Carlos Ruiz"', "Ana López", "Ana García", others)).toBe('assigned: "Carlos Ruiz"');
		expect(rewriteAssignedQuery('"Ana López" & assigned', "Ana López", "Ana García")).toBe('"Ana López" & assigned');
		expect(rewriteAssignedQuery('assigned: "Ana López"', "Ana López", "ana lopez")).toBe('assigned: "Ana López"');
		expect(rewriteAssignedQuery('assigned: "unclosed', "Ana López", "Ana García")).toBe('assigned: "unclosed');
	});
});

describe("rewriting a label inside a query", () => {
	it("replaces an exact label, including one written in quotes", () => {
		expect(rewriteLabelQuery("#work & today", "work", "casa")).toBe("#casa & today");
		expect(rewriteLabelQuery('#"work" | #other', "work", "casa")).toBe("#casa | #other");
		expect(rewriteLabelQuery("#Trabajo", "trabajo", "casa")).toBe("#casa");
	});
	it("leaves wildcards, other labels and a rename that only changes case", () => {
		expect(rewriteLabelQuery("#work* & #workspace", "work", "casa")).toBe("#work* & #workspace");
		expect(rewriteLabelQuery("#trabajo", "trabajo", "Trabajo")).toBe("#trabajo");
		expect(rewriteLabelQuery('p1 & " #work "', "work", "casa")).toBe('p1 & " #work "');
		expect(rewriteLabelQuery('#"unclosed', "work", "casa")).toBe('#"unclosed');
	});
});

describe("matchesSearch", () => {
	const goal = ["Run a marathon", "Health", undefined];

	it("needs every word in one of the texts, ignoring case and accents", () => {
		expect(matchesSearch(goal, "maraTHÓN health")).toBe(true);
		expect(matchesSearch(goal, "marathon money")).toBe(false);
		expect(matchesSearch(goal, "")).toBe(true);
	});

	it("looks for the name of a #label", () => {
		expect(matchesSearch(["work"], "#wor")).toBe(true);
		expect(matchesSearch(["work"], "#home")).toBe(false);
	});
});

describe("matchRanges", () => {
	it("marks the original slice, ignoring case and diacritics", () => {
		expect(matchRanges("Pintar Terraza", "terraza")).toEqual([[7, 14]]);
		expect(matchRanges("café con leche", "CAFE")).toEqual([[0, 4]]);
		expect("CAFÉ".slice(...matchRanges("CAFÉ", "cafe")[0])).toBe("CAFÉ");
		expect(matchRanges("manana", "mañana")).toEqual([[0, 6]]);
		expect(matchRanges("niñez", "ninez")).toEqual([[0, 5]]);
	});

	it("keeps a combining accent inside the highlighted span", () => {
		const text = "cafe\u0301";
		expect(matchRanges(text, "cafe")).toEqual([[0, text.length]]);
	});

	it("marks every occurrence and ignores a blank query", () => {
		expect(matchRanges("aa aa", "aa")).toEqual([
			[0, 2],
			[3, 5],
		]);
		expect(matchRanges("abc", "  ")).toEqual([]);
		expect(matchRanges("abc", "zzz")).toEqual([]);
	});

	it("marks each word, the name of a #label too, and joins what overlaps", () => {
		expect(matchRanges("pintar la terraza", "terraza pintar")).toEqual([
			[0, 6],
			[10, 17],
		]);
		expect(matchRanges("huerto", "#huerto")).toEqual([[0, 6]]);
		expect(matchRanges("terraza", "terr raza")).toEqual([[0, 7]]);
	});

	it("windows a long line around the first hit", () => {
		const text = `${"x".repeat(80)} barniz ${"y".repeat(80)}`;
		const windowed = matchWindow(text, "barniz", 4);
		expect(windowed.startsWith("…")).toBe(true);
		expect(windowed.endsWith("…")).toBe(true);
		expect(windowed).toContain("barniz");
		expect(matchWindow("barniz mate", "barniz")).toBe("barniz mate");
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
		expect(err("p1 today").pos).toBe(3); // missing operator
		expect(err("(p1 & today").pos).toBe(0); // unclosed
		expect(err("p1 & today)").pos).toBe(10); // unopened
		expect(err("p1 &").message).toBeTruthy(); // dangling operator
		const dangling = err("p1 & (today | )");
		expect([dangling.pos, dangling.end]).toEqual([12, 13]); // points at the dangling "|"
		expect(err("& p1").pos).toBe(0);
		expect(err('"abc').message).toBeTruthy(); // unterminated quote
		expect(err("before:").message).toBeTruthy();
		expect(err("before: nonsense").message).toBeTruthy();
	});
});
