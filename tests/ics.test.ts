import { describe, expect, it } from "vitest";
import { cleanFeeds, feedRequestUrl, feedSecretId, looksLikeIcs, parseIcs, shiftDay, type CalendarFeed } from "../src/ics";
import { packLanes } from "../src/extlayout";
import { feedUrlKey, IcsService, RETRY_MS, TTL_MS, type CacheMap } from "../src/icsService";

const MADRID = `BEGIN:VTIMEZONE
TZID:Europe/Madrid
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
TZNAME:CEST
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
TZNAME:CET
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
END:VTIMEZONE`;

// Outlook names its zones the Windows way and ships the definition with the file
const WEUROPE = `BEGIN:VTIMEZONE
TZID:W. Europe Standard Time
BEGIN:STANDARD
DTSTART:16011028T030000
RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:16010325T020000
RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
END:DAYLIGHT
END:VTIMEZONE`;

const cal = (...parts: string[]) => `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//test//EN\n${parts.join("\n")}\nEND:VCALENDAR`;
const vevent = (...lines: string[]) => `BEGIN:VEVENT\n${lines.join("\n")}\nEND:VEVENT`;
const opts = (from: string, to: string, tz = "Europe/Madrid") => ({ feedId: "f", from, to, tz });

describe("parseIcs", () => {
	it("reads a Google event with a VTIMEZONE in the display zone", () => {
		const text = cal(MADRID, vevent("UID:g1", "DTSTART;TZID=Europe/Madrid:20260325T090000", "DTEND;TZID=Europe/Madrid:20260325T103000", "SUMMARY:Standup", "LOCATION:Sala 2"));
		const [e] = parseIcs(text, opts("2026-03-23", "2026-03-29"));
		expect(e).toMatchObject({ title: "Standup", date: "2026-03-25", allDay: false, start: 9 * 60, end: 10 * 60 + 30, location: "Sala 2" });
	});

	it("converts an Outlook event (Windows zone name with its VTIMEZONE) to the display zone", () => {
		const text = cal(WEUROPE, vevent("UID:o1", "DTSTART;TZID=W. Europe Standard Time:20260715T140000", "DTEND;TZID=W. Europe Standard Time:20260715T150000", "SUMMARY:Review"));
		expect(parseIcs(text, opts("2026-07-15", "2026-07-15"))[0]).toMatchObject({ start: 14 * 60, end: 15 * 60 });
		// the same moment shown in London: one hour earlier
		expect(parseIcs(text, opts("2026-07-15", "2026-07-15", "Europe/London"))[0]).toMatchObject({ start: 13 * 60, end: 14 * 60 });
	});

	it("resolves an IANA TZID that has no VTIMEZONE", () => {
		const text = cal(vevent("UID:n1", "DTSTART;TZID=America/New_York:20260115T090000", "DTEND;TZID=America/New_York:20260115T100000", "SUMMARY:NY"));
		expect(parseIcs(text, opts("2026-01-15", "2026-01-15"))[0]).toMatchObject({ date: "2026-01-15", start: 15 * 60, end: 16 * 60 });
	});

	it("shows a UTC event in the display zone", () => {
		const text = cal(vevent("UID:u1", "DTSTART:20260401T120000Z", "DTEND:20260401T130000Z", "SUMMARY:Utc"));
		expect(parseIcs(text, opts("2026-04-01", "2026-04-01"))[0]).toMatchObject({ start: 14 * 60, end: 15 * 60 });
		expect(parseIcs(text, opts("2026-04-01", "2026-04-01", "UTC"))[0]).toMatchObject({ start: 12 * 60, end: 13 * 60 });
	});

	it("keeps a floating time as written", () => {
		const text = cal(vevent("UID:f1", "DTSTART:20260401T080000", "DTEND:20260401T090000", "SUMMARY:Floating"));
		expect(parseIcs(text, opts("2026-04-01", "2026-04-01", "Asia/Tokyo"))[0]).toMatchObject({ start: 8 * 60, end: 9 * 60 });
	});

	it("expands RRULE, drops EXDATE and applies a moved occurrence", () => {
		const text = cal(
			MADRID,
			vevent("UID:r1", "DTSTART;TZID=Europe/Madrid:20260325T090000", "DTEND;TZID=Europe/Madrid:20260325T100000", "RRULE:FREQ=DAILY;COUNT=6", "EXDATE;TZID=Europe/Madrid:20260327T090000", "SUMMARY:Daily"),
			vevent("UID:r1", "RECURRENCE-ID;TZID=Europe/Madrid:20260326T090000", "DTSTART;TZID=Europe/Madrid:20260326T150000", "DTEND;TZID=Europe/Madrid:20260326T160000", "SUMMARY:Daily (moved)"),
		);
		const got = parseIcs(text, opts("2026-03-24", "2026-04-05")).map((e) => `${e.date} ${e.start / 60} ${e.title}`);
		expect(got).toEqual(["2026-03-25 9 Daily", "2026-03-26 15 Daily (moved)", "2026-03-28 9 Daily", "2026-03-29 9 Daily", "2026-03-30 9 Daily"]);
	});

	it("keeps the local clock across the spring-forward change", () => {
		const text = cal(MADRID, vevent("UID:d1", "DTSTART;TZID=Europe/Madrid:20260323T090000", "DTEND;TZID=Europe/Madrid:20260323T100000", "RRULE:FREQ=WEEKLY;COUNT=3", "SUMMARY:Weekly"));
		const madrid = parseIcs(text, opts("2026-03-20", "2026-04-10")).map((e) => `${e.date}@${e.start / 60}`);
		expect(madrid).toEqual(["2026-03-23@9", "2026-03-30@9", "2026-04-06@9"]);
		// seen from a zone that does not change, the instant moves by an hour after 29 March
		const utc = parseIcs(text, opts("2026-03-20", "2026-04-10", "UTC")).map((e) => `${e.date}@${e.start / 60}`);
		expect(utc).toEqual(["2026-03-23@8", "2026-03-30@7", "2026-04-06@7"]);
	});

	it("handles the fall-back change as well", () => {
		const text = cal(MADRID, vevent("UID:d2", "DTSTART;TZID=Europe/Madrid:20261019T090000", "DTEND;TZID=Europe/Madrid:20261019T100000", "RRULE:FREQ=WEEKLY;COUNT=2", "SUMMARY:Weekly"));
		const utc = parseIcs(text, opts("2026-10-01", "2026-11-30", "UTC")).map((e) => `${e.date}@${e.start / 60}`);
		expect(utc).toEqual(["2026-10-19@7", "2026-10-26@8"]);
	});

	it("gives all-day events one slice per day, with DTEND exclusive", () => {
		const text = cal(vevent("UID:a1", "DTSTART;VALUE=DATE:20260401", "DTEND;VALUE=DATE:20260404", "SUMMARY:Trip"), vevent("UID:a2", "DTSTART;VALUE=DATE:20260402", "SUMMARY:Holiday"));
		const got = parseIcs(text, opts("2026-04-01", "2026-04-10"));
		expect(got.filter((e) => e.title === "Trip").map((e) => e.date)).toEqual(["2026-04-01", "2026-04-02", "2026-04-03"]);
		expect(got.filter((e) => e.title === "Holiday").map((e) => e.date)).toEqual(["2026-04-02"]);
		expect(got.every((e) => e.allDay && e.start === 0 && e.end === 1440)).toBe(true);
	});

	it("splits an event that crosses midnight and clips it to the window", () => {
		const text = cal(MADRID, vevent("UID:m1", "DTSTART;TZID=Europe/Madrid:20260410T220000", "DTEND;TZID=Europe/Madrid:20260411T020000", "SUMMARY:Night"));
		const got = parseIcs(text, opts("2026-04-10", "2026-04-11"));
		expect(got.map((e) => [e.date, e.start, e.end])).toEqual([
			["2026-04-10", 22 * 60, 1440],
			["2026-04-11", 0, 120],
		]);
		expect(parseIcs(text, opts("2026-04-11", "2026-04-11")).map((e) => e.date)).toEqual(["2026-04-11"]);
	});

	it("leaves out cancelled events and events outside the window", () => {
		const text = cal(
			vevent("UID:c1", "DTSTART:20260401T100000Z", "DTEND:20260401T110000Z", "STATUS:CANCELLED", "SUMMARY:Gone"),
			vevent("UID:c2", "DTSTART:20260601T100000Z", "DTEND:20260601T110000Z", "SUMMARY:Later"),
		);
		expect(parseIcs(text, opts("2026-04-01", "2026-04-30"))).toEqual([]);
	});

	it("shows an exception whose series is not in the file", () => {
		const text = cal(vevent("UID:x1", "RECURRENCE-ID:20260401T100000Z", "DTSTART:20260401T120000Z", "DTEND:20260401T130000Z", "SUMMARY:Lonely"));
		expect(parseIcs(text, opts("2026-04-01", "2026-04-01", "UTC"))[0]).toMatchObject({ title: "Lonely", start: 12 * 60 });
	});

	it("does not loop on an endless rule and stays inside the window", () => {
		const text = cal(vevent("UID:e1", "DTSTART:20150101T100000Z", "DTEND:20150101T110000Z", "RRULE:FREQ=DAILY", "SUMMARY:Forever"));
		const got = parseIcs(text, opts("2026-04-01", "2026-04-03", "UTC"));
		expect(got.map((e) => e.date)).toEqual(["2026-04-01", "2026-04-02", "2026-04-03"]);
	});

	it("returns nothing for text that is not a calendar", () => {
		expect(parseIcs("<html>login</html>", opts("2026-04-01", "2026-04-30"))).toEqual([]);
		expect(parseIcs("", opts("2026-04-01", "2026-04-30"))).toEqual([]);
	});

	it("does not let one feed's zone definition leak into the next parse", () => {
		const a = cal(`BEGIN:VTIMEZONE\nTZID:Custom\nBEGIN:STANDARD\nDTSTART:19700101T000000\nTZOFFSETFROM:+0300\nTZOFFSETTO:+0300\nEND:STANDARD\nEND:VTIMEZONE`, vevent("UID:z1", "DTSTART;TZID=Custom:20260401T120000", "DTEND;TZID=Custom:20260401T130000", "SUMMARY:A"));
		const b = cal(`BEGIN:VTIMEZONE\nTZID:Custom\nBEGIN:STANDARD\nDTSTART:19700101T000000\nTZOFFSETFROM:+0500\nTZOFFSETTO:+0500\nEND:STANDARD\nEND:VTIMEZONE`, vevent("UID:z2", "DTSTART;TZID=Custom:20260401T120000", "DTEND;TZID=Custom:20260401T130000", "SUMMARY:B"));
		expect(parseIcs(a, opts("2026-04-01", "2026-04-01", "UTC"))[0].start).toBe(9 * 60);
		expect(parseIcs(b, opts("2026-04-01", "2026-04-01", "UTC"))[0].start).toBe(7 * 60);
	});
});

describe("helpers", () => {
	it("shifts a day without a time zone", () => {
		expect(shiftDay("2026-03-31", 1)).toBe("2026-04-01");
		expect(shiftDay("2026-01-01", -1)).toBe("2025-12-31");
	});

	it("turns webcal into https and refuses other schemes", () => {
		expect(feedRequestUrl("webcal://p01-caldav.icloud.com/x.ics")).toBe("https://p01-caldav.icloud.com/x.ics");
		expect(feedRequestUrl(" https://calendar.google.com/a.ics ")).toBe("https://calendar.google.com/a.ics");
		expect(feedRequestUrl("file:///etc/passwd")).toBeNull();
		expect(feedRequestUrl("javascript:alert(1)")).toBeNull();
		expect(feedRequestUrl("")).toBeNull();
		expect(looksLikeIcs("BEGIN:VCALENDAR\n")).toBe(true);
		expect(looksLikeIcs("<html>")).toBe(false);
	});

	it("cleans saved feeds", () => {
		const got = cleanFeeds([{ id: "a", name: "A", url: "https://x/a.ics", color: "red", enabled: false }, { id: "a", name: "dup" }, { name: "no id" }, null, { id: "b", name: 5, url: 3, secret: true }]);
		expect(got).toHaveLength(2);
		expect(got[0]).toMatchObject({ id: "a", enabled: false });
		expect(got[0].color).toMatch(/^#[0-9a-f]{6}$/i);
		expect(got[1]).toMatchObject({ id: "b", name: "", url: "", enabled: true, secret: true });
		expect(cleanFeeds("nope")).toEqual([]);
		expect(feedSecretId("AB_12-x")).toBe("obdoist-feed-ab12-x");
	});

	it("packs overlapping blocks side by side", () => {
		const got = packLanes([
			{ start: 60, end: 120, n: "a" },
			{ start: 90, end: 150, n: "b" },
			{ start: 200, end: 230, n: "c" },
		]);
		expect(got.map((p) => [p.n, p.lane, p.lanes])).toEqual([
			["a", 0, 2],
			["b", 1, 2],
			["c", 0, 1],
		]);
	});
});

describe("IcsService", () => {
	const feed: CalendarFeed = { id: "f1", name: "Work", url: "https://example.com/w.ics", color: "#112233", enabled: true };
	const body = (title: string) => cal(vevent("UID:s1", "DTSTART:20260401T100000Z", "DTEND:20260401T110000Z", `SUMMARY:${title}`));

	function setup(over: { feeds?: CalendarFeed[]; cache?: CacheMap } = {}) {
		const state = { now: 1_000_000, feeds: over.feeds ?? [feed], responses: [] as Array<{ status: number; text: string } | Error>, calls: [] as string[], saved: undefined as CacheMap | undefined };
		const svc = new IcsService({
			feeds: () => state.feeds,
			urlOf: (f) => f.url,
			fetchText: async (url) => {
				state.calls.push(url);
				const next = state.responses.shift() ?? { status: 200, text: body("default") };
				if (next instanceof Error) throw next;
				return next;
			},
			now: () => state.now,
			tz: () => "UTC",
			load: async () => over.cache ?? {},
			save: async (c) => {
				state.saved = JSON.parse(JSON.stringify(c));
			},
		});
		return { state, svc };
	}
	const titles = (svc: IcsService) => svc.eventsBetween("2026-04-01", "2026-04-01").map((e) => e.title);

	it("downloads once, shows the events and keeps a copy", async () => {
		const { state, svc } = setup();
		state.responses.push({ status: 200, text: body("First") });
		expect(titles(svc)).toEqual([]);
		expect(await svc.refresh()).toBe(true);
		expect(titles(svc)).toEqual(["First"]);
		expect(state.saved?.f1.urlKey).toBe(feedUrlKey(feed.url));
		expect(JSON.stringify(state.saved)).not.toContain(feed.url);
		expect(await svc.refresh()).toBe(false);
		expect(state.calls).toEqual(["https://example.com/w.ics"]);
	});

	it("fetches again only after the TTL", async () => {
		const { state, svc } = setup();
		state.responses.push({ status: 200, text: body("v1") }, { status: 200, text: body("v2") });
		await svc.refresh();
		state.now += TTL_MS - 1;
		await svc.refresh();
		expect(state.calls).toHaveLength(1);
		state.now += 2;
		expect(await svc.refresh()).toBe(true);
		expect(titles(svc)).toEqual(["v2"]);
	});

	it("keeps showing the old copy when the URL is down, and waits before retrying", async () => {
		const { state, svc } = setup();
		state.responses.push({ status: 200, text: body("Old") }, { status: 503, text: "" }, new Error("offline"));
		await svc.refresh();
		state.now += TTL_MS + 1;
		expect(await svc.refresh()).toBe(false);
		expect(titles(svc)).toEqual(["Old"]);
		expect(svc.errorOf("f1")).toBe("503");
		state.now += RETRY_MS - 1;
		await svc.refresh();
		expect(state.calls).toHaveLength(2);
		state.now += 2;
		await svc.refresh();
		expect(state.calls).toHaveLength(3);
		expect(svc.errorOf("f1")).toBe("offline");
		expect(titles(svc)).toEqual(["Old"]);
	});

	it("refuses a page that is not a calendar", async () => {
		const { state, svc } = setup();
		state.responses.push({ status: 200, text: "<html>sign in</html>" });
		expect(await svc.refresh()).toBe(false);
		expect(svc.errorOf("f1")).toBe("not-ics");
		expect(titles(svc)).toEqual([]);
	});

	it("starts from the saved copy and ignores one made for another URL", async () => {
		const cache: CacheMap = { f1: { url: feed.url, fetchedAt: 1_000_000, text: body("Saved") } };
		const warm = setup({ cache });
		await warm.svc.init();
		expect(titles(warm.svc)).toEqual(["Saved"]);
		expect(await warm.svc.refresh()).toBe(false);
		expect(warm.state.calls).toHaveLength(0);

		const moved = setup({ cache: { f1: { url: "https://old.example/x.ics", fetchedAt: 1_000_000, text: body("Stale") } } });
		await moved.svc.init();
		expect(titles(moved.svc)).toEqual([]);
	});

	it("skips disabled feeds and drops the copy of a removed one", async () => {
		const { state, svc } = setup({ feeds: [{ ...feed, enabled: false }] });
		await svc.refresh();
		expect(state.calls).toHaveLength(0);
		state.feeds = [feed];
		state.responses.push({ status: 200, text: body("On") });
		await svc.refresh();
		expect(titles(svc)).toEqual(["On"]);
		state.feeds = [];
		expect(await svc.refresh()).toBe(true);
		expect(state.saved).toEqual({});
	});

	it("does not fetch for a feed without a usable URL", async () => {
		const { state, svc } = setup({ feeds: [{ ...feed, url: "" }, { ...feed, id: "f2", url: "ftp://x" }] });
		await svc.refresh();
		expect(state.calls).toHaveLength(0);
	});

	it("lets overlapping refresh calls share one download", async () => {
		const { state, svc } = setup();
		const [a, b] = await Promise.all([svc.refresh(), svc.refresh()]);
		expect(a).toBe(true);
		expect(b).toBe(true);
		expect(state.calls).toHaveLength(1);
	});
});
