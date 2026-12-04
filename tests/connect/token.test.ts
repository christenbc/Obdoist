import { describe, expect, it } from "vitest";
import { armedUntil, connectHandoff, readConnectToken, storeConnectToken, withoutToken, type SecretStore } from "../../src/connect/token";

const VAULT = "11111111-1111-4111-8111-111111111111";

function store(): SecretStore & { writes: number; ids: string[] } {
	const kept = new Map<string, string>();
	const out = {
		writes: 0,
		ids: [] as string[],
		getSecret: (id: string) => kept.get(id) ?? null,
		setSecret: (id: string, secret: string) => {
			out.writes++;
			out.ids.push(id);
			kept.set(id, secret);
		},
	};
	return out;
}

describe("the Connect token", () => {
	it("stays on the device, per vault, and is written only when it changes", () => {
		const secrets = store();
		expect(readConnectToken(secrets, VAULT)).toBe("");
		storeConnectToken(secrets, VAULT, "");
		storeConnectToken(secrets, VAULT, "token");
		storeConnectToken(secrets, VAULT, "token");
		expect(readConnectToken(secrets, VAULT)).toBe("token");
		expect(readConnectToken(secrets, "22222222-2222-4222-8222-222222222222")).toBe("");
		storeConnectToken(secrets, VAULT, "");
		expect(readConnectToken(secrets, VAULT)).toBe("");
		expect(secrets.writes).toBe(2);
		// Obsidian takes lowercase letters, digits and dashes
		expect(secrets.ids.every((id) => /^[a-z0-9-]+$/.test(id))).toBe(true);
	});

	it("never reaches data.json", () => {
		expect(withoutToken({ accountToken: "token", vaultKey: VAULT })).toEqual({ vaultKey: VAULT });
	});

	it("accepts a connect link only after this vault asked, and only for this vault", () => {
		const token = "a".repeat(24);
		expect(connectHandoff({ token, vault: "Work" }, true, "Work")).toBe(token);
		expect(connectHandoff({ token, vault: "work" }, true, "Work")).toBe(token);
		expect(connectHandoff({ token }, true, "Work")).toBe(token);
		expect(connectHandoff({ token, vault: "Work" }, false, "Work")).toBeNull();
		expect(connectHandoff({ token, vault: "Other" }, true, "Work")).toBeNull();
		expect(connectHandoff({ token: "short", vault: "Work" }, true, "Work")).toBeNull();
	});

	it("keeps an open sign-in across a reload and drops one that has ended", () => {
		const now = 1_000_000;
		expect(armedUntil(String(now + 1), now)).toBe(now + 1);
		expect(armedUntil(String(now), now)).toBe(0);
		expect(armedUntil("nope", now)).toBe(0);
		expect(armedUntil("", now)).toBe(0);
		expect(armedUntil(null, now)).toBe(0);
	});
});
