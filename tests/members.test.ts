import { describe, expect, it } from "vitest";
import { parseFileTasks } from "../src/codec";
import { DEFAULT_EMAIL_PROP, colorForInput, findMember, initials, isCssColor, matchesAssignee, memberColor, memberFromFile, memberKey, memberReferences, parseAvatar, sanitizeMemberName } from "../src/members";

const members = [
	memberFromFile("Obdoist/members/Ana López.md", "Ana López", { color: "#ff0000", email: "ana@x.org" }),
	memberFromFile("Obdoist/members/Carlos Ruiz.md", "Carlos Ruiz"),
	memberFromFile("Obdoist/members/Marta Vidal.md", "Marta Vidal", { name: "Marta V." }) // a legacy `name` property is ignored,
];

describe("members", () => {
	it("builds a member from a note and its frontmatter", () => {
		expect(members[0]).toEqual({ key: "ana lopez", name: "Ana López", note: "Ana López", path: "Obdoist/members/Ana López.md", color: "#ff0000", email: "ana@x.org", avatar: undefined });
		expect(members[1]).toMatchObject({ key: "carlos ruiz", name: "Carlos Ruiz", color: undefined });
		expect(members[2]).toMatchObject({ key: "marta vidal", name: "Marta Vidal", note: "Marta Vidal" });
	});
	it("matches links and names regardless of case, accents and folders", () => {
		expect(memberKey("[[x]]".slice(2, -2))).toBe("x");
		expect(memberKey("Obdoist/members/Ana López.md")).toBe("ana lopez");
		expect(findMember(members, "ANA LOPEZ")).toBe(members[0]);
		expect(findMember(members, "marta vidal")).toBe(members[2]);
		expect(findMember(members, "Marta V.")).toBeUndefined();
	});
	it("finds by prefix of the name or of any word, and by nothing else", () => {
		expect(findMember(members, "car")).toBe(members[1]);
		expect(findMember(members, "ruiz")).toBe(members[1]);
		expect(findMember(members, "vid")).toBe(members[2]);
		expect(findMember(members, "zzz")).toBeUndefined();
		expect(findMember(members, "  ")).toBeUndefined();
	});
	it("computes initials", () => {
		expect(initials("Ana López")).toBe("AL");
		expect(initials("Ana María López Díaz")).toBe("AD");
		expect(initials("carlos")).toBe("C");
		expect(initials("  ")).toBe("?");
	});
	it("uses a valid colour, else a stable derived one", () => {
		expect(memberColor(members[0])).toBe("#ff0000");
		const derived = memberColor(members[1]);
		expect(derived).toMatch(/^hsl\(\d+ 52% 42%\)$/);
		expect(memberColor(members[1])).toBe(derived);
		expect(memberColor({ key: "x", color: "javascript:alert(1)" })).toMatch(/^hsl\(/);
	});
	it("reads an avatar reference and rejects anything that is not an image link", () => {
		const m = memberFromFile("Obdoist/members/Ana López.md", "Ana López", { avatar: " [[avatars/ana.jpg]] " });
		expect(m.avatar).toBe("[[avatars/ana.jpg]]");
		expect(parseAvatar(m.avatar)).toEqual({ kind: "file", link: "avatars/ana.jpg" });
		expect(parseAvatar("https://cdn.example/a.jpg?x=1")).toEqual({ kind: "url", href: "https://cdn.example/a.jpg?x=1" });
		expect(parseAvatar("![[foto.png|Ana]]")).toEqual({ kind: "file", link: "foto.png" });
		expect(parseAvatar("Obdoist/members/avatars/ana.jpg")).toEqual({ kind: "file", link: "Obdoist/members/avatars/ana.jpg" });
		expect(memberFromFile("a.md", "A", { avatar: 1 }).avatar).toBeUndefined();
		expect(parseAvatar("javascript:alert(1)")).toBeUndefined();
		expect(parseAvatar("data:image/png;base64,aaaa")).toBeUndefined();
		expect(parseAvatar("[[broken")).toBeUndefined();
		expect(parseAvatar("  ")).toBeUndefined();
		expect(parseAvatar(undefined)).toBeUndefined();
	});
	it("sanitizes names", () => {
		expect(sanitizeMemberName(" Ana: López/Díaz? ")).toBe("Ana López Díaz");
		expect(sanitizeMemberName("[[x]]#^")).toBe("x");
	});
});


describe("member colours", () => {
	it("knows which values are plain CSS colours", () => {
		for (const c of ["#fff", "#e5484d", "rgb(10, 20, 30)", "hsl(120 50% 40%)", "hsla(0, 0%, 0%, .5)"]) expect(isCssColor(c)).toBe(true);
		for (const c of ["tomato", "", undefined, "url(x)", "#12", "p1"]) expect(isCssColor(c)).toBe(false);
	});
	it("gives the colour input a #rrggbb whatever the note holds", () => {
		expect(colorForInput("#E5484D")).toBe("#e5484d");
		expect(colorForInput("#abc")).toBe("#aabbcc");
		expect(colorForInput("#11223344")).toBe("#112233");
		expect(colorForInput("rgb(255, 0, 128)")).toBe("#ff0080");
		expect(colorForInput("hsl(0 100% 50%)")).toBe("#ff0000");
		expect(colorForInput("hsl(120, 100%, 25%)")).toBe("#008000");
		expect(colorForInput("tomato")).toBe("#808080");
		expect(colorForInput(undefined)).toBe("#808080");
		expect(colorForInput(memberColor({ key: "ana lopez", color: undefined }))).toMatch(/^#[0-9a-f]{6}$/);
	});
});

describe("memberReferences", () => {
	const tasks = parseFileTasks(
		"a.md",
		[
			"- [ ] one 👤 [[Ana López]]",
			"- [x] two 👤 [[members/Ana López.md|Ana]]",
			"- [ ] three 👤 [[Carlos Ruiz]]",
			"- [ ] four",
			"\t- [ ] sub 👤 [[ana lopez]]",
			"\t- 2026-11-01T10:00:00+01:00: 👤 [[Ana López]] a comment",
			"\t- 2026-11-02T10:00:00+01:00: 👤 [[Carlos Ruiz]] another",
		].join("\n"),
	);
	it("counts assigned, open and comments for one member only", () => {
		expect(memberReferences(tasks, "ana lopez")).toEqual({ assigned: 3, openAssigned: 2, comments: 1 });
		expect(memberReferences(tasks, "carlos ruiz")).toEqual({ assigned: 1, openAssigned: 1, comments: 1 });
		expect(memberReferences(tasks, "nadie")).toEqual({ assigned: 0, openAssigned: 0, comments: 0 });
	});
});

describe("the email property of a member note", () => {
	it("is `email` by default, and can be another property, matched ignoring case", () => {
		expect(memberFromFile("m/Ana.md", "Ana", { email: "ana@x.org", correo: "otra@x.org" }).email).toBe("ana@x.org");
		expect(memberFromFile("m/Ana.md", "Ana", { email: "ana@x.org", correo: "otra@x.org" }, "correo").email).toBe("otra@x.org");
		expect(memberFromFile("m/Ana.md", "Ana", { Correo: " otra@x.org " }, "correo").email).toBe("otra@x.org");
		expect(memberFromFile("m/Ana.md", "Ana", { email: "ana@x.org" }, "correo").email).toBeUndefined();
		expect(memberFromFile("m/Ana.md", "Ana", { email: "ana@x.org" }, "  ").email).toBe("ana@x.org");
		expect(DEFAULT_EMAIL_PROP).toBe("email");
	});
});

describe("matchesAssignee", () => {
	it("tells everyone, one member, me, me or nobody, and nobody apart", () => {
		const names = ["Ana López", "members/Carlos Ruiz.md", undefined];
		const pass = (wanted: string, me = "") => names.map((n) => matchesAssignee(n, wanted, me));
		expect(pass("")).toEqual([true, true, true]);
		expect(pass("carlos ruiz")).toEqual([false, true, false]);
		expect(pass("me", "ana lopez")).toEqual([true, false, false]);
		expect(pass("me+none", "ana lopez")).toEqual([true, false, true]);
		expect(pass("none")).toEqual([false, false, true]);
	});
	it("matches nobody as me while no member is me", () => {
		expect(matchesAssignee(undefined, "me")).toBe(false);
		expect(matchesAssignee("Ana López", "me")).toBe(false);
	});
});
