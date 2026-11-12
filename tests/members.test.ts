import { describe, expect, it } from "vitest";
import { findMember, initials, memberColor, memberFromFile, memberKey, parseAvatar, sanitizeMemberName } from "../src/members";

const members = [
	memberFromFile("Obdoist/members/Ana López.md", "Ana López", { name: "Ana López", color: "#ff0000", email: "ana@x.org" }),
	memberFromFile("Obdoist/members/Carlos Ruiz.md", "Carlos Ruiz"),
	memberFromFile("Obdoist/members/Marta Vidal.md", "Marta Vidal", { name: "Marta V." }),
];

describe("members", () => {
	it("builds a member from a note and its frontmatter", () => {
		expect(members[0]).toEqual({ key: "ana lopez", name: "Ana López", note: "Ana López", path: "Obdoist/members/Ana López.md", color: "#ff0000", email: "ana@x.org", avatar: undefined });
		expect(members[1]).toMatchObject({ key: "carlos ruiz", name: "Carlos Ruiz", color: undefined });
		expect(members[2]).toMatchObject({ key: "marta vidal", name: "Marta V.", note: "Marta Vidal" });
	});
	it("matches links and names regardless of case, accents and folders", () => {
		expect(memberKey("[[x]]".slice(2, -2))).toBe("x");
		expect(memberKey("Obdoist/members/Ana López.md")).toBe("ana lopez");
		expect(findMember(members, "ANA LOPEZ")).toBe(members[0]);
		expect(findMember(members, "marta vidal")).toBe(members[2]);
		expect(findMember(members, "Marta V.")).toBe(members[2]);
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
