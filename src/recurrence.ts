import { addDays, addMonths, parseYmd, weekday } from "./dates";

export interface Rule {
	unit: "day" | "week" | "month" | "year";
	interval: number;
	weekdays?: number[];
	whenDone: boolean;
}

const WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export function parseRecurrence(text: string): Rule | null {
	let s = text.trim().toLowerCase();
	let whenDone = false;
	if (/\bwhen done\b/.test(s)) {
		whenDone = true;
		s = s.replace(/\bwhen done\b/, "").trim();
	}
	s = s.replace(/^every\s+/, "");
	if (s === text.trim().toLowerCase()) return null;

	if (s === "weekday" || s === "weekdays") return { unit: "week", interval: 1, weekdays: [1, 2, 3, 4, 5], whenDone };
	if (s === "day") return { unit: "day", interval: 1, whenDone };
	if (s === "week") return { unit: "week", interval: 1, whenDone };
	if (s === "month") return { unit: "month", interval: 1, whenDone };
	if (s === "year") return { unit: "year", interval: 1, whenDone };

	const n = /^(\d+)\s+(day|week|month|year)s?$/.exec(s);
	if (n) return { unit: n[2] as Rule["unit"], interval: Math.max(1, Number(n[1])), whenDone };

	const days = s.split(/\s*(?:,|and)\s*/).map((p) => {
		const w = p.trim();
		return WD.findIndex((d) => d === w || d.slice(0, 3) === w);
	});
	if (days.length && days.every((d) => d >= 0)) return { unit: "week", interval: 1, weekdays: [...new Set(days)], whenDone };
	return null;
}

function step(rule: Rule, from: string): string {
	switch (rule.unit) {
		case "day":
			return addDays(from, rule.interval);
		case "month":
			return addMonths(from, rule.interval);
		case "year":
			return addMonths(from, 12 * rule.interval);
		case "week": {
			if (rule.weekdays?.length) {
				for (let i = 1; i <= 7; i++) {
					const c = addDays(from, i);
					if (rule.weekdays.includes(weekday(c))) return c;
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
		from = next;
		next = step(rule, from);
	}
	return next;
}
