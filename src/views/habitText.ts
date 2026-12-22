import { formatDateLabel } from "../dates";
import type { StreakUnit } from "../habits";
import { locale, t } from "../i18n";

export const percent = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);

/** "5 days", "8 times", "3 weeks": a streak in what it counts. */
export function streakText(n: number, unit: StreakUnit): string {
	if (unit === "day") return n === 1 ? t("dash.day") : t("dash.days", n);
	if (unit === "time") return n === 1 ? t("habits.time") : t("habits.times", n);
	if (unit === "week") return n === 1 ? t("habits.week") : t("habits.weeks", n);
	return n === 1 ? t("habits.month") : t("habits.months", n);
}

export const dayLabel = (date: string, todayS: string): string =>
	formatDateLabel(date, todayS, { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") }, locale());

