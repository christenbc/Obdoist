import { addDays, addMonths, diffDays, parseYmd, startOfWeek, weekday } from "./dates";

export interface Rule {
	unit: "day" | "week" | "month" | "year";
	interval: number;
	/** week: days of the week (0 = Sunday) */
	weekdays?: number[];
	/** month: day of the month (1-31), or -1 for the last day */
	monthDay?: number;
	/** month: the n-th weekday of the month (n = 1..4, or -1 for the last) */
	nth?: { n: number; weekday: number };
	whenDone: boolean;
	/** last day the recurrence still happens, inclusive (`until YYYY-MM-DD`) */
	until?: string;
}

const WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const ORD_WORDS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, last: -1 };

export function ordinal(n: number): string {
	const m100 = n % 100;
	if (m100 >= 11 && m100 <= 13) return `${n}th`;
	return `${n}${["th", "st", "nd", "rd"][n % 10 < 4 ? n % 10 : 0]}`;
}

export function weekdayName(wd: number): string {
	return WD[wd][0].toUpperCase() + WD[wd].slice(1);
}

function weekdayIndex(word: string): number {
	const w = word.trim().toLowerCase();
	return WD.findIndex((d) => d === w || d.slice(0, 3) === w);
}

function parseNth(word: string): number | null {
	const w = word.toLowerCase();
	if (w in ORD_WORDS) return ORD_WORDS[w];
	const m = /^(\d+)(?:st|nd|rd|th)$/.exec(w);
	return m ? Number(m[1]) : null;
}

function parseWeekdayList(text: string): number[] | null {
	const days = text.split(/\s*(?:,|and)\s*/).map(weekdayIndex);
	return days.length && days.every((d) => d >= 0) ? [...new Set(days)].sort((a, b) => a - b) : null;
}

/** A real calendar day, so `2026-02-31` is rejected. */
function isYmd(s: string): boolean {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
	if (!m) return false;
	const y = Number(m[1]);
	const mo = Number(m[2]);
	const d = Number(m[3]);
	const dt = new Date(y, mo - 1, d);
	return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
}

/**
 * Pull `until YYYY-MM-DD` out of a repeat phrase. Null when the date is not a real day:
 * the whole phrase is then not a rule.
 */
export function splitUntil(text: string): { text: string; until?: string } | null {
	const m = /\buntil\s+(\d{4}-\d{2}-\d{2})\b/i.exec(text);
	if (!m) return { text: text.trim() };
	if (!isYmd(m[1])) return null;
	const rest = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim();
	return { text: rest, until: m[1] };
}

/** `date` is still inside a recurrence that ends on `until`, inclusive. No end means it always is. */
export function withinEnd(date: string, until?: string): boolean {
	return !until || date <= until;
}

export function parseRecurrence(text: string): Rule | null {
	const peeled = splitUntil(text.trim().toLowerCase());
	if (!peeled) return null;
	let s = peeled.text;
	let whenDone = false;
	if (/\bwhen done\b/.test(s)) {
		whenDone = true;
		s = s.replace(/\bwhen done\b/, "").replace(/\s+/g, " ").trim();
	}
	const raw = s;
	s = s.replace(/^every\s+/, "");
	if (s === raw) return null;
	s = s.replace(/^other\s+/, "2 ");

	const done = (rule: Rule): Rule => (peeled.until ? { ...rule, until: peeled.until } : rule);

	if (s === "weekday" || s === "weekdays") return done({ unit: "week", interval: 1, weekdays: [1, 2, 3, 4, 5], whenDone });

	const m = /^(?:(\d+)\s+)?(day|week|month|year)s?(?:\s+on\s+(.+))?$/.exec(s);
	if (m) {
		const unit = m[2] as Rule["unit"];
		const rule: Rule = { unit, interval: Math.max(1, Number(m[1] ?? 1)), whenDone };
		const on = m[3]?.replace(/^the\s+/, "").trim();
		if (!on) return done(rule);
		if (unit === "week") {
			const days = parseWeekdayList(on);
			return days ? done({ ...rule, weekdays: days }) : null;
		}
		if (unit === "month") {
			if (on === "last" || on === "last day") return done({ ...rule, monthDay: -1 });
			const day = /^(\d+)(?:st|nd|rd|th)?$/.exec(on);
			if (day) return Number(day[1]) >= 1 && Number(day[1]) <= 31 ? done({ ...rule, monthDay: Number(day[1]) }) : null;
			const nth = /^(\S+)\s+(\S+)$/.exec(on);
			if (nth) {
				const n = parseNth(nth[1]);
				const wd = weekdayIndex(nth[2]);
				if (n !== null && wd >= 0 && (n === -1 || (n >= 1 && n <= 4))) return done({ ...rule, nth: { n, weekday: wd } });
			}
		}
		return null;
	}

	const days = parseWeekdayList(s);
	return days ? done({ unit: "week", interval: 1, weekdays: days, whenDone }) : null;
}

/** Canonical Tasks-compatible text for a rule (what gets written after 🔁). */
export function ruleToText(rule: Rule): string {
	const every = rule.interval > 1 ? `every ${rule.interval} ${rule.unit}s` : `every ${rule.unit}`;
	let text = every;
	if (rule.unit === "week" && rule.weekdays?.length) {
		const set = [...rule.weekdays].sort((a, b) => a - b);
		if (rule.interval === 1 && set.join() === "1,2,3,4,5") text = "every weekday";
		else text = `${every} on ${set.map(weekdayName).join(", ")}`;
	} else if (rule.unit === "month") {
		if (rule.monthDay) text = `${every} on the ${rule.monthDay === -1 ? "last" : ordinal(rule.monthDay)}`;
		else if (rule.nth) text = `${every} on the ${rule.nth.n === -1 ? "last" : ordinal(rule.nth.n)} ${weekdayName(rule.nth.weekday)}`;
	}
	if (rule.whenDone) text = `${text} when done`;
	return rule.until ? `${text} until ${rule.until}` : text;
}

export interface RepeatOption {
	/** text written after 🔁 */
	rule: string;
	/** main part and dimmed detail, e.g. "Every week" + "on Thursday" */
	label: string;
	detail?: string;
}

/** Quick suggestions for a task whose date is `date` (local YYYY-MM-DD). */
export function repeatSuggestions(date: string): RepeatOption[] {
	const d = parseYmd(date);
	const wd = d.getDay();
	const dom = d.getDate();
	const nthIdx = Math.floor((dom - 1) / 7) + 1;
	const lastOfMonth = dom + 7 > new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
	const monthName = new Intl.DateTimeFormat("en-US", { month: "long" }).format(d);
	const out: RepeatOption[] = [
		{ rule: "every day", label: "Every day" },
		{ rule: `every week on ${weekdayName(wd)}`, label: "Every week", detail: `on ${weekdayName(wd)}` },
		{ rule: "every weekday", label: "Every weekday", detail: "(Mon - Fri)" },
		{ rule: `every month on the ${ordinal(dom)}`, label: "Every month", detail: `on the ${ordinal(dom)}` },
		{ rule: `every month on the ${ordinal(nthIdx)} ${weekdayName(wd)}`, label: "Every month", detail: `on the ${ordinal(nthIdx)} ${weekdayName(wd)}` },
	];
	if (lastOfMonth) out.push({ rule: `every month on the last ${weekdayName(wd)}`, label: "Every month", detail: `on the last ${weekdayName(wd)}` });
	out.push({ rule: "every year", label: "Every year", detail: `on ${monthName} ${ordinal(dom)}` });
	return out;
}

/** Options that complete what the user is typing (`3` → every 3 days/weeks/…). */
export function typedSuggestions(text: string): RepeatOption[] {
	const m = /^(?:every\s+)?(\d+)$/i.exec(text.trim());
	if (!m || Number(m[1]) < 2) return [];
	const n = Number(m[1]);
	return (["day", "week", "month", "year"] as const).map((u) => ({ rule: `every ${n} ${u}s`, label: `Every ${n} ${u}s` }));
}

const monthStart = (s: string) => `${s.slice(0, 8)}01`;
const daysInMonth = (s: string) => {
	const d = parseYmd(s);
	return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
};

/** n-th (or last, n = -1) `wd` of the month that contains `anyDay`. */
export function nthWeekday(anyDay: string, n: number, wd: number): string {
	const first = monthStart(anyDay);
	if (n > 0) return addDays(first, ((wd - weekday(first) + 7) % 7) + 7 * (n - 1));
	const last = addDays(first, daysInMonth(first) - 1);
	return addDays(last, -((weekday(last) - wd + 7) % 7));
}

/** The date the rule gives after `from`. */
export function step(rule: Rule, from: string): string {
	switch (rule.unit) {
		case "day":
			return addDays(from, rule.interval);
		case "month": {
			if (rule.monthDay || rule.nth) {
				for (let k = 0; k < 2400; k++) {
					const month = addMonths(monthStart(from), k * rule.interval);
					const cand = rule.nth
						? nthWeekday(month, rule.nth.n, rule.nth.weekday)
						: addDays(month, (rule.monthDay === -1 ? daysInMonth(month) : Math.min(rule.monthDay!, daysInMonth(month))) - 1);
					if (parseYmd(cand) > parseYmd(from)) return cand;
				}
			}
			return addMonths(from, rule.interval);
		}
		case "year":
			return addMonths(from, 12 * rule.interval);
		case "week": {
			if (rule.weekdays?.length) {
				const weekOf = startOfWeek(from, 1);
				for (let i = 1; i <= 7 * rule.interval + 7; i++) {
					const c = addDays(from, i);
					if (!rule.weekdays.includes(weekday(c))) continue;
					const weeks = Math.round(diffDays(startOfWeek(c, 1), weekOf) / 7);
					if (weeks % rule.interval === 0) return c;
				}
			}
			return addDays(from, 7 * rule.interval);
		}
	}
}

/**
 * Next occurrence after `base`, strictly after `todayS` (completing an
 * overdue occurrence today schedules the next one in the future).
 */
export function nextOccurrence(ruleText: string, base: string | undefined, todayS: string): string | null {
	const rule = parseRecurrence(ruleText);
	if (!rule) return null;
	let from = rule.whenDone || !base ? todayS : base;
	let next = step(rule, from);
	let guard = 0;
	while (parseYmd(next) <= parseYmd(todayS) && guard++ < 2000) {
		if (!withinEnd(next, rule.until)) return null;
		from = next;
		next = step(rule, from);
	}
	return withinEnd(next, rule.until) ? next : null;
}
