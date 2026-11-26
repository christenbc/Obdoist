import { getIconIds, setIcon } from "obsidian";
import { DEFAULT_HABITS_LAYOUT, HABIT_UNSET, type HabitGroupBy, type HabitSortBy, type HabitsLayout, type HabitsLayoutMode } from "../habits";
import { t } from "../i18n";
import { openPopoverShell, popRow, popSelect } from "./LayoutMenu";

interface Opts {
	anchor: HTMLElement;
	layout: HabitsLayout;
	projects: string[];
	goals: string[];
	compact: boolean;
	onChange(next: HabitsLayout): void;
}

/** The Habits page's "Layout" popover: the day cells, then group, sort and filter. */
export function openHabitsLayoutMenu(opts: Opts): void {
	let layout = { ...opts.layout };
	openPopoverShell(opts.anchor, opts.compact, (pop, redraw) => {
		const commit = (patch: Partial<HabitsLayout>) => {
			layout = { ...layout, ...patch };
			opts.onChange(layout);
			redraw();
		};
		pop.createDiv({ cls: "tdt-pop-title", text: t("layout") });

		const modes = pop.createDiv({ cls: "tdt-seg is-2" });
		const lineIcon = getIconIds().includes("lucide-gallery-horizontal") ? "gallery-horizontal" : "minus";
		const defs: [HabitsLayoutMode, string, string][] = [
			["grid", "layout-grid", t("layout.grid")],
			["line", lineIcon, t("layout.line")],
		];
		for (const [mode, icon, label] of defs) {
			const b = modes.createEl("button", { cls: "tdt-seg-btn", type: "button" });
			if (layout.mode === mode) b.addClass("is-active");
			setIcon(b.createSpan({ cls: "tdt-ico" }), icon);
			b.createSpan({ text: label });
			b.addEventListener("click", () => commit({ mode }));
		}

		pop.createDiv({ cls: "tdt-pop-section", text: t("layout.sort") });
		popRow(
			pop,
			t("layout.group"),
			(c) =>
				popSelect(
					c,
					[
						["none", t("layout.none")],
						["project", t("layout.project")],
						["goal", t("layout.goal")],
					],
					layout.groupBy,
					(v) => commit({ groupBy: v as HabitGroupBy }),
				),
			layout.groupBy !== DEFAULT_HABITS_LAYOUT.groupBy,
		);
		popRow(
			pop,
			t("layout.sort"),
			(c) =>
				popSelect(
					c,
					[
						["name", t("layout.name")],
						["streak", t("habits.streak")],
						["rate", t("habits.rate30")],
						["project", t("layout.project")],
					],
					layout.sortBy,
					(v) => commit({ sortBy: v as HabitSortBy }),
				),
			layout.sortBy !== DEFAULT_HABITS_LAYOUT.sortBy,
		);
		popRow(
			pop,
			t("layout.direction"),
			(c) =>
				popSelect(
					c,
					[
						["asc", t("layout.asc")],
						["desc", t("layout.desc")],
					],
					layout.descending ? "desc" : "asc",
					(v) => commit({ descending: v === "desc" }),
				),
			layout.descending !== DEFAULT_HABITS_LAYOUT.descending,
		);

		pop.createDiv({ cls: "tdt-pop-section", text: "Filter" });
		const choices = (names: string[], empty: string, current: string): [string, string][] => {
			const list: [string, string][] = [["", t("layout.all")], ...names.map((name) => [name, name] as [string, string]), [HABIT_UNSET, empty]];
			if (current && current !== HABIT_UNSET && !names.includes(current)) list.splice(1, 0, [current, current]);
			return list;
		};
		popRow(
			pop,
			t("layout.project"),
			(c) => popSelect(c, choices(opts.projects, t("habits.noProject"), layout.project), layout.project, (v) => commit({ project: v })),
			layout.project !== DEFAULT_HABITS_LAYOUT.project,
		);
		popRow(
			pop,
			t("layout.goal"),
			(c) => popSelect(c, choices(opts.goals, t("habits.noGoal"), layout.goal), layout.goal, (v) => commit({ goal: v })),
			layout.goal !== DEFAULT_HABITS_LAYOUT.goal,
		);

		const reset = pop.createEl("button", { cls: "tdt-reset", text: t("layout.reset"), type: "button" });
		reset.addEventListener("click", () => commit({ ...DEFAULT_HABITS_LAYOUT, mode: layout.mode }));
	});
}
