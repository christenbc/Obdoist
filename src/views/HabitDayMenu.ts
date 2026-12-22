import { setIcon } from "obsidian";
import { addDays } from "../dates";
import type { DayState } from "../habits";
import type { HabitState } from "../habitlog";
import { t } from "../i18n";
import { dayLabel } from "./habitText";
import { openPopover, popItem } from "./Popover";

interface Opts {
	date: string;
	today: string;
	/** first day the history draws */
	first: string;
	/** what the log says of that day */
	entry(date: string): HabitState | undefined;
	/** how that day is drawn */
	state(date: string): DayState;
	/** the menu moved to another day */
	onDay(date: string): void;
	set(date: string, state: HabitState | null): void;
	onClose(): void;
}

/** One day of a habit: its date, what it counts as, and done / skipped / empty. The arrows move to the days beside it. */
export function openHabitDayMenu(anchor: HTMLElement, o: Opts): void {
	let date = o.date;
	openPopover(
		anchor,
		({ pop, close, place }) => {
			const draw = (focus?: "prev" | "next") => {
				pop.empty();
				const head = pop.createDiv({ cls: "tdt-habit-day-head" });
				const arrow = (icon: string, label: string, by: number, off: boolean) => {
					const b = head.createEl("button", { cls: "clickable-icon", type: "button", attr: { "aria-label": label } });
					setIcon(b, icon);
					b.disabled = off;
					b.addEventListener("click", () => {
						date = addDays(date, by);
						o.onDay(date);
						draw(by < 0 ? "prev" : "next");
					});
					return b;
				};
				const prev = arrow("chevron-left", t("habits.dayBefore"), -1, date <= o.first);
				const mid = head.createDiv({ cls: "tdt-habit-day-mid" });
				mid.createDiv({ cls: "tdt-habit-day-date", text: dayLabel(date, o.today) });
				const state = o.state(date);
				if (state !== "before") mid.createDiv({ cls: "tdt-habit-day-state", text: t(`habits.state.${state}`) });
				const next = arrow("chevron-right", t("habits.dayAfter"), 1, date >= o.today);

				const entry = o.entry(date);
				const options: [HabitState | null, string, string][] = [
					["done", "check", t("habits.set.done")],
					["skip", "skip-forward", t("habits.set.skip")],
					[null, "eraser", t("habits.set.clear")],
				];
				const items = options.map(([value, icon, label]) =>
					popItem(pop, {
						icon,
						label,
						checked: value === null ? entry === undefined : entry === value,
						onClick: () => {
							close();
							if (value !== (entry ?? null)) o.set(date, value);
						},
					}),
				);
				const target = focus === "prev" && !prev.disabled ? prev : focus === "next" && !next.disabled ? next : items[0];
				target.focus({ preventScroll: true });
			};
			draw();
			place();
		},
		{ width: 240, onClose: o.onClose },
	);
}
