import ICAL from "ical.js";

/** A subscribed calendar (read only). The URL is a secret: anyone with it can read the calendar. */
export interface CalendarFeed {
	id: string;
	name: string;
	/** Empty when the URL lives in the device's secret storage (`secret`). */
	url: string;
	/** `#rrggbb` */
	color: string;
	enabled: boolean;
	/** The URL is kept in Obsidian's secret storage under `feedSecretId(id)`, not in `data.json`. */
	secret?: boolean;
}

/** One day's slice of an external event. A multi-day event gives one slice per day. */
export interface ExtEvent {
	/** Stable across renders: feed, uid, start and day. */
	id: string;
	feedId: string;
	uid: string;
	title: string;
	/** `YYYY-MM-DD` in the display time zone */
	date: string;
	allDay: boolean;
	/** Minutes from midnight. `0` and `1440` for an all-day slice. */
	start: number;
	end: number;
	location: string;
	description: string;
	url: string;
}

export interface ParseOptions {
	feedId: string;
	/** First and last day to return, `YYYY-MM-DD`, inclusive. */
	from: string;
	to: string;
	/** IANA zone the days and clock times are shown in. */
	tz: string;
}

const MAX_ITERATIONS = 20_000;
const MAX_SLICES_PER_EVENT = 62;
const MARGIN_DAYS = 14;

// ------------------------------------------------------------------ dates

/** `YYYY-MM-DD` shifted by whole days, with no time zone involved. */
export function shiftDay(ymd: string, days: number): string {
	const [y, m, d] = ymd.split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const ymdOf = (y: number, m: number, d: number) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
	let f = formatters.get(tz);
	if (!f) {
		f = new Intl.DateTimeFormat("en-US", {
			timeZone: tz,
			hourCycle: "h23",
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
			minute: "numeric",
			second: "numeric",
		});
		formatters.set(tz, f);
	}
	return f;
}

/** Whether the runtime knows this IANA zone. */
export function validZone(tz: string): boolean {
	try {
		formatter(tz);
		return true;
	} catch {
		return false;
	}
}

/** A wall-clock moment: the day and the minutes since midnight. */
interface Wall {
	date: string;
	min: number;
}

/** Wall-clock reading of an instant in `tz`, as milliseconds as if that reading were UTC. */
function wallMs(ms: number, tz: string): number {
	const p: Record<string, number> = {};
	for (const part of formatter(tz).formatToParts(new Date(ms))) if (part.type !== "literal") p[part.type] = Number(part.value);
	return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

function wallOfInstant(ms: number, tz: string): Wall {
	const w = new Date(wallMs(ms, tz));
	return { date: ymdOf(w.getUTCFullYear(), w.getUTCMonth() + 1, w.getUTCDate()), min: w.getUTCHours() * 60 + w.getUTCMinutes() };
}

/** The instant at which `tz` shows this wall clock. A gap (spring forward) resolves to just after it. */
function instantOfWall(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): number {
	const asUtc = Date.UTC(y, mo - 1, d, h, mi, s);
	let guess = asUtc - (wallMs(asUtc, tz) - asUtc);
	const again = wallMs(guess, tz) - guess;
	guess = asUtc - again;
	return guess;
}

// ----------------------------------------------------------------- parse

interface Moment {
	wall: Wall;
	dateOnly: boolean;
}

function momentOf(time: ICAL.Time, tzid: string | null, tz: string): Moment {
	if (time.isDate) return { wall: { date: ymdOf(time.year, time.month, time.day), min: 0 }, dateOnly: true };
	const zone = time.zone?.tzid;
	let ms: number;
	if (zone === "UTC") ms = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
	else if (zone && zone !== "floating") ms = time.toUnixTime() * 1000; // a VTIMEZONE in the file
	else if (tzid && validZone(tzid)) ms = instantOfWall(time.year, time.month, time.day, time.hour, time.minute, time.second, tzid);
	else {
		// floating, or a zone name we cannot resolve (Windows names without a VTIMEZONE): show it as written
		return { wall: { date: ymdOf(time.year, time.month, time.day), min: time.hour * 60 + time.minute }, dateOnly: false };
	}
	return { wall: wallOfInstant(ms, tz), dateOnly: false };
}

const tzidOf = (component: ICAL.Component, name: string): string | null => {
	const value = component.getFirstProperty(name)?.getParameter("tzid");
	return typeof value === "string" ? value : null;
};

interface Occurrence {
	start: Moment;
	end: Moment;
}

function text(component: ICAL.Component, name: string): string {
	const v = component.getFirstPropertyValue(name);
	return typeof v === "string" ? v : v == null ? "" : String(v);
}

function slices(o: Occurrence, uid: string, opts: ParseOptions, title: string, extra: { location: string; description: string; url: string }): ExtEvent[] {
	const out: ExtEvent[] = [];
	const base = `${opts.feedId}|${uid}|${o.start.wall.date}T${o.start.wall.min}`;
	const push = (date: string, allDay: boolean, start: number, end: number) => {
		if (date < opts.from || date > opts.to || out.length >= MAX_SLICES_PER_EVENT) return;
		out.push({ id: `${base}|${date}`, feedId: opts.feedId, uid, title, date, allDay, start, end, ...extra });
	};
	const first = o.start.wall.date;
	if (o.start.dateOnly) {
		// DTEND of a date is exclusive. No DTEND means one day.
		let last = o.end.wall.date > first ? shiftDay(o.end.wall.date, -1) : first;
		if (last < first) last = first;
		for (let d = first; d <= last && out.length < MAX_SLICES_PER_EVENT; d = shiftDay(d, 1)) push(d, true, 0, 1440);
		return out;
	}
	let endDate = o.end.wall.date;
	let endMin = o.end.wall.min;
	if (endDate < first || (endDate === first && endMin < o.start.wall.min)) {
		endDate = first;
		endMin = o.start.wall.min;
	}
	if (endDate === first) {
		push(first, false, o.start.wall.min, endMin);
		return out;
	}
	push(first, false, o.start.wall.min, 1440);
	for (let d = shiftDay(first, 1); d < endDate && out.length < MAX_SLICES_PER_EVENT; d = shiftDay(d, 1)) push(d, false, 0, 1440);
	if (endMin > 0) push(endDate, false, 0, endMin);
	return out;
}

/**
 * Events of an ICS file inside `[from, to]`, with recurrences, exceptions and time zones resolved.
 * Cancelled events are left out. Never throws on bad input: an unreadable file gives `[]`.
 */
export function parseIcs(source: string, opts: ParseOptions): ExtEvent[] {
	const tz = validZone(opts.tz) ? opts.tz : "UTC";
	const o = { ...opts, tz };
	let root: ICAL.Component;
	try {
		root = new ICAL.Component(ICAL.parse(source));
		if (root.name !== "vcalendar") return [];
	} catch {
		return [];
	}
	// Zones are global in ical.js: start clean so one feed's definition of a name cannot leak into another's.
	ICAL.TimezoneService.reset();
	for (const vtz of root.getAllSubcomponents("vtimezone")) {
		try {
			ICAL.TimezoneService.register(vtz);
		} catch {
			/* a broken zone: its events fall back to the IANA name or to floating */
		}
	}

	const masters = new Map<string, ICAL.Event>();
	const exceptions: ICAL.Event[] = [];
	const loose: ICAL.Event[] = [];
	for (const vevent of root.getAllSubcomponents("vevent")) {
		let ev: ICAL.Event;
		try {
			ev = new ICAL.Event(vevent);
			if (!ev.startDate) continue;
		} catch {
			continue;
		}
		if (ev.recurrenceId) exceptions.push(ev);
		else if (!masters.has(ev.uid)) masters.set(ev.uid, ev);
	}
	for (const ex of exceptions) {
		const master = masters.get(ex.uid);
		if (master) master.relateException(ex);
		else loose.push(ex); // the series is not in this file: show the one occurrence
	}

	const out: ExtEvent[] = [];
	const limit = shiftDay(opts.to, MARGIN_DAYS);
	const emit = (ev: ICAL.Event, startTime: ICAL.Time, endTime: ICAL.Time, startTz: string | null, endTz: string | null) => {
		const comp = ev.component;
		if (text(comp, "status").toUpperCase() === "CANCELLED") return;
		const occ: Occurrence = { start: momentOf(startTime, startTz, tz), end: momentOf(endTime, endTz, tz) };
		out.push(
			...slices(occ, ev.uid, o, ev.summary || "", {
				location: ev.location || "",
				description: ev.description || "",
				url: text(comp, "url"),
			}),
		);
	};

	for (const ev of [...masters.values(), ...loose]) {
		try {
			const startTz = tzidOf(ev.component, "dtstart");
			const endTz = tzidOf(ev.component, "dtend") ?? startTz;
			if (!ev.isRecurring()) {
				emit(ev, ev.startDate, ev.endDate, startTz, endTz);
				continue;
			}
			const it = ev.iterator();
			for (let n = 0; n < MAX_ITERATIONS; n++) {
				const next = it.next();
				if (!next) break;
				const d = ev.getOccurrenceDetails(next);
				const item = d.item as ICAL.Event;
				const sTz = item === ev ? startTz : (tzidOf(item.component, "dtstart") ?? startTz);
				const eTz = item === ev ? endTz : (tzidOf(item.component, "dtend") ?? sTz);
				const start = momentOf(d.startDate, sTz, tz);
				if (start.wall.date > limit) break;
				if (start.wall.date > opts.to && item === ev) break;
				emit(item, d.startDate, d.endDate, sTz, eTz);
			}
		} catch {
			/* one malformed event does not hide the rest of the calendar */
		}
	}
	return out.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.id.localeCompare(b.id));
}

/** `webcal://` is `https://`. Anything else that is not http(s) is refused. */
export function feedRequestUrl(raw: string): string | null {
	const url = raw.trim().replace(/^webcals?:\/\//i, "https://");
	return /^https?:\/\/[^\s]+$/i.test(url) ? url : null;
}

export const looksLikeIcs = (body: string): boolean => /^\s*BEGIN:VCALENDAR/i.test(body);

// ---------------------------------------------------------------- feeds

export const FEED_COLORS = ["#4f8cff", "#2fb67c", "#f08a24", "#a86bdb", "#e5527a", "#14a7b8"];

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Id of the secret that holds a feed's URL in Obsidian's secret storage (lowercase, digits, dashes). */
export const feedSecretId = (feedId: string): string => `obdoist-feed-${feedId.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;

/** Saved feeds with anything malformed dropped. Colours that are not `#rrggbb` get one from the palette. */
export function cleanFeeds(raw: unknown): CalendarFeed[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	const out: CalendarFeed[] = [];
	for (const item of raw) {
		if (!item || typeof item !== "object") continue;
		const f = item as Partial<CalendarFeed>;
		if (typeof f.id !== "string" || !f.id || seen.has(f.id)) continue;
		seen.add(f.id);
		out.push({
			id: f.id,
			name: typeof f.name === "string" ? f.name : "",
			url: typeof f.url === "string" ? f.url : "",
			color: typeof f.color === "string" && HEX.test(f.color) ? f.color : FEED_COLORS[out.length % FEED_COLORS.length],
			enabled: f.enabled !== false,
			...(f.secret === true ? { secret: true } : {}),
		});
	}
	return out;
}
