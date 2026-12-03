import { describe, expect, it } from "vitest";
import { resolveMe } from "../../src/connect/me";

const MEMBERS = [
	{ key: "ada", email: "Ada@Example.com" },
	{ key: "bea", email: "bea@example.com" },
	{ key: "carl" },
];

describe("Me with Obdoist Connect", () => {
	it("is the saved choice without an account", () => {
		expect(resolveMe("ada", "", MEMBERS)).toEqual({ me: "ada", source: "manual" });
	});

	it("is the note with the account's email, whatever the shared settings say", () => {
		expect(resolveMe("ada", "bea@example.com", MEMBERS)).toEqual({ me: "bea", source: "account" });
		expect(resolveMe("", " ada@example.com ", MEMBERS)).toEqual({ me: "ada", source: "account" });
		expect(resolveMe("work", "ada@example.com", [...MEMBERS, { key: "work", email: "ada@example.com" }])).toEqual({ me: "work", source: "account" });
	});

	it("is nobody when the saved choice has someone else's address", () => {
		expect(resolveMe("ada", "new@example.com", MEMBERS)).toEqual({ me: "", source: "unmatched" });
	});

	it("keeps a saved choice that has no address to compare", () => {
		expect(resolveMe("carl", "new@example.com", MEMBERS)).toEqual({ me: "carl", source: "manual" });
		expect(resolveMe("ada", "bea@example.com", [])).toEqual({ me: "ada", source: "manual" });
	});
});
