import { describe, expect, it } from "vitest";
import type { Member } from "../src/members";
import { plainTitle, type ParentCandidate } from "../src/parentmatch";
import { mergePastedLine, parseQuick, pastedTaskLines, type Parsed, type PasteContext } from "../src/quickadd";
import { applyParent, applyProject, currentParentToken, currentProjectToken, setParentInTitle } from "../src/projecttoken";

const now = new Date(2026, 10, 11, 10, 0, 0); // Wed 11 Nov 2026
const projects = ["Home", "Web launch", "Trip to Japan"];
const ana: Member = { key: "ana lopez", name: "Ana López", note: "Ana López", path: "Obdoist/members/Ana López.md" };
const tasks: ParentCandidate[] = [
	{ key: "web:1", title: "Homepage wireframes", project: "Web launch", done: false },
	{ key: "web:2", title: "Confirm the pricing page", project: "Web launch", done: false },
	{ key: "web:3", title: "Confirm the pricing page for mobile", project: "Web launch", done: false },
	{ key: "home:1", title: "Homepage wireframes", project: "Home", done: false },
	{ key: "trip:1", title: "[[Review the flight to Tokyo]]", project: "Trip to Japan", done: false },
	{ key: "in:1", title: "Call Ana", done: true },
	{ key: "in:2", title: "Call Ana", done: false },
];

describe("quick add @project", () => {
	it("files the task in the matching project and drops the token", () => {
		expect(parseQuick("Call Ana tomorrow 5pm p1 #work @Web", projects, [], now)).toMatchObject({
			title: "Call Ana #work",
			due: "2026-11-12",
			time: "17:00",
			priority: 1,
			project: "Web launch",
			labels: ["work"],
		});
		expect(parseQuick("regar @home", projects, [], now)).toMatchObject({ title: "regar", project: "Home" });
		expect(parseQuick('buy @"Web launch" tomorrow', projects, [], now)).toMatchObject({
			title: "buy",
			project: "Web launch",
			due: "2026-11-12",
		});
		expect(parseQuick("@weblaunch ship it", projects, [], now)).toMatchObject({ title: "ship it", project: "Web launch" });
	});

	it("leaves unknown names, emails and times in the title", () => {
		expect(parseQuick("call @nope tomorrow", projects, [], now)).toMatchObject({ title: "call @nope", project: undefined, due: "2026-11-12" });
		expect(parseQuick("email ana@home.com tomorrow", projects, [], now)).toMatchObject({ title: "email ana@home.com", project: undefined, due: "2026-11-12" });
		expect(parseQuick("reunión @17:00", projects, [], now)).toMatchObject({ title: "reunión", time: "17:00", project: undefined });
		expect(parseQuick("call tomorrow @5pm", projects, [], now)).toMatchObject({ title: "call", due: "2026-11-12", time: "17:00", project: undefined });
		expect(parseQuick("call @ 5pm", projects, [], now)).toMatchObject({ title: "call", time: "17:00", project: undefined });
	});

	it("still assigns with +name next to a project", () => {
		expect(parseQuick("call +ana @Home", projects, [ana], now)).toMatchObject({
			title: "call",
			project: "Home",
			assignee: "Ana López",
		});
	});
});

describe("quick add /task", () => {
	const parse = (input: string) => parseQuick(input, projects, [], now, tasks);

	it("nests under the matching task and drops the token", () => {
		expect(parse("buy paint /Homepage")).toMatchObject({ title: "buy paint", parentKey: "home:1", parentTitle: "Homepage wireframes", project: undefined });
		expect(parse('note /"Confirm the pricing page for mobile"')).toMatchObject({ title: "note", parentKey: "web:3" });
		expect(parse("/confirm")).toMatchObject({ title: "", parentKey: "web:2" });
		expect(parse("/call")).toMatchObject({ title: "", parentKey: "in:2", parentProject: undefined });
		expect(parse("/flight")).toMatchObject({ title: "", parentKey: "trip:1", parentTitle: "[[Review the flight to Tokyo]]" });
	});

	it("stays inside the @project and does not assign a project by itself", () => {
		expect(parse("@Web /Homepage")).toMatchObject({ title: "", project: "Web launch", parentKey: "web:1" });
		expect(parse("/Homepage @Home")).toMatchObject({ title: "", project: "Home", parentKey: "home:1" });
		expect(parse("@Web /flight")).toMatchObject({ title: "/flight", project: "Web launch", parentKey: undefined });
		expect(parse("read a/b")).toMatchObject({ title: "read a/b", parentKey: undefined, project: undefined });
		expect(parse("call /nope")).toMatchObject({ title: "call /nope", parentKey: undefined, project: undefined });
	});
});

describe("@project and /task tokens", () => {
	it("finds the token at the caret", () => {
		expect(currentProjectToken("call @Web", 9)).toEqual({ start: 5, text: "Web" });
		expect(currentProjectToken('call @"Web la', 13)).toEqual({ start: 5, text: "Web la" });
		expect(currentProjectToken("ana@home", 8)).toBeNull();
		expect(currentProjectToken("call @", 6)).toEqual({ start: 5, text: "" });
		expect(currentParentToken("call /Home", 10)).toEqual({ start: 5, text: "Home" });
		expect(currentParentToken('call /"Home pa', 14)).toEqual({ start: 5, text: "Home pa" });
	});

	it("inserts a quoted name when it has spaces", () => {
		const v = "call @We";
		const tok = currentProjectToken(v, v.length)!;
		expect(applyProject(v, v.length, tok, "Web launch")).toEqual({ value: 'call @"Web launch" ', caret: 19 });
		expect(applyProject("call @Ho tomorrow", 8, currentProjectToken("call @Ho tomorrow", 8)!, "Home").value).toBe("call @Home tomorrow");
		const slash = "call /Ho";
		expect(applyParent(slash, slash.length, currentParentToken(slash, slash.length)!, "Homepage wireframes").value).toBe('call /"Homepage wireframes" ');
	});

	it("writes and clears the parent token", () => {
		expect(setParentInTitle("Call Ana tomorrow", "Homepage wireframes")).toBe('Call Ana tomorrow /"Homepage wireframes"');
		expect(setParentInTitle('Call Ana /"Homepage wireframes"', null)).toBe("Call Ana");
		expect(setParentInTitle('Call Ana /"Homepage wireframes" p1', "Call Ana")).toBe('Call Ana p1 /"Call Ana"');
	});
});

describe("quick add date words", () => {
	it("drops them from the title and keeps a copy that still has them", () => {
		expect(parseQuick("hacerlo el martes a las 11:30 el hito semanal", [], [], now)).toMatchObject({
			title: "hacerlo el hito semanal",
			titleWithDates: "hacerlo el martes a las 11:30 el hito semanal",
			due: "2026-11-17",
			time: "11:30",
			removed: ["el martes", "a las 11:30"],
		});
		expect(parseQuick("call tomorrow at 5pm", [], [], now)).toMatchObject({
			title: "call",
			titleWithDates: "call tomorrow at 5pm",
			removed: ["tomorrow", "at 5pm"],
		});
		expect(parseQuick("sin fecha", [], [], now).removed).toEqual([]);
	});
});

describe("quick add ~goal", () => {
	const goals = ["OBJ-03 - Rutina de salud sostenible", "OBJ-01 - Lanzar Hibika"];
	it("aligns to a goal by prefix or by a word, and leaves an unknown name in the title", () => {
		expect(parseQuick("correr ~obj", [], [], now, [], goals)).toMatchObject({ title: "correr", goal: "OBJ-03 - Rutina de salud sostenible" });
		expect(parseQuick("correr ~salud", [], [], now, [], goals)).toMatchObject({ title: "correr", goal: "OBJ-03 - Rutina de salud sostenible" });
		expect(parseQuick('correr ~"OBJ-01 - Lanzar Hibika"', [], [], now, [], goals)).toMatchObject({ title: "correr", goal: "OBJ-01 - Lanzar Hibika" });
		expect(parseQuick("correr ~zzz", [], [], now, [], goals).title).toBe("correr ~zzz");
		expect(parseQuick("correr ~obj ~hibika", [], [], now, [], goals).goal).toBe("OBJ-01 - Lanzar Hibika");
	});
});

describe("pasted lines", () => {
	const base = (over: Partial<Parsed> = {}): Parsed => ({
		title: "Comprar",
		titleWithDates: "Comprar",
		removed: [],
		labels: [],
		due: "2026-11-13",
		project: "Web launch",
		...over,
	});
	const ctx: PasteContext = { projects, members: [], now, tasks, goals: [], defaultReminders: [{ n: 1, unit: "h" }] };

	it("splits a paste into lines and drops list markers", () => {
		expect(pastedTaskLines("una")).toEqual(["una"]);
		expect(pastedTaskLines("una\ndos\n")).toEqual(["una", "dos"]);
		expect(pastedTaskLines("una\r\ndos")).toEqual(["una", "dos"]);
		expect(pastedTaskLines("- leche\n* pan\n1. agua\n2) café")).toEqual(["leche", "pan", "agua", "café"]);
		expect(pastedTaskLines("- [ ] a\n- [x] b\n")).toEqual(["a", "b"]);
		expect(pastedTaskLines("\n  \n")).toEqual([]);
		expect(pastedTaskLines("20 minutes\n- 20 minutes")).toEqual(["20 minutes", "20 minutes"]);
	});

	it("fills an open field from the dialog, and lets the line override it", () => {
		expect(mergePastedLine("pan", base(), {}, ctx)).toMatchObject({ title: "pan", due: "2026-11-13", project: "Web launch" });
		expect(mergePastedLine("pan tomorrow", base(), {}, ctx)).toMatchObject({ title: "pan", due: "2026-11-12", project: "Web launch" });
		expect(mergePastedLine("pan @Home", base(), {}, ctx)).toMatchObject({ title: "pan", project: "Home" });
	});

	it("keeps a chip the user set, even when the line says otherwise", () => {
		const dialog = base({ due: "2026-11-20", project: "Web launch" });
		expect(mergePastedLine("pan tomorrow @Home", dialog, { due: "2026-11-20", project: "Web launch" }, ctx)).toMatchObject({
			title: "pan",
			due: "2026-11-20",
			project: "Web launch",
		});
	});

	it("keeps the words when the line is only a date, and carries the dialog's labels", () => {
		expect(mergePastedLine("tomorrow", base({ labels: ["work"] }), {}, ctx)).toMatchObject({
			title: "tomorrow #work",
			due: "2026-11-12",
			labels: ["work"],
		});
		expect(mergePastedLine("pan #casa", base({ labels: ["work"] }), {}, ctx)).toMatchObject({
			title: "pan #casa #work",
			labels: ["casa", "work"],
		});
	});

	it("nests under the line's task, or the dialog's when the line names none", () => {
		expect(mergePastedLine("pan", base({ parentKey: "home:1", parentTitle: "Homepage wireframes", parentProject: "Home" }), {}, ctx)).toMatchObject({
			title: "pan",
			parentKey: "home:1",
			project: "Home",
		});
		expect(mergePastedLine("pan /Call", base({ parentKey: "home:1", parentTitle: "Homepage wireframes", parentProject: "Home", project: "Home" }), {}, ctx)).toMatchObject({
			title: "pan",
			parentKey: "in:2",
			project: undefined,
		});
	});

	it("uses the dialog reminders when the date stays, and the default when the line moves it", () => {
		const dialog = base({ reminders: [{ n: 9, unit: "h" }] });
		expect(mergePastedLine("pan", dialog, {}, ctx)?.reminders).toEqual([{ n: 9, unit: "h" }]);
		expect(mergePastedLine("pan tomorrow", dialog, {}, ctx)?.reminders).toEqual([{ n: 1, unit: "h" }]);
		expect(mergePastedLine("pan tomorrow", dialog, { reminders: [{ n: 9, unit: "h" }] }, ctx)?.reminders).toEqual([{ n: 9, unit: "h" }]);
	});
});

describe("plainTitle", () => {
	it("shows a wikilink task by its note name, alias or last path segment", () => {
		expect(plainTitle("[[Document a real menu, without a translator]]")).toBe("Document a real menu, without a translator");
		expect(plainTitle("[[Notes/Brand brief|the brief]] review")).toBe("the brief review");
		expect(plainTitle("[[Folder/Brand brief.md#Goals]]")).toBe("Brand brief");
		expect(plainTitle("plain title")).toBe("plain title");
	});
});
