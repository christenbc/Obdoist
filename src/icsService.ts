import { feedRequestUrl, looksLikeIcs, parseIcs, type CalendarFeed, type ExtEvent } from "./ics";

export interface FeedCache {
	/** Hash of the URL the text came from. A feed with another URL does not use it. The URL itself is not stored. */
	urlKey?: string;
	fetchedAt: number;
	text: string;
	/** Older cache files stored the URL. Read once, then rewritten as `urlKey`. */
	url?: string;
}

/** Tells two feed URLs apart without writing the URL into the cache file. */
export function feedUrlKey(url: string): string {
	let a = 0x811c9dc5;
	let b = 0x811c9dc5 ^ url.length;
	for (let i = 0; i < url.length; i++) {
		const c = url.charCodeAt(i);
		a = Math.imul(a ^ c, 0x01000193);
		b = Math.imul(b ^ (c << 1), 0x01000193);
	}
	return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`;
}

function keyOf(entry: FeedCache): string {
	return entry.urlKey || (entry.url ? feedUrlKey(entry.url) : "");
}

function cacheWithoutUrls(cache: CacheMap): CacheMap {
	const out: CacheMap = {};
	for (const [id, entry] of Object.entries(cache)) {
		out[id] = { urlKey: keyOf(entry), fetchedAt: entry.fetchedAt, text: entry.text };
	}
	return out;
}

export type CacheMap = Record<string, FeedCache>;

export interface IcsDeps {
	feeds(): CalendarFeed[];
	/** The URL of a feed: from `data.json` or from the device's secret storage. Empty when unknown. */
	urlOf(feed: CalendarFeed): string;
	fetchText(url: string): Promise<{ status: number; text: string }>;
	now(): number;
	tz(): string;
	load(): Promise<CacheMap>;
	save(cache: CacheMap): Promise<void>;
}

/** How long a download is trusted while Obsidian stays open, and the wait after a failed one. */
export const TTL_MS = 15 * 60_000;
export const RETRY_MS = 60_000;

/**
 * Read-only external calendars. Downloads happen only for feeds the user added, no more often
 * than every 15 minutes. A feed that cannot be reached keeps showing its last download.
 */
export class IcsService {
	private cache: CacheMap = {};
	private attempted = new Map<string, number>();
	private errors = new Map<string, string>();
	private parsed = new Map<string, { key: string; events: ExtEvent[] }>();
	private loaded = false;
	private inflight: Promise<boolean> | null = null;

	constructor(private deps: IcsDeps) {}

	async init(): Promise<void> {
		if (this.loaded) return;
		this.loaded = true;
		try {
			const saved = await this.deps.load();
			if (saved && typeof saved === "object") {
				this.cache = cacheWithoutUrls(saved);
				if (Object.values(saved).some((entry) => entry?.url)) await this.deps.save(this.cache);
			}
		} catch {
			this.cache = {};
		}
	}

	private active(): CalendarFeed[] {
		return this.deps.feeds().filter((f) => f.enabled);
	}

	/** Error text of the last failed download of a feed. Absent when the last one worked. */
	errorOf(feedId: string): string | undefined {
		return this.errors.get(feedId);
	}

	/** Events of every enabled feed from the last download, for `[from, to]`. Synchronous: it never fetches. */
	eventsBetween(from: string, to: string): ExtEvent[] {
		const tz = this.deps.tz();
		const out: ExtEvent[] = [];
		for (const feed of this.active()) {
			const entry = this.cache[feed.id];
			if (!entry || keyOf(entry) !== feedUrlKey(this.deps.urlOf(feed))) continue;
			const key = `${entry.fetchedAt}|${from}|${to}|${tz}`;
			const memo = this.parsed.get(feed.id);
			if (memo?.key === key) {
				out.push(...memo.events);
				continue;
			}
			const events = parseIcs(entry.text, { feedId: feed.id, from, to, tz });
			this.parsed.set(feed.id, { key, events });
			out.push(...events);
		}
		return out;
	}

	private due(feed: CalendarFeed, force: boolean): boolean {
		const url = this.deps.urlOf(feed);
		if (!url || !feedRequestUrl(url)) return false;
		const now = this.deps.now();
		if (!force) {
			const tried = this.attempted.get(feed.id);
			if (tried !== undefined && now - tried < RETRY_MS) return false;
		}
		const entry = this.cache[feed.id];
		if (!entry || keyOf(entry) !== feedUrlKey(url)) return true;
		return force || now - entry.fetchedAt >= TTL_MS;
	}

	/**
	 * Download the feeds whose copy is older than the TTL. Resolves to whether anything new arrived,
	 * so a view knows to draw again. Calls overlap safely: a second call waits for the first.
	 */
	refresh(force = false): Promise<boolean> {
		if (this.inflight) return this.inflight;
		this.inflight = this.run(force).finally(() => {
			this.inflight = null;
		});
		return this.inflight;
	}

	private async run(force: boolean): Promise<boolean> {
		await this.init();
		const feeds = this.active().filter((f) => this.due(f, force));
		let changed = this.prune();
		await Promise.all(
			feeds.map(async (feed) => {
				const url = this.deps.urlOf(feed);
				const target = feedRequestUrl(url);
				if (!target) return;
				this.attempted.set(feed.id, this.deps.now());
				try {
					const res = await this.deps.fetchText(target);
					if (res.status < 200 || res.status >= 300) throw new Error(String(res.status));
					if (!looksLikeIcs(res.text)) throw new Error("not-ics");
					const prev = this.cache[feed.id];
					const urlKey = feedUrlKey(url);
					this.cache[feed.id] = { urlKey, fetchedAt: this.deps.now(), text: res.text };
					this.errors.delete(feed.id);
					if (prev?.text !== res.text || keyOf(prev) !== urlKey) changed = true;
				} catch (e) {
					this.errors.set(feed.id, e instanceof Error ? e.message : "network");
				}
			}),
		);
		if (changed) {
			try {
				await this.deps.save(cacheWithoutUrls(this.cache));
			} catch {
				/* the cache is an optimisation */
			}
		}
		return changed;
	}

	/** Forget downloads of feeds the user removed. */
	private prune(): boolean {
		const ids = new Set(this.deps.feeds().map((f) => f.id));
		let changed = false;
		for (const id of Object.keys(this.cache)) {
			if (!ids.has(id)) {
				delete this.cache[id];
				this.parsed.delete(id);
				this.errors.delete(id);
				changed = true;
			}
		}
		return changed;
	}
}
