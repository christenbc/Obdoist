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

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Surface forms, longest match first when built into a pattern. Sunday is index 0. */
const WEEKDAY_ALIASES: string[][] = [
	["sunday", "sun", "domingos", "domingo", "dom", "sonntage", "sonntag", "dimanches", "dimanche"],
	["monday", "mon", "lunes", "lun", "montage", "montag", "lundis", "lundi", "segundas-feiras", "segunda-feira", "segundas", "segunda"],
	["tuesday", "tue", "martes", "mar", "dienstage", "dienstag", "mardis", "mardi", "terças-feiras", "terça-feira", "tercas-feiras", "terca-feira", "terças", "terça", "tercas", "terca"],
	["wednesday", "wed", "miércoles", "miercoles", "mie", "mittwoche", "mittwoch", "mercredis", "mercredi", "quartas-feiras", "quarta-feira", "quartas", "quarta"],
	["thursday", "thu", "jueves", "jue", "donnerstage", "donnerstag", "jeudis", "jeudi", "quintas-feiras", "quinta-feira", "quintas", "quinta"],
	["friday", "fri", "viernes", "vie", "freitage", "freitag", "vendredis", "vendredi", "sextas-feiras", "sexta-feira", "sextas", "sexta"],
	["saturday", "sat", "sábados", "sabados", "sábado", "sabado", "sáb", "sab", "samstage", "samstag", "samedis", "samedi"],
];
const WEEKDAY_FOLDED = WEEKDAY_ALIASES.map((list) => [...new Set(list.map(fold))]);

const MONTH_ALIASES: string[][] = [
	["january", "jan", "enero", "ene", "januar", "janvier", "janeiro"],
	["february", "feb", "febrero", "februar", "février", "fevrier", "fevereiro", "fev"],
	["march", "mar", "marzo", "märz", "marz", "maerz", "mär", "mars", "março", "marco"],
	["april", "apr", "abril", "avril", "abr"],
	["may", "mayo", "mai", "maio"],
	["june", "jun", "junio", "juni", "juin", "junho"],
	["july", "jul", "julio", "juli", "juillet", "juil", "julho"],
	["august", "aug", "agosto", "août", "aout", "ago"],
	["september", "sep", "sept", "septiembre", "setiembre", "septembre", "setembro"],
	["october", "oct", "octubre", "oktober", "okt", "octobre", "outubro", "out"],
	["november", "nov", "noviembre", "novembre", "novembro"],
	["december", "dec", "déc", "dic", "diciembre", "dezember", "dez", "décembre", "decembre", "dezembro"],
];

function escapeReg(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function alt(words: string[]): string {
	return [...new Set(words.map((w) => w.toLowerCase()))].sort((a, b) => b.length - a.length).map(escapeReg).join("|");
}

function weekdayIndexFromName(name: string): number {
	const hit = (s: string) => {
		for (let i = 0; i < 7; i++) if (WEEKDAY_FOLDED[i].includes(s)) return i;
		return -1;
	};
	const n = fold(name).replace(/-feiras?$/, "");
	const direct = hit(n);
	if (direct >= 0) return direct;
	return n.endsWith("s") ? hit(n.slice(0, -1)) : -1;
}

function monthIndexFromName(name: string): number {
	const n = fold(name);
	for (let i = 0; i < 12; i++) if (MONTH_ALIASES[i].some((a) => fold(a) === n)) return i;
	for (let i = 0; i < 12; i++) {
		const en = MONTHS_EN[i];
		const es = fold(MONTHS_ES[i]);
		if ((n.length === 3 && (n === en.slice(0, 3) || n === es.slice(0, 3))) || (i === 8 && n === "sept")) return i;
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

const R = "(?![\\p{L}\\d])";

/**
 * First match of `source` that does not start in the middle of a word. This is the lookbehind
 * `(?<![\p{L}\d])` done by hand, because lookbehinds do not run on iOS before 16.4. A start
 * position that sits right after a letter or a digit is skipped and the search resumes one
 * character later, which is what the lookbehind would do.
 */
function execGuarded(source: string, flags: string, text: string): RegExpExecArray | null {
	const re = new RegExp(source, flags.includes("g") ? flags : `${flags}g`);
	let from = 0;
	while (from <= text.length) {
		re.lastIndex = from;
		const m = re.exec(text);
		if (!m) return null;
		if (!/[\p{L}\d]$/u.test(text.slice(0, m.index))) return m;
		from = m.index + 1;
	}
	return null;
}
const WD_NAMES = alt(WEEKDAY_ALIASES.flat());
const MONTH_NAMES = alt(MONTH_ALIASES.flat());
const EVERY = "a cada|todos os|todas as|tous les|toutes les|every|cada|todo|toda|jeden|jede|jedes|alle|chaque";
const EVERY_UNIT = [
	"jours ouvrables", "jour ouvrable", "dias úteis", "dias uteis", "dia útil", "dia util",
	"werktage", "werktag", "weekdays", "weekday",
	"days", "day", "días", "dias", "día", "dia", "tagen", "tage", "tag", "jours", "jour",
	"weeks", "week", "semanas", "semana", "semaines", "semaine", "wochen", "woche",
	"months", "month", "meses", "mês", "mes", "mois", "monaten", "monate", "monat",
	"years", "year", "años", "anos", "año", "ano", "années", "annees", "année", "annee", "jahren", "jahre", "jahr", "ans", "an",
].join("|");
const REL_UNIT = "tagen|tage|tag|jours?|days?|d[ií]as?|dias?|semaines?|semanas?|wochen?|woche|weeks?|monaten|monate|monat|months?|meses|m[eê]s|mois";

function strip(text: string, m: RegExpExecArray): string {
	return (text.slice(0, m.index) + " " + text.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim();
}

/**
 * Natural-language dates for quick add (es, en, de, fr, pt-BR). Removes whatever
 * it recognises from the text and returns it separately. `removed` lists each
 * phrase that left the text, so the caller can put it back. A repeat is stored
 * as an English rule (`every monday`).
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

	// recurrence: "every day", "cada lunes", "jeden Montag", "tous les lundis", "a cada 2 semanas"
	m = execGuarded(`(?:${EVERY})\\s+(?:(\\d+)\\s+)?(${EVERY_UNIT}|${WD_NAMES})${R}`, "iu", text);
	if (m) {
		const n = m[1] ? Number(m[1]) : 1;
		const unit = fold(m[2]);
		const every = (one: string, many: string) => (n > 1 ? `every ${n} ${many}` : `every ${one}`);
		const wdi = weekdayIndexFromName(m[2]);
		if (/^(?:days?|dias?|tag(?:en|e)?|jours?)$/.test(unit)) recurrence = every("day", "days");
		else if (/^(?:weeks?|semanas?|semaines?|wochen?)$/.test(unit)) recurrence = every("week", "weeks");
		else if (/^(?:months?|meses|mes|mois|monat(?:en|e)?)$/.test(unit)) recurrence = every("month", "months");
		else if (/^(?:years?|anos?|ans?|annees?|jahre?n?)$/.test(unit)) recurrence = every("year", "years");
		else if (/^(?:weekdays?|werktage?|jours? ouvrables?|dia util|dias uteis)$/.test(unit)) recurrence = "every weekday";
		else if (wdi >= 0) {
			recurrence = `every ${WEEKDAYS_EN[wdi]}`;
			due = nextWeekday(base, wdi);
		} else recurrence = n > 1 ? `every ${n}` : "every";
		take(m);
	}

	// ISO date
	m = execGuarded(`(\\d{4}-\\d{2}-\\d{2})${R}`, "u", text);
	if (m) {
		due = m[1];
		take(m);
	}

	if (!due) {
		m = execGuarded(`(pasado\\s+ma[nñ]ana|day\\s+after\\s+tomorrow|übermorgen|ubermorgen|après-demain|apres-demain|depois\\s+de\\s+amanhã|depois\\s+de\\s+amanha)${R}`, "iu", text);
		if (m) {
			due = addDays(base, 2);
			take(m);
		}
	}
	if (!due) {
		m = execGuarded(`(aujourd['’]hui|aujourdhui|ma[nñ]ana|tomorrow|morgen|demain|amanhã|amanha|heute|hoje|hoy|today)${R}`, "iu", text);
		if (m) {
			const word = fold(m[1]).replace(/['’]/g, "");
			due = /^(hoy|today|heute|aujourdhui|hoje)$/.test(word) ? base : addDays(base, 1);
			take(m);
		}
	}
	if (!due) {
		m = execGuarded(`(?:en|in|em|dans)\\s+(\\d+)\\s+(${REL_UNIT})${R}`, "iu", text);
		if (m) {
			const n = Number(m[1]);
			const u = fold(m[2]);
			due = /^(?:days?|dias?|tag(?:en|e)?|jours?)$/.test(u)
				? addDays(base, n)
				: /^(?:weeks?|semanas?|semaines?|wochen?|woche)$/.test(u)
					? addDays(base, n * 7)
					: addMonths(base, n);
			take(m);
		}
	}
	if (!due) {
		m = execGuarded(`(pr[oó]xima\\s+semana|next\\s+week|n[aä]chste\\s+woche|naechste\\s+woche|(?:la\\s+)?semaine\\s+prochaine|semana\\s+que\\s+vem)${R}`, "iu", text);
		if (m) {
			due = nextWeekday(base, 1);
			take(m);
		}
	}
	if (!due) {
		m = execGuarded(`(?:(?:pr[oó]xim[oa]|next|este|esta|el|this|n[aä]chsten|n[aä]chste|naechsten|naechste|diesen|diese|prochain|prochaine|ce|cette)\\s+)?(${WD_NAMES})(?:\\s+(?:prochain|prochaine|que\\s+vem))?${R}`, "iu", text);
		if (m) {
			const wdi = weekdayIndexFromName(m[1]);
			if (wdi >= 0) {
				due = nextWeekday(base, wdi);
				take(m);
			}
		}
	}
	if (!due) {
		m = execGuarded(`(\\d{1,2})\\.?\\s+(?:de\\s+|d['’]\\s*)?(${MONTH_NAMES})(?:\\s+(?:de\\s+)?(\\d{4}))?${R}`, "iu", text);
		let day: number | undefined;
		let month = -1;
		let year: number | undefined;
		if (m) {
			day = Number(m[1]);
			month = monthIndexFromName(m[2]);
			year = m[3] ? Number(m[3]) : undefined;
		} else {
			m = execGuarded(`(${MONTH_NAMES})\\s+(\\d{1,2})${R}`, "iu", text);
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
		m = execGuarded(`(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?${R}`, "u", text);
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

	// time. Colon times already work in every language; um/às/à are swallowed so they leave the title.
	const clock = (match: RegExpExecArray, hour: number, minute: number, ap?: string) => {
		let h = hour;
		if (ap === "pm" && h < 12) h += 12;
		if (ap === "am" && h === 12) h = 0;
		if (h > 23 || minute > 59) return;
		time = `${pad(h)}:${pad(minute)}`;
		take(match);
	};
	const clockPrefix = "a\\s+las|a\\s+la|às|as|à|um|at|@";
	m = execGuarded(`(?:(?:${clockPrefix})\\s*)?(\\d{1,2}):(\\d{2})\\s*(am|pm)?${R}`, "iu", text);
	if (m) clock(m, Number(m[1]), Number(m[2]), m[3]?.toLowerCase());
	if (!time) {
		m = execGuarded(`(?:(?:${clockPrefix})\\s*)?(\\d{1,2})\\s*(am|pm)${R}`, "iu", text);
		if (m) clock(m, Number(m[1]), 0, m[2].toLowerCase());
	}
	if (!time) {
		m = execGuarded(`(?:um\\s+)?(\\d{1,2})\\s*uhr${R}`, "iu", text);
		if (m) clock(m, Number(m[1]), 0);
	}
	if (!time) {
		m = execGuarded(`(?:à|a)\\s*(\\d{1,2})\\s*h(?:\\s*(\\d{2}))?${R}`, "iu", text);
		if (m) clock(m, Number(m[1]), m[2] ? Number(m[2]) : 0);
	}
	if (!time) {
		m = execGuarded(`(\\d{1,2})\\s*h\\s*(\\d{2})${R}`, "iu", text);
		if (m) clock(m, Number(m[1]), Number(m[2]));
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
