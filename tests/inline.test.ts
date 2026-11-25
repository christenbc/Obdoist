import { describe, expect, it } from "vitest";
import { inlineParts, readHighlight, type InlinePart } from "../src/inline";

const text = (value: string): InlinePart => ({ kind: "text", text: value });
const strong = (...children: InlinePart[]): InlinePart => ({ kind: "strong", children });
const em = (...children: InlinePart[]): InlinePart => ({ kind: "em", children });
const strike = (...children: InlinePart[]): InlinePart => ({ kind: "strike", children });
const mark = (children: InlinePart[], color?: string): InlinePart => ({ kind: "mark", ...(color ? { color } : {}), children });
const both = (value: string): InlinePart => em(strong(text(value)));

describe("readHighlight", () => {
	it("leaves a plain highlight alone", () => {
		expect(readHighlight("Go for a run")).toEqual({ text: "Go for a run" });
		expect(readHighlight("")).toEqual({ text: "" });
	});

	it("reads a color emoji at the start and drops it from the text", () => {
		expect(readHighlight("🔴Go for a run")).toEqual({ color: "red", text: "Go for a run" });
		expect(readHighlight("🟥urgent")).toEqual({ color: "red", text: "urgent" });
		expect(readHighlight("🟠Follow up")).toEqual({ color: "orange", text: "Follow up" });
		expect(readHighlight("🟧later")).toEqual({ color: "orange", text: "later" });
		expect(readHighlight("🟡Remember this")).toEqual({ color: "yellow", text: "Remember this" });
		expect(readHighlight("🟨note")).toEqual({ color: "yellow", text: "note" });
		expect(readHighlight("🟢Completed")).toEqual({ color: "green", text: "Completed" });
		expect(readHighlight("🟩done")).toEqual({ color: "green", text: "done" });
		expect(readHighlight("🔵Reference")).toEqual({ color: "blue", text: "Reference" });
		expect(readHighlight("🟦src")).toEqual({ color: "blue", text: "src" });
		expect(readHighlight("🟣Idea")).toEqual({ color: "purple", text: "Idea" });
		expect(readHighlight("🟪maybe")).toEqual({ color: "purple", text: "maybe" });
	});

	it("keeps an emoji that is not the highlight color", () => {
		expect(readHighlight("see 🔴 later")).toEqual({ text: "see 🔴 later" });
		expect(readHighlight("❤️love")).toEqual({ text: "❤️love" });
	});
});

describe("inlineParts", () => {
	it("nests bold and italic, whichever marker is outside", () => {
		expect(inlineParts("***Go for a run***")).toEqual([both("Go for a run")]);
		expect(inlineParts("___Go for a run___")).toEqual([both("Go for a run")]);
		expect(inlineParts("**_Go for a run_**")).toEqual([strong(em(text("Go for a run")))]);
		expect(inlineParts("__*Go for a run*__")).toEqual([strong(em(text("Go for a run")))]);
		expect(inlineParts("*__Go for a run__*")).toEqual([em(strong(text("Go for a run")))]);
		expect(inlineParts("_**Go for a run**_")).toEqual([em(strong(text("Go for a run")))]);
		expect(inlineParts("Review ***the brief*** today")).toEqual([text("Review "), both("the brief"), text(" today")]);
	});

	it("keeps a single style, and a colored highlight", () => {
		expect(inlineParts("**bold** and *italic*")).toEqual([strong(text("bold")), text(" and "), em(text("italic"))]);
		expect(inlineParts("__bold__ and _italic_")).toEqual([strong(text("bold")), text(" and "), em(text("italic"))]);
		expect(inlineParts("~~gone~~ ==🔴urgent==")).toEqual([strike(text("gone")), text(" "), mark([text("urgent")], "red")]);
		expect(inlineParts("==🟡Remember==")).toEqual([mark([text("Remember")], "yellow")]);
	});

	it("nests strike, highlight, bold and italic in any order", () => {
		expect(inlineParts("~~**bold**~~")).toEqual([strike(strong(text("bold")))]);
		expect(inlineParts("**~~strike~~**")).toEqual([strong(strike(text("strike")))]);
		expect(inlineParts("~~*italic*~~")).toEqual([strike(em(text("italic")))]);
		expect(inlineParts("*~~strike~~*")).toEqual([em(strike(text("strike")))]);
		expect(inlineParts("==**bold**==")).toEqual([mark([strong(text("bold"))])]);
		expect(inlineParts("**==mark==**")).toEqual([strong(mark([text("mark")]))]);
		expect(inlineParts("==*italic*==")).toEqual([mark([em(text("italic"))])]);
		expect(inlineParts("*==highlight==*")).toEqual([em(mark([text("highlight")]))]);
		expect(inlineParts("==~~strike~~==")).toEqual([mark([strike(text("strike"))])]);
		expect(inlineParts("~~==mark==~~")).toEqual([strike(mark([text("mark")]))]);
		expect(inlineParts("==🔴**bold**==")).toEqual([mark([strong(text("bold"))], "red")]);
		expect(inlineParts("==🔴*Go for a run*==")).toEqual([mark([em(text("Go for a run"))], "red")]);
		expect(inlineParts("~~==🔴text==~~")).toEqual([strike(mark([text("text")], "red"))]);
		expect(inlineParts("==~~*both*~~==")).toEqual([mark([strike(em(text("both")))])]);
		expect(inlineParts("***~~gone~~***")).toEqual([em(strong(strike(text("gone"))))]);
		expect(inlineParts("==🔴***~~text~~***==")).toEqual([mark([em(strong(strike(text("text"))))], "red")]);
		expect(inlineParts("**bold *it* ~~no~~ ==hi==**")).toEqual([
			strong(text("bold "), em(text("it")), text(" "), strike(text("no")), text(" "), mark([text("hi")])),
		]);
		expect(inlineParts("==`code`==")).toEqual([mark([{ kind: "code", text: "code" }])]);
	});

	it("nests a style inside part of another", () => {
		expect(inlineParts("**bold *and* bold**")).toEqual([strong(text("bold "), em(text("and")), text(" bold"))]);
		expect(inlineParts("*italic **and** italic*")).toEqual([em(text("italic "), strong(text("and")), text(" italic"))]);
	});

	it("lets a link or a wikilink sit inside a style, and keeps code literal", () => {
		expect(inlineParts("**[[Design meeting notes]]**")).toEqual([strong({ kind: "wiki", target: "Design meeting notes", section: "", display: "Design meeting notes" })]);
		expect(inlineParts("==🔴[[Note]]==")).toEqual([mark([{ kind: "wiki", target: "Note", section: "", display: "Note" }], "red")]);
		expect(inlineParts("~~[see](https://example.com)~~")).toEqual([strike({ kind: "link", href: "https://example.com", children: [text("see")] })]);
		expect(inlineParts("[**bold**](https://example.com)")).toEqual([{ kind: "link", href: "https://example.com", children: [strong(text("bold"))] }]);
		expect(inlineParts("`**not bold**`")).toEqual([{ kind: "code", text: "**not bold**" }]);
		expect(inlineParts("Review the brief [[Design meeting notes]]")).toEqual([
			text("Review the brief "),
			{ kind: "wiki", target: "Design meeting notes", section: "", display: "Design meeting notes" },
		]);
	});

	it("leaves unmatched markers and words with underscores alone", () => {
		expect(inlineParts("snake_case and **no")).toEqual([text("snake_case and **no")]);
		expect(inlineParts("== spaced ==")).toEqual([text("== spaced ==")]);
		expect(inlineParts("a==b==c")).toEqual([text("a"), mark([text("b")]), text("c")]);
	});
});
