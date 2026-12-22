import { describe, expect, it } from "vitest";
import { Freshness, MAX_WAIT_MS, SETTLE_MS, syncStateOf, type SyncState } from "../../src/connect/freshness";

describe("whether the notes have caught up", () => {
	const setup = () => {
		const w = { now: 1_000_000, sync: "synced" as SyncState };
		return { w, f: new Freshness(() => w.now, () => w.sync) };
	};

	it("waits a moment after opening, then for Sync, and not for ever", () => {
		const { w, f } = setup();
		expect(f.fresh()).toBe(false);
		w.now += SETTLE_MS;
		w.sync = "busy";
		expect(f.fresh()).toBe(false);
		w.now += MAX_WAIT_MS - 1;
		expect(f.fresh()).toBe(false);
		w.now += 1;
		expect(f.fresh()).toBe(true);
		w.sync = "synced";
		expect(f.fresh()).toBe(true);
		w.sync = "busy";
		expect(f.fresh(), "a new wait starts from zero").toBe(false);
	});

	it("waits again after coming back or after the device slept", () => {
		const { w, f } = setup();
		w.now += SETTLE_MS;
		expect(f.fresh()).toBe(true);
		f.wake();
		expect(f.fresh()).toBe(false);
		w.now += 60_000;
		f.tick();
		expect(f.fresh()).toBe(true);
		w.now += 3_600_000;
		f.tick();
		expect(f.fresh()).toBe(false);
	});

	it("reads Obsidian Sync, and takes anything it does not know as no Sync", () => {
		const app = (enabled: boolean, status: string, more: object = {}) => ({ internalPlugins: { getPluginById: () => ({ enabled, instance: { getStatus: () => status, ready: true, server: { isConnected: () => true }, ...more } }) } });
		expect(syncStateOf(app(true, "synced"))).toBe("synced");
		expect(syncStateOf(app(true, "synced", { ready: false }))).toBe("busy");
		expect(syncStateOf(app(true, "synced", { server: { isConnected: () => false } }))).toBe("busy");
		for (const s of ["syncing", "uninitialized", "error", "paused"]) expect(syncStateOf(app(true, s))).toBe("busy");
		expect(syncStateOf(app(true, "disconnected"))).toBe("none");
		expect(syncStateOf(app(false, "synced"))).toBe("none");
		for (const odd of [{}, null, { internalPlugins: { getPluginById: () => { throw new Error("x"); } } }]) expect(syncStateOf(odd)).toBe("none");
	});
});
