import { describe, expect, it } from "vitest";
import { classifyChild, cleanLabelColors, isArchivedStatus, isLabelName, labelColor, parseFileTasks, parseFrontmatterColor, parseFrontmatterParent, parseFrontmatterStatus, parseLine, patchLine, renameLabelInText, setLabelsInTitle } from "../src/codec";
import { parseNatural } from "../src/dates";
import { nextOccurrence, parseRecurrence } from "../src/recurrence";

const REAL_LINES = [
	"- [ ] meco 🔺 🔁 every day ➕ 2026-11-11 🛫 2026-11-19 ⏳ 2026-11-19",
	"- [ ] dawdpok ➕ 2026-11-11",
	"- [ ] hola ⏰ 19:20 ⏫ ➕ 2026-11-11 📅 2026-11-11",
	"- [ ] mzsdz ⏰ 13:05 ⏱️ 2h35m ➕ 2026-11-11 🛫 2026-11-12 📅 2026-11-13",
	"- [ ] [[test1]]",
	"- [ ] test2 ⛔ a7tasmu6",
	"- [ ] Investigar vuelos, precios y disponibilidad desde su ubicación 🆔 a7tasmu6",
];

describe("parseLine", () => {
	it("parses fields from real vault lines", () => {
		const a = parseLine(REAL_LINES[0])!;
		expect(a.title).toBe("meco");
		expect(a.priority).toBe(1);
		expect(a.recurrence).toBe("every day");
		expect(a.scheduled).toBe("2026-11-19");
		expect(a.start).toBe("2026-11-19");
		expect(a.due).toBeUndefined();

		const b = parseLine(REAL_LINES[2])!;
		expect(b.time).toBe("19:20");
		expect(b.priority).toBe(2);
		expect(b.due).toBe("2026-11-11");

		const c = parseLine(REAL_LINES[3])!;
		expect(c.due).toBe("2026-11-13");
		expect(c.title).toBe("mzsdz");

		expect(parseLine(REAL_LINES[4])!.title).toBe("[[test1]]");
		expect(parseLine(REAL_LINES[5])!.blockedBy).toEqual(["a7tasmu6"]);
		expect(parseLine(REAL_LINES[6])!.id).toBe("a7tasmu6");
	});

	it("extracts labels but not heading links", () => {
		const p = parseLine("- [ ] comprar leche #lidl y [[nota#sec]] 📅 2026-01-01")!;
		expect(p.labels).toEqual(["lidl"]);
		expect(p.title).toBe("comprar leche y [[nota#sec]]");
	});
});

describe("token placement (Tasks plugin reads fields from the end of the line)", () => {
	it("writes ⏰ and ⏱️ right after the title, never after the standard fields", () => {
		expect(patchLine("- [ ] x 📅 2026-01-02", { time: "10:00" })).toBe("- [ ] x ⏰ 10:00 📅 2026-01-02");
		expect(patchLine("- [ ] x #a 🔺 📅 2026-01-02 ➕ 2026-01-01", { time: "09:30", duration: 45 })).toBe("- [ ] x #a ⏰ 09:30 ⏱️ 45m 🔺 📅 2026-01-02 ➕ 2026-01-01");
		expect(patchLine("- [ ] x ⏰ 10:00 📅 2026-01-02", { duration: 60 })).toBe("- [ ] x ⏰ 10:00 ⏱️ 1h 📅 2026-01-02");
		expect(patchLine("- [ ] x 📅 2026-01-02", { duration: 30 })).toBe("- [ ] x ⏱️ 30m 📅 2026-01-02");
		expect(patchLine("- [ ] x", { time: "08:00" })).toBe("- [ ] x ⏰ 08:00");
		// priority goes after ⏰/⏱️, so every Tasks field stays readable from the end of the line
		expect(patchLine("- [ ] x ⏰ 10:00 ⏱️ 1h 📅 2026-01-02", { priority: 2 })).toBe("- [ ] x ⏰ 10:00 ⏱️ 1h ⏫ 📅 2026-01-02");
		expect(patchLine("- [ ] x ⏫ 📅 2026-01-02", { time: "10:00" })).toBe("- [ ] x ⏰ 10:00 ⏫ 📅 2026-01-02");
		expect(patchLine("- [ ] x ⏰ 10:00", { priority: 1 })).toBe("- [ ] x ⏰ 10:00 🔺");
		// changing an existing one keeps its place
		expect(patchLine("- [ ] x ⏰ 10:00 ⏱️ 1h 📅 2026-01-02", { time: "11:15" })).toBe("- [ ] x ⏰ 11:15 ⏱️ 1h 📅 2026-01-02");
	});
});

describe("duration", () => {
	it("parses and patches ⏱️ durations", () => {
		expect(parseLine(REAL_LINES[3])!.duration).toBe(155);
		expect(parseLine("- [ ] x ⏱️ 1h")!.duration).toBe(60);
		expect(parseLine("- [ ] x ⏱️ 45m")!.duration).toBe(45);
		expect(parseLine("- [ ] x")!.duration).toBeUndefined();
		expect(patchLine(REAL_LINES[3], { duration: 90 })).toBe("- [ ] mzsdz ⏰ 13:05 ⏱️ 1h30m ➕ 2026-11-11 🛫 2026-11-12 📅 2026-11-13");
		expect(patchLine("- [ ] x ⏰ 10:00", { duration: 60 })).toBe("- [ ] x ⏰ 10:00 ⏱️ 1h");
		expect(patchLine("- [ ] x ⏰ 10:00 ⏱️ 1h", { duration: null })).toBe("- [ ] x ⏰ 10:00");
	});
});

describe("labels anywhere on the line", () => {
	it("reads tags that follow the emoji tokens", () => {
		const p = parseLine("- [ ] ship 🔺 📅 2026-11-13 #trabajo #urgente")!;
		expect(p.labels).toEqual(["trabajo", "urgente"]);
		expect(p.title).toBe("ship");
	});
	it("replaces tags wherever they are, keeping the other tokens", () => {
		expect(patchLine("- [ ] ship #old 🔺 📅 2026-11-13 #trabajo", { labels: ["new"] })).toBe("- [ ] ship #new 🔺 📅 2026-11-13");
		expect(patchLine("- [ ] ship 📅 2026-11-13 #a", { labels: [] })).toBe("- [ ] ship 📅 2026-11-13");
		expect(patchLine("- [ ] [[nota#sec]] 📅 2026-11-13", { labels: ["x"] })).toBe("- [ ] [[nota#sec]] #x 📅 2026-11-13");
	});
	it("renames a tag in place and leaves links, code and a tag the line already has", () => {
		expect(isLabelName("compras")).toBe(true);
		expect(isLabelName("a b")).toBe(false);
		expect(isLabelName("a*b")).toBe(false);
		expect(renameLabelInText("- [ ] buy #errands milk", "errands", "compras")).toBe("- [ ] buy #compras milk");
		expect(renameLabelInText("- [ ] #errands 📅 2026-01-01", "errands", "compras")).toBe("- [ ] #compras 📅 2026-01-01");
		expect(renameLabelInText("- [ ] see [[note#errands]] #errands", "errands", "compras")).toBe("- [ ] see [[note#errands]] #compras");
		expect(renameLabelInText("- [ ] code `#errands` then #errands", "errands", "compras")).toBe("- [ ] code `#errands` then #compras");
		expect(renameLabelInText("- [ ] both #errands #compras", "errands", "compras")).toBe("- [ ] both #compras");
		expect(renameLabelInText("- [ ] twice #errands #errands", "errands", "compras")).toBe("- [ ] twice #compras");
		expect(renameLabelInText("- [ ] #errands2", "errands", "compras")).toBe("- [ ] #errands2");
	});
});

describe("patchLine", () => {
	it("is a no-op for empty patch", () => {
		for (const l of REAL_LINES) expect(patchLine(l, {})).toBe(l);
	});

	it("drops a deadline from a repeating task and keeps a lone 📅 as its date", () => {
		expect(patchLine("- [ ] a 🔁 every week ⏳ 2026-11-12 📅 2026-11-20", { title: "b" })).toBe("- [ ] b 🔁 every week ⏳ 2026-11-12");
		expect(patchLine("- [ ] a ⏳ 2026-11-12 📅 2026-11-20", { recurrence: "every day" })).toBe("- [ ] a ⏳ 2026-11-12 🔁 every day");
		expect(patchLine("- [ ] a 🔁 every day 📅 2026-11-12", {})).toBe("- [ ] a 🔁 every day 📅 2026-11-12");
		expect(patchLine("- [ ] a ⏳ 2026-11-12 📅 2026-11-20 🔁 every week", { recurrence: null })).toBe("- [ ] a ⏳ 2026-11-12 📅 2026-11-20");
	});

	it("preserves unknown tokens when changing the due date", () => {
		const out = patchLine(REAL_LINES[3], { due: "2026-12-01" });
		expect(out).toBe("- [ ] mzsdz ⏰ 13:05 ⏱️ 2h35m ➕ 2026-11-11 🛫 2026-11-12 📅 2026-12-01");
	});

	it("adds, changes and removes tokens", () => {
		expect(patchLine("- [ ] x", { due: "2026-01-02" })).toBe("- [ ] x 📅 2026-01-02");
		expect(patchLine("- [ ] x 📅 2026-01-02", { due: null })).toBe("- [ ] x");
		expect(patchLine("- [ ] x ⏫ 📅 2026-01-02", { priority: 4 })).toBe("- [ ] x 📅 2026-01-02");
		expect(patchLine("- [ ] x 📅 2026-01-02", { priority: 1 })).toBe("- [ ] x 🔺 📅 2026-01-02");
		expect(patchLine("- [ ] x ⏫", { priority: 3 })).toBe("- [ ] x 🔼");
	});

	it("changes the title without touching the tail", () => {
		expect(patchLine(REAL_LINES[2], { title: "adios" })).toBe("- [ ] adios ⏰ 19:20 ⏫ ➕ 2026-11-11 📅 2026-11-11");
	});

	it("toggles done and keeps block ids last", () => {
		const done = patchLine("- [ ] x 📅 2026-01-02 ^abc123", { status: "x", doneDate: "2026-02-01" });
		expect(done).toBe("- [x] x 📅 2026-01-02 ✅ 2026-02-01 ^abc123");
		expect(patchLine(done, { status: " ", doneDate: null })).toBe("- [ ] x 📅 2026-01-02 ^abc123");
	});

	it("writes and removes the cancelled date without touching the rest", () => {
		const line = "- [ ] write ⏳ 2026-01-01 ⏫ ^abc123";
		const cancelled = patchLine(line, { status: "-", cancelledDate: "2026-02-01", doneDate: null });
		expect(cancelled).toBe("- [-] write ⏳ 2026-01-01 ⏫ ❌ 2026-02-01 ^abc123");
		expect(patchLine(cancelled, { status: " ", cancelledDate: null })).toBe(line);
		expect(patchLine("- [ ] stale ✅ 2026-01-01", { status: "-", cancelledDate: "2026-02-01", doneDate: null })).toBe("- [-] stale ❌ 2026-02-01");
	});

	it("handles dependencies", () => {
		expect(patchLine("- [ ] a", { blockedBy: ["q1", "q2"] })).toBe("- [ ] a ⛔ q1,q2");
		expect(patchLine("- [ ] a ⛔ q1,q2", { blockedBy: [] })).toBe("- [ ] a");
		expect(patchLine("- [ ] a", { id: "zz9" })).toBe("- [ ] a 🆔 zz9");
	});

	it("sets labels in title", () => {
		expect(setLabelsInTitle("hola #a #b", ["c"])).toBe("hola #c");
	});
});

describe("children and hierarchy", () => {
	const file = [
		"- [ ] [[test1]]",
		"- [ ] test2 ⛔ a7tasmu6",
		"\t- 2026-11-11T00:18:19+01:00: ques es esto",
		"- [ ] test3",
		"\t- > hola que tal",
		"\t- [ ] test31",
		"\t\t- > hola que tal",
		"\t- [ ] test32",
		"\t- ⏱ something opaque",
	].join("\n");

	it("classifies children", () => {
		expect(classifyChild("\t- > hola").kind).toBe("desc");
		expect(classifyChild("\t- 2026-11-11T00:18:19+01:00: texto").kind).toBe("comment");
		expect(classifyChild("\t- 2026-11-11: texto").kind).toBe("comment");
		expect(classifyChild("\t- [ ] sub").kind).toBe("task");
		expect(classifyChild("\t- whatever").kind).toBe("opaque");
	});

	it("builds the task tree", () => {
		const t = parseFileTasks("2026-11-11.md", file);
		expect(t.map((x) => x.title)).toEqual(["[[test1]]", "test2", "test3", "test31", "test32"]);
		expect(t[1].comments).toHaveLength(1);
		expect(t[1].comments[0].text).toBe("ques es esto");
		expect(t[2].description).toEqual(["hola que tal"]);
		expect(t[2].subtasks.map((s) => s.title)).toEqual(["test31", "test32"]);
		expect(t[3].parent).toBe(t[2]);
		expect(t[3].description).toEqual(["hola que tal"]);
		expect(t[2].children.map((c) => c.kind)).toEqual(["desc", "task", "task", "opaque"]);
		expect(t[2].endLine).toBe(8);
	});

	it("ignores code fences and frontmatter", () => {
		const t = parseFileTasks("a.md", "---\nstatus: x\n---\n```\n- [ ] no\n```\n- [ ] yes");
		expect(t.map((x) => x.title)).toEqual(["yes"]);
	});
});

describe("recurrence", () => {
	it("parses rules", () => {
		expect(parseRecurrence("every day")).toMatchObject({ unit: "day", interval: 1 });
		expect(parseRecurrence("every 2 weeks")).toMatchObject({ unit: "week", interval: 2 });
		expect(parseRecurrence("every monday, friday")).toMatchObject({ weekdays: [1, 5] });
		expect(parseRecurrence("every day when done")?.whenDone).toBe(true);
		expect(parseRecurrence("nonsense")).toBeNull();
	});
	it("computes next occurrences", () => {
		expect(nextOccurrence("every day", "2026-11-11", "2026-11-11")).toBe("2026-11-12");
		expect(nextOccurrence("every day", "2026-11-01", "2026-11-11")).toBe("2026-11-12");
		expect(nextOccurrence("every monday", "2026-10-26", "2026-11-11")).toBe("2026-11-16");
		expect(nextOccurrence("every day", "2026-11-20", "2026-11-11")).toBe("2026-11-21");
		expect(nextOccurrence("every month", "2026-01-31", "2026-01-31")).toBe("2026-02-28");
		expect(nextOccurrence("every weekday", "2026-11-13", "2026-11-13")).toBe("2026-11-16");
	});
});

describe("natural language", () => {
	const now = new Date(2026, 10, 11, 10, 0, 0); // Wed 11 Nov 2026
	it("parses es/en dates", () => {
		expect(parseNatural("llamar mañana", now)).toMatchObject({ text: "llamar", due: "2026-11-12" });
		expect(parseNatural("call tomorrow at 5pm", now)).toMatchObject({ text: "call", due: "2026-11-12", time: "17:00", removed: ["tomorrow", "at 5pm"] });
		expect(parseNatural("reunión viernes 17:30", now)).toMatchObject({ text: "reunión", due: "2026-11-13", time: "17:30" });
		expect(parseNatural("pagar en 3 días", now)).toMatchObject({ text: "pagar", due: "2026-11-14" });
		expect(parseNatural("vuelo 15 dic", now)).toMatchObject({ text: "vuelo", due: "2026-12-15" });
		expect(parseNatural("cumple 2 ene", now)).toMatchObject({ due: "2027-01-02" });
		expect(parseNatural("regar cada lunes", now)).toMatchObject({ text: "regar", recurrence: "every monday", due: "2026-11-16" });
		expect(parseNatural("sin fecha", now).due).toBeUndefined();
	});
	it("parses de/fr/pt-BR dates", () => {
		expect(parseNatural("Anna morgen anrufen", now)).toMatchObject({ text: "Anna anrufen", due: "2026-11-12" });
		expect(parseNatural("zahlen in 3 Tagen", now)).toMatchObject({ text: "zahlen", due: "2026-11-14" });
		expect(parseNatural("Flug 15. Dez", now)).toMatchObject({ text: "Flug", due: "2026-12-15" });
		expect(parseNatural("jeden Montag gießen", now)).toMatchObject({ text: "gießen", recurrence: "every monday", due: "2026-11-16" });
		expect(parseNatural("übermorgen", now)).toMatchObject({ text: "", due: "2026-11-13" });
		expect(parseNatural("appeler Ana demain 17h30", now)).toMatchObject({ text: "appeler Ana", due: "2026-11-12", time: "17:30" });
		expect(parseNatural("vol 15 déc", now)).toMatchObject({ text: "vol", due: "2026-12-15" });
		expect(parseNatural("tous les lundis", now)).toMatchObject({ text: "", recurrence: "every monday", due: "2026-11-16" });
		expect(parseNatural("après-demain", now)).toMatchObject({ text: "", due: "2026-11-13" });
		expect(parseNatural("ligar amanhã", now)).toMatchObject({ text: "ligar", due: "2026-11-12" });
		expect(parseNatural("pagar em 3 dias", now)).toMatchObject({ text: "pagar", due: "2026-11-14" });
		expect(parseNatural("voo 15 dez", now)).toMatchObject({ text: "voo", due: "2026-12-15" });
		expect(parseNatural("toda segunda", now)).toMatchObject({ text: "", recurrence: "every monday", due: "2026-11-16" });
		expect(parseNatural("depois de amanhã", now)).toMatchObject({ text: "", due: "2026-11-13" });
	});
});

describe("project status", () => {
	it("reads the frontmatter status", () => {
		expect(parseFrontmatterStatus("---\nstatus: wip\n---\n# Tasks")).toBe("wip");
		expect(parseFrontmatterStatus("---\nstart: 2026-01-01\nstatus: 'Archived'  # old\n---\n")).toBe("archived");
		expect(parseFrontmatterStatus("---\nstatus: \"done\"\n---\n")).toBe("done");
		expect(parseFrontmatterStatus("# no frontmatter\nstatus: done")).toBeUndefined();
		expect(parseFrontmatterStatus("---\ntitle: x\n---\nstatus: done")).toBeUndefined();
	});
	it("treats done and archived as archived", () => {
		expect(["done", "archived", "archive"].every(isArchivedStatus)).toBe(true);
		expect(["wip", "todo", "inbox", undefined].some(isArchivedStatus)).toBe(false);
	});
});

describe("assignee token (👤 [[Member]], an Obdoist extension)", () => {
	it("reads wikilinks (alias, path, heading) and plain words", () => {
		expect(parseLine("- [ ] a 👤 [[Ana López]] 📅 2026-01-01")!.assignee).toBe("Ana López");
		expect(parseLine("- [ ] a 👤 [[Obdoist/members/Ana López.md|Ana]]")!.assignee).toBe("Ana López");
		expect(parseLine("- [ ] a 👤 [[Ana López#notes]] ⏫")!.assignee).toBe("Ana López");
		expect(parseLine("- [ ] a 👤 Carlos 🔺")!.assignee).toBe("Carlos");
		expect(parseLine("- [ ] a")!.assignee).toBeUndefined();
	});
	it("does not leak into the title, labels or other fields", () => {
		const p = parseLine("- [ ] ship it #work ⏰ 10:00 👤 [[Ana López]] ⏫ ⏳ 2026-11-12 📅 2026-11-20")!;
		expect(p.title).toBe("ship it");
		expect(p.labels).toEqual(["work"]);
		expect(p).toMatchObject({ time: "10:00", priority: 2, due: "2026-11-20", scheduled: "2026-11-12", assignee: "Ana López" });
	});
	it("is written right after the title (after ⏰ ⏱️), before the Tasks fields", () => {
		expect(patchLine("- [ ] x ⏳ 2026-11-12", { assignee: "Ana López" })).toBe("- [ ] x 👤 [[Ana López]] ⏳ 2026-11-12");
		expect(patchLine("- [ ] x ⏰ 10:00 ⏳ 2026-11-12", { assignee: "Ana" })).toBe("- [ ] x ⏰ 10:00 👤 [[Ana]] ⏳ 2026-11-12");
		expect(patchLine("- [ ] x ⏰ 10:00 ⏱️ 1h ⏳ 2026-11-12", { assignee: "Ana" })).toBe("- [ ] x ⏰ 10:00 ⏱️ 1h 👤 [[Ana]] ⏳ 2026-11-12");
		expect(patchLine("- [ ] x", { assignee: "Ana" })).toBe("- [ ] x 👤 [[Ana]]");
		// priority goes after it; time and duration added later go before it
		expect(patchLine("- [ ] x 👤 [[Ana]] ⏳ 2026-11-12", { priority: 2 })).toBe("- [ ] x 👤 [[Ana]] ⏫ ⏳ 2026-11-12");
		expect(patchLine("- [ ] x 👤 [[Ana]] ⏳ 2026-11-12", { time: "09:00", duration: 30 })).toBe("- [ ] x ⏰ 09:00 ⏱️ 30m 👤 [[Ana]] ⏳ 2026-11-12");
	});
	it("replaces, removes, and tolerates odd names", () => {
		expect(patchLine("- [ ] x 👤 [[Ana]] ⏳ 2026-11-12", { assignee: "Carlos Ruiz" })).toBe("- [ ] x 👤 [[Carlos Ruiz]] ⏳ 2026-11-12");
		expect(patchLine("- [ ] x 👤 [[Ana]] ⏳ 2026-11-12", { assignee: null })).toBe("- [ ] x ⏳ 2026-11-12");
		expect(patchLine("- [ ] x ⏳ 2026-11-12", { assignee: null })).toBe("- [ ] x ⏳ 2026-11-12");
		expect(patchLine("- [ ] x", { assignee: "Ana $& López" })).toBe("- [ ] x 👤 [[Ana $& López]]");
		expect(patchLine("- [ ] x", { assignee: "folder/Ana.md" })).toBe("- [ ] x 👤 [[Ana]]");
	});
});

describe("comment authors", () => {
	it("reads the author at the start of a comment and keeps the timestamp prefix", () => {
		const c = classifyChild("\t- 2026-11-11T10:00:00+01:00: 👤 [[Ana López]] vuelos reservados");
		expect(c).toMatchObject({ kind: "comment", ts: "2026-11-11T10:00:00+01:00", author: "Ana López", authorRaw: "Ana López", text: "vuelos reservados" });
		expect(classifyChild("\t- 2026-11-11: 👤 [[folder/Ana|A]] hola")).toMatchObject({ author: "Ana", authorRaw: "folder/Ana", text: "hola" });
	});
	it("leaves comments without an author as they were", () => {
		const c = classifyChild("\t- 2026-11-11T00:18:19+01:00: ques es esto");
		expect(c).toMatchObject({ kind: "comment", text: "ques es esto" });
		expect(c.author).toBeUndefined();
		// a 👤 later in the text is just text
		expect(classifyChild("\t- 2026-11-11: gracias 👤 [[Ana]]")).toMatchObject({ text: "gracias 👤 [[Ana]]" });
	});
	it("builds the task with author-bearing comments", () => {
		const t = parseFileTasks("a.md", "- [ ] t\n\t- 2026-11-11T10:00:00+01:00: 👤 [[Ana]] one\n\t- 2026-11-11T11:00:00+01:00: two");
		expect(t[0].comments.map((c) => [c.author ?? null, c.text])).toEqual([["Ana", "one"], [null, "two"]]);
	});
});


describe("parseFrontmatterParent", () => {
	const fm = (line: string) => `---\nstatus: wip\n${line}\n---\n# Tasks\n`;
	it("reads a wikilink, quoted or not, and a plain name", () => {
		expect(parseFrontmatterParent(fm('parent: "[[Web launch]]"'))).toBe("Web launch");
		expect(parseFrontmatterParent(fm("parent: [[Web launch]]"))).toBe("Web launch");
		expect(parseFrontmatterParent(fm("parent: Web launch"))).toBe("Web launch");
		expect(parseFrontmatterParent(fm("parent: 'Web launch'"))).toBe("Web launch");
	});
	it("drops alias, heading, folder, extension and trailing comments", () => {
		expect(parseFrontmatterParent(fm('parent: "[[Obdoist/projects/Web launch.md|the site]]"'))).toBe("Web launch");
		expect(parseFrontmatterParent(fm("parent: [[Web launch#Design]]"))).toBe("Web launch");
		expect(parseFrontmatterParent(fm("parent: Web launch # top level"))).toBe("Web launch");
	});
	it("is undefined without the property, when empty, or outside the frontmatter", () => {
		expect(parseFrontmatterParent("---\nstatus: wip\n---\n# Tasks\n")).toBeUndefined();
		expect(parseFrontmatterParent(fm("parent:"))).toBeUndefined();
		expect(parseFrontmatterParent("# Tasks\nparent: Nope\n")).toBeUndefined();
	});
});


describe("parseFrontmatterColor", () => {
	const fm = (line: string) => `---\nstatus: wip\n${line}\n---\n# Tasks\n`;
	it("reads the palette names, quoted or not, in any case", () => {
		for (const c of ["accent", "p1", "p2", "p3", "gray"]) expect(parseFrontmatterColor(fm(`color: ${c}`))).toBe(c);
		expect(parseFrontmatterColor(fm('color: "P1"'))).toBe("p1");
		expect(parseFrontmatterColor(fm("color: gray # muted"))).toBe("gray");
	});
	it("reads a quoted hex and the wider palette, and ignores an unquoted hash (it is a YAML comment)", () => {
		expect(parseFrontmatterColor(fm('color: "#E5527A"'))).toBe("#e5527a");
		expect(parseFrontmatterColor(fm("color: '#abc'"))).toBe("#aabbcc");
		expect(parseFrontmatterColor(fm('color: "#e5527a" # brand'))).toBe("#e5527a");
		expect(parseFrontmatterColor(fm("color: berry"))).toBe("berry");
		expect(parseFrontmatterColor(fm('color: "Berry"'))).toBe("berry");
		expect(parseFrontmatterColor(fm("color: #ff0000"))).toBeUndefined();
	});
	it("ignores anything outside the palette, an empty value, or a note without frontmatter", () => {
		expect(parseFrontmatterColor(fm("color: tomato"))).toBeUndefined();
		expect(parseFrontmatterColor(fm("color:"))).toBeUndefined();
		expect(parseFrontmatterColor("# Tasks\ncolor: p1\n")).toBeUndefined();
	});
});

describe("label colors", () => {
	it("keeps palette colours and drops the rest", () => {
		expect(cleanLabelColors({ work: "p1", home: "nope", "": "gray", later: "accent", pin: "#ABC", ink: "Berry" })).toEqual({
			work: "p1",
			later: "accent",
			pin: "#aabbcc",
			ink: "berry",
		});
		expect(cleanLabelColors(null)).toEqual({});
		expect(labelColor({ work: "p3", home: "tomato" }, "work")).toBe("p3");
		expect(labelColor({ home: "#ff0000" }, "home")).toBe("#ff0000");
		expect(labelColor({ home: "tomato" }, "home")).toBeUndefined();
		expect(labelColor(undefined, "work")).toBeUndefined();
	});
});

describe("reminders", () => {
	it("reads relative offsets, longest first, and leaves the title alone", () => {
		const p = parseLine("- [ ] Call 🔔 30m,1d ⏳ 2026-11-20")!;
		expect(p.title).toBe("Call");
		expect(p.reminders).toEqual([
			{ n: 1, unit: "d" },
			{ n: 30, unit: "m" },
		]);
		expect(parseLine("- [ ] x 🔔 0m")!.reminders).toEqual([{ n: 0, unit: "m" }]);
		expect(parseLine("- [ ] x")!.reminders).toEqual([]);
	});

	it("writes 🔔 with the other Obdoist tokens, ahead of the Tasks fields", () => {
		expect(patchLine("- [ ] x 📅 2026-01-02", { reminders: [{ n: 30, unit: "m" }, { n: 1, unit: "d" }] })).toBe("- [ ] x 🔔 1d,30m 📅 2026-01-02");
		expect(patchLine("- [ ] x ⏰ 10:00 👤 [[Ana]] ⏫ 📅 2026-01-02", { reminders: [{ n: 15, unit: "m" }] })).toBe(
			"- [ ] x ⏰ 10:00 👤 [[Ana]] 🔔 15m ⏫ 📅 2026-01-02",
		);
		expect(patchLine("- [ ] x 🔔 30m 📅 2026-01-02", { time: "10:00" })).toBe("- [ ] x ⏰ 10:00 🔔 30m 📅 2026-01-02");
		expect(patchLine("- [ ] x ⏰ 10:00 🔔 30m 📅 2026-01-02", { duration: 60 })).toBe("- [ ] x ⏰ 10:00 ⏱️ 1h 🔔 30m 📅 2026-01-02");
		expect(patchLine("- [ ] x 🔔 30m", { reminders: null })).toBe("- [ ] x");
	});

	it("keeps a piece of 🔔 it does not understand", () => {
		const line = "- [ ] x 🔔 1d,30m,2026-11-20T18:00 📅 2026-01-02";
		expect(patchLine(line, {})).toBe(line);
		expect(patchLine("- [ ] x 🔔 30m,2026-11-20T18:00", { reminders: [{ n: 1, unit: "d" }] })).toBe("- [ ] x 🔔 1d,2026-11-20T18:00");
		expect(patchLine("- [ ] x 🔔 30m,2026-11-20T18:00 📅 2026-01-02", { reminders: [] })).toBe("- [ ] x 🔔 2026-11-20T18:00 📅 2026-01-02");
		expect(patchLine("- [ ] x 🔔 30m,2026-11-20 18:00 📅 2026-01-02", { reminders: [{ n: 1, unit: "h" }] })).toBe("- [ ] x 🔔 1h,2026-11-20 18:00 📅 2026-01-02");
	});
});

describe("in progress", () => {
	it("reads `[/]` as started and still open", () => {
		const [a, b, c] = parseFileTasks("n.md", "- [/] going\n- [ ] todo\n- [x] done");
		expect(a).toMatchObject({ status: "/", inProgress: true, done: false, cancelled: false });
		expect(b.inProgress).toBe(false);
		expect(c.inProgress).toBe(false);
	});

	it("patchLine switches between started and not started without touching the rest", () => {
		const line = "- [ ] write ⏳ 2026-01-01 ⏫";
		const started = patchLine(line, { status: "/" });
		expect(started).toBe("- [/] write ⏳ 2026-01-01 ⏫");
		expect(patchLine(started, { status: " " })).toBe(line);
	});
});

describe("goal link", () => {
	it("reads a goal wikilink beside a numeric target, and neither leaks into the title", () => {
		const p = parseLine("- [ ] x #health 🧭 [[OBJ-03 - Rutina de salud sostenible]] 🎯 3 🔁 every week")!;
		expect(p).toMatchObject({
			title: "x",
			labels: ["health"],
			goal: "OBJ-03 - Rutina de salud sostenible",
			target: 3,
			recurrence: "every week",
		});
	});

	it("only 🧭 is a goal link; 🎯 with a wikilink is not", () => {
		expect(parseLine("- [ ] x 🎯 [[Note]]")!.goal).toBeUndefined();
		expect(parseLine("- [ ] x 🧭 [[Note]]")!.goal).toBe("Note");
	});

	it("writes the link before the count, and a date change keeps both", () => {
		const line = "- [ ] x 🎯 3 🔁 every week ⏳ 2026-11-16";
		const withGoal = patchLine(line, { goal: "OBJ-03 - Rutina" });
		expect(withGoal).toBe("- [ ] x 🧭 [[OBJ-03 - Rutina]] 🎯 3 🔁 every week ⏳ 2026-11-16");
		expect(patchLine("- [ ] x", { goal: "OBJ-03 - Rutina", target: 3 })).toBe("- [ ] x 🧭 [[OBJ-03 - Rutina]] 🎯 3");
		expect(patchLine(withGoal, { scheduled: "2026-11-18" })).toBe("- [ ] x 🧭 [[OBJ-03 - Rutina]] 🎯 3 🔁 every week ⏳ 2026-11-18");
		expect(patchLine(withGoal, { goal: null })).toBe(line);
		expect(patchLine(withGoal, { target: null })).toBe("- [ ] x 🧭 [[OBJ-03 - Rutina]] 🔁 every week ⏳ 2026-11-16");
	});
});
