/** Date helpers. All dates are local `YYYY-MM-DD` strings. */

const pad = (n: number) => String(n).padStart(2, "0");

export function ymd(d: Date): string {
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseYmd(s: string): Date {
	const [y, m, d] = s.split("-").map(Number);
	return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function today(now = new Date()): string {
	return ymd(now);
}

export function addDays(s: string, n: number): string {
	const d = parseYmd(s);
	d.setDate(d.getDate() + n);
	return ymd(d);
}

export function addMonths(s: string, n: number): string {
	const d = parseYmd(s);
	const day = d.getDate();
	d.setDate(1);
	d.setMonth(d.getMonth() + n);
	const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
	d.setDate(Math.min(day, last));
	return ymd(d);
}

export function diffDays(a: string, b: string): number {
	const da = parseYmd(a);
	const db = parseYmd(b);
	return Math.round((da.getTime() - db.getTime()) / 86400000);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(s: string): number {
	return parseYmd(s).getDay();
}

export function startOfWeek(s: string, weekStart: number): string {
	const diff = (weekday(s) - weekStart + 7) % 7;
	return addDays(s, -diff);
}

export function isoLocal(now = new Date()): string {
	const off = -now.getTimezoneOffset();
	const sign = off >= 0 ? "+" : "-";
	const a = Math.abs(off);
	return (
		`${ymd(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` +
		`${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
	);
}

export const WEEKDAYS_EN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
export const WEEKDAYS_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS_EN = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function weekdayIndexFromName(name: string): number {
	const n = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
	for (let i = 0; i < 7; i++) {
		const en = WEEKDAYS_EN[i];
		const es = WEEKDAYS_ES[i].normalize("NFD").replace(/[̀-ͯ]/g, "");
		if (n === en || n === en.slice(0, 3) || n === es || n === es.slice(0, 3)) return i;
	}
	return -1;
}

function monthIndexFromName(name: string): number {
	const n = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
	for (let i = 0; i < 12; i++) {
		const en = MONTHS_EN[i];
		const es = MONTHS_ES[i];
		if (n === en || n === en.slice(0, 3) || n === es || n === es.slice(0, 3) || (i === 8 && n === "sept")) return i;
	}
	return -1;
}

export function nextWeekday(from: string, wd: number): string {
	let diff = (wd - weekday(from) + 7) % 7;
	if (diff === 0) diff = 7;
	return addDays(from, diff);
}

export interface NaturalResult {
	text: string;
	due?: string;
	time?: string;
	recurrence?: string;
	/** Phrases taken out of `text`, in the order they were recognised. */
	removed: string[];
}

const L = "(?<![\\p{L}\\d])";
const R = "(?![\\p{L}\\d])";
const WD_NAMES =
	"lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday|lun|mar|mie|mi[eé]|jue|vie|s[aá]b|dom|mon|tue|wed|thu|fri|sat|sun";
const MONTH_NAMES =
	"enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|january|february|march|april|june|july|august|september|october|november|december|ene|feb|mar|abr|may|jun|jul|ago|sept|sep|oct|nov|dic|dec|jan|apr|aug";

function strip(text: string, m: RegExpExecArray): string {
	return (text.slice(0, m.index) + " " + text.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim();
}

/**
 * Tiny es/en natural-language parser for quick add. Removes whatever it
 * recognises from the text and returns it separately. `removed` lists each
 * phrase that left the text, so the caller can put it back.
 */
export function parseNatural(input: string, now = new Date()): NaturalResult {
	let text = input;
	const base = today(now);
	let due: string | undefined;
	let time: string | undefined;
	let recurrence: string | undefined;
	const removed: string[] = [];
	let m: RegExpExecArray | null;

	const take = (match: RegExpExecArray) => {
		removed.push(match[0].replace(/\s+/g, " ").trim());
		text = strip(text, match);
	};

	// recurrence: "every day", "cada lunes", "every 2 weeks"
	m = new RegExp(
		`${L}(?:every|cada)\\s+(?:(\\d+)\\s+)?(day|days|d[ií]as?|week|weeks|semanas?|month|months|mes(?:es)?|year|years|a[nñ]os?|weekday|(?:${WD_NAMES}))${R}`,
		"iu",
	).exec(text);
	if (m) {
		const n = m[1] ? Number(m[1]) : 1;
		const unit = m[2].toLowerCase();
		const wdi = weekdayIndexFromName(unit);
		const prefix = n > 1 ? `every ${n} ` : "every ";
		if (/^d(ay|[ií]a)/.test(unit)) recurrence = n > 1 ? `every ${n} days` : "every day";
		else if (/^(week$|weeks|semana)/.test(unit)) recurrence = n > 1 ? `every ${n} weeks` : "every week";
		else if (/^(month|mes)/.test(unit)) recurrence = n > 1 ? `every ${n} months` : "every month";
		else if (/^(year|a[nñ]o)/.test(unit)) recurrence = n > 1 ? `every ${n} years` : "every year";
		else if (unit === "weekday") recurrence = "every weekday";
		else if (wdi >= 0) {
			recurrence = `every ${WEEKDAYS_EN[wdi]}`;
			due = nextWeekday(base, wdi);
		} else recurrence = prefix.trim();
		take(m);
	}

	// ISO date
	m = new RegExp(`${L}(\\d{4}-\\d{2}-\\d{2})${R}`, "u").exec(text);
	if (m) {
		due = m[1];
		take(m);
	}

	if (!due) {
		m = new RegExp(`${L}(pasado\\s+ma[nñ]ana|day\\s+after\\s+tomorrow)${R}`, "iu").exec(text);
		if (m) {
			due = addDays(base, 2);
			take(m);
		}
	}
	if (!due) {
		m = new RegExp(`${L}(hoy|today|ma[nñ]ana|tomorrow)${R}`, "iu").exec(text);
		if (m) {
			due = /^(hoy|today)$/i.test(m[1]) ? base : addDays(base, 1);
			take(m);
		}
	}
	if (!due) {
		m = new RegExp(`${L}(?:en|in)\\s+(\\d+)\\s+(d[ií]as?|days?|semanas?|weeks?|mes(?:es)?|months?)${R}`, "iu").exec(text);
		if (m) {
			const n = Number(m[1]);
			const u = m[2].toLowerCase();
			due = /^d/.test(u) ? addDays(base, n) : /^(s|w)/.test(u) ? addDays(base, n * 7) : addMonths(base, n);
			take(m);
		}
	}
	if (!due) {
		m = new RegExp(`${L}(pr[oó]xima\\s+semana|next\\s+week)${R}`, "iu").exec(text);
		if (m) {
			due = nextWeekday(base, 1);
			take(m);
		}
	}
	if (!due) {
		m = new RegExp(`${L}(?:(?:pr[oó]xim[oa]|next|este|esta|el|this)\\s+)?(${WD_NAMES})${R}`, "iu").exec(text);
		if (m) {
			const wdi = weekdayIndexFromName(m[1]);
			if (wdi >= 0) {
				due = nextWeekday(base, wdi);
				take(m);
			}
		}
	}
	if (!due) {
		m = new RegExp(`${L}(\\d{1,2})\\s+(?:de\\s+)?(${MONTH_NAMES})(?:\\s+(?:de\\s+)?(\\d{4}))?${R}`, "iu").exec(text);
		let day: number | undefined;
		let month = -1;
		let year: number | undefined;
		if (m) {
			day = Number(m[1]);
			month = monthIndexFromName(m[2]);
			year = m[3] ? Number(m[3]) : undefined;
		} else {
			m = new RegExp(`${L}(${MONTH_NAMES})\\s+(\\d{1,2})${R}`, "iu").exec(text);
			if (m) {
				month = monthIndexFromName(m[1]);
				day = Number(m[2]);
			}
		}
		if (m && month >= 0 && day && day >= 1 && day <= 31) {
			let y = year ?? now.getFullYear();
			let cand = ymd(new Date(y, month, day));
			if (!year && cand < base) {
				y += 1;
				cand = ymd(new Date(y, month, day));
			}
			due = cand;
			take(m);
		}
	}
	if (!due) {
		m = new RegExp(`${L}(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?${R}`, "u").exec(text);
		if (m) {
			const d = Number(m[1]);
			const mo = Number(m[2]) - 1;
			if (d >= 1 && d <= 31 && mo >= 0 && mo <= 11) {
				let y = m[3] ? Number(m[3]) : now.getFullYear();
				if (y < 100) y += 2000;
				let cand = ymd(new Date(y, mo, d));
				if (!m[3] && cand < base) cand = ymd(new Date(y + 1, mo, d));
				due = cand;
				take(m);
			}
		}
	}

	// time
	m = new RegExp(`${L}(?:(?:a\\s+las|a\\s+la|at|@)\\s*)?(\\d{1,2}):(\\d{2})\\s*(am|pm)?${R}`, "iu").exec(text);
	if (!m) m = new RegExp(`${L}(?:(?:a\\s+las|a\\s+la|at|@)\\s*)?(\\d{1,2})()\\s*(am|pm)${R}`, "iu").exec(text);
	if (m) {
		let h = Number(m[1]);
		const min = m[2] ? Number(m[2]) : 0;
		const ap = m[3]?.toLowerCase();
		if (ap === "pm" && h < 12) h += 12;
		if (ap === "am" && h === 12) h = 0;
		if (h <= 23 && min <= 59) {
			time = `${pad(h)}:${pad(min)}`;
			take(m);
		}
	}
	if (recurrence && !due) due = base;

	return { text, due, time, recurrence, removed };
}

/** Minute ranges `[start, end)` to shade as rest. Hours are 0–23; a later start crosses midnight. */
export function restBands(startHour: number, endHour: number): { start: number; end: number }[] {
	if (!Number.isInteger(startHour) || !Number.isInteger(endHour)) return [];
	if (startHour < 0 || startHour > 23 || endHour < 0 || endHour > 23) return [];
	if (startHour === endHour) return [];
	const start = startHour * 60;
	const end = endHour * 60;
	if (start < end) return [{ start, end }];
	return [...(end > 0 ? [{ start: 0, end }] : []), { start, end: 24 * 60 }];
}

export function formatDateLabel(
	s: string,
	todayS: string,
	labels: { today: string; tomorrow: string; yesterday: string },
	locale: string,
): string {
	const diff = diffDays(s, todayS);
	if (diff === 0) return labels.today;
	if (diff === 1) return labels.tomorrow;
	if (diff === -1) return labels.yesterday;
	const d = parseYmd(s);
	const sameYear = d.getFullYear() === parseYmd(todayS).getFullYear();
	return new Intl.DateTimeFormat(locale, {
		weekday: Math.abs(diff) < 7 ? "short" : undefined,
		day: "numeric",
		month: "short",
		year: sameYear ? undefined : "numeric",
	}).format(d);
}
