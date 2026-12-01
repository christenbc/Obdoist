import { describe, expect, it } from "vitest";
import { uploadErrorText } from "../../src/connect/errorText";
import { BACKOFF_FIRST_MS, BACKOFF_MAX_MS, backoffMs, errorCode, errorOf, headerOf, parseRetryAfter, UploadGate, verdictFor } from "../../src/connect/uploadPolicy";

describe("what a status means", () => {
	it("tells a good answer, a wait and a stop apart", () => {
		expect(verdictFor({ status: 204 })).toBe("ok");
		expect(verdictFor({ status: 200 })).toBe("ok");
		for (const status of [0, 400, 413, 429, 500, 502, 503]) expect(verdictFor({ status }), String(status)).toBe("retry");
		for (const status of [401, 402]) expect(verdictFor({ status }), String(status)).toBe("blocked");
		expect(verdictFor({ status: 422, error: "vaultLimit" })).toBe("blocked");
		expect(verdictFor({ status: 422, error: "other" })).toBe("retry");
	});

	it("stores the reason for a vault limit and the status for anything else", () => {
		expect(errorCode({ status: 422, error: "vaultLimit" })).toBe("vaultLimit");
		expect(errorCode({ status: 429 })).toBe("429");
		expect(errorCode({ status: 0 })).toBe("0");
	});
});

describe("the wait", () => {
	it("doubles from thirty seconds up to fifteen minutes", () => {
		expect([1, 2, 3, 4, 5, 6, 7, 20].map((n) => backoffMs(n))).toEqual([30_000, 60_000, 120_000, 240_000, 480_000, BACKOFF_MAX_MS, BACKOFF_MAX_MS, BACKOFF_MAX_MS]);
		expect(BACKOFF_FIRST_MS).toBe(30_000);
	});

	it("is never shorter than the server asked, and an absurd ask is cut to an hour", () => {
		expect(backoffMs(1, 120)).toBe(120_000);
		expect(backoffMs(6, 10)).toBe(BACKOFF_MAX_MS);
		expect(backoffMs(1, 999_999)).toBe(3_600_000);
		expect(backoffMs(1, 0)).toBe(30_000);
		expect(backoffMs(1, Number.NaN)).toBe(30_000);
	});

	it("reads whole seconds and nothing else from Retry-After", () => {
		expect(parseRetryAfter("45")).toBe(45);
		expect(parseRetryAfter(" 7 ")).toBe(7);
		expect(parseRetryAfter("Wed, 21 Oct 2026 07:28:00 GMT")).toBeUndefined();
		expect(parseRetryAfter("-3")).toBeUndefined();
		expect(parseRetryAfter(undefined)).toBeUndefined();
	});

	it("finds a header whatever its case, and an error code in a body", () => {
		expect(headerOf({ "Retry-After": "9" }, "retry-after")).toBe("9");
		expect(headerOf({ "retry-after": "9" }, "Retry-After")).toBe("9");
		expect(headerOf(undefined, "retry-after")).toBeUndefined();
		expect(errorOf({ error: "vaultLimit", limit: 10 })).toBe("vaultLimit");
		expect(errorOf({ error: 4 })).toBeUndefined();
		expect(errorOf(null)).toBeUndefined();
	});
});

describe("UploadGate", () => {
	const gate = () => {
		const clock = { t: 1_000_000 };
		return { clock, gate: new UploadGate(() => clock.t) };
	};

	it("lets the first request through and waits out each failure", () => {
		const { clock, gate: g } = gate();
		expect(g.allowed("tok")).toBe(true);
		expect(g.record({ status: 500 })).toBe("retry");
		expect(g.allowed("tok")).toBe(false);
		expect(g.waitMs()).toBe(30_000);
		clock.t += 30_000;
		expect(g.allowed("tok")).toBe(true);
		g.record({ status: 500 });
		expect(g.waitMs(), "the second failure in a row waits twice as long").toBe(60_000);
		clock.t += 60_000;
		expect(g.allowed("tok")).toBe(true);
		expect(g.record({ status: 204 })).toBe("ok");
		g.record({ status: 500 });
		expect(g.waitMs(), "a good answer starts the count over").toBe(30_000);
	});

	it("honours Retry-After when it is longer than the backoff", () => {
		const { gate: g } = gate();
		g.allowed("tok");
		g.record({ status: 429, retryAfterSec: 240 });
		expect(g.waitMs()).toBe(240_000);
	});

	it("stops on 401, 402 and a vault limit, and only a forced run or a new token lifts it", () => {
		for (const outcome of [{ status: 401 }, { status: 402 }, { status: 422, error: "vaultLimit" }]) {
			const { clock, gate: g } = gate();
			g.allowed("tok");
			expect(g.record(outcome)).toBe("blocked");
			expect(g.isBlocked("tok")).toBe(true);
			clock.t += 24 * 3_600_000;
			expect(g.allowed("tok"), "a day later it is still blocked").toBe(false);
			expect(g.allowed("tok", true), "a forced run").toBe(true);
			g.record(outcome);
			expect(g.isBlocked("tok2"), "another account is not the one that was refused").toBe(false);
			expect(g.allowed("tok2"), "a new sign-in").toBe(true);
		}
	});
});

describe("the line the settings show", () => {
	it("explains a limit, a pause and a slow-down, and falls back to the status", () => {
		expect(uploadErrorText("vaultLimit", "connect.failed")).toContain("limit");
		expect(uploadErrorText("402", "connect.failed")).toContain("402");
		expect(uploadErrorText("429", "cal.sync.failed")).toContain("429");
		expect(uploadErrorText("500", "connect.failed")).toContain("500");
		expect(uploadErrorText("network", "connect.failed")).toContain("network");
	});
});
