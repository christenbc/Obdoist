/**
 * Are the notes on this device as new as they can be? Right after Obsidian opens, or comes back to the front on a phone, they are
 * the ones from last time, and what the other devices did since is still coming in. Sending those tasks then would put the
 * calendars and the reminders back to how they were.
 */

/** After opening or coming back: time for Sync to connect, or for another sync tool to begin. */
export const SETTLE_MS = 20_000;
/** Sync that never finishes (offline, paused, an error) holds things up for this long and no more. */
export const MAX_WAIT_MS = 10 * 60_000;
/** A gap this long between two ticks of a one-minute timer: the device slept. */
const SLEPT_MS = 3 * 60_000;

/** `none`: this vault does not use Obsidian Sync, so nothing can be known. */
export type SyncState = "none" | "synced" | "busy";

export class Freshness {
	private woke: number;
	private waitingSince = 0;
	private lastTick: number;

	constructor(
		private now: () => number,
		private sync: () => SyncState,
	) {
		this.woke = now();
		this.lastTick = this.woke;
	}

	/** The app opened or came back. */
	wake(): void {
		this.woke = this.now();
		this.waitingSince = 0;
	}

	/** Called every minute. */
	tick(): void {
		const now = this.now();
		if (now - this.lastTick > SLEPT_MS) this.wake();
		this.lastTick = now;
	}

	fresh(): boolean {
		const now = this.now();
		if (now - this.woke < SETTLE_MS) return false;
		if (this.sync() !== "busy") {
			this.waitingSince = 0;
			return true;
		}
		this.waitingSince ||= now;
		return now - this.waitingSince >= MAX_WAIT_MS;
	}
}

interface SyncPlugin {
	enabled?: boolean;
	instance?: { getStatus?: () => string; ready?: boolean; server?: { isConnected?: () => boolean } | null };
}

/**
 * What Obsidian's own Sync says. It is not in the public API, so anything unexpected counts as not using Sync.
 * Its status is also "synced" before the first connection, hence the other two checks.
 */
export function syncStateOf(app: unknown): SyncState {
	try {
		const plugin = (app as { internalPlugins?: { getPluginById?: (id: string) => SyncPlugin | null } }).internalPlugins?.getPluginById?.("sync");
		if (!plugin?.enabled || typeof plugin.instance?.getStatus !== "function") return "none";
		const { instance } = plugin;
		const status = plugin.instance.getStatus();
		if (status === "disconnected") return "none"; // no remote vault was chosen
		return status === "synced" && instance.ready !== false && instance.server?.isConnected?.() !== false ? "synced" : "busy";
	} catch {
		return "none";
	}
}
