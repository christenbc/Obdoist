import { getIconIds, setIcon } from "obsidian";
import { DEFAULT_GOALS_LAYOUT, type GoalGroupBy, type GoalSortBy, type GoalsLayout } from "../goals";
import { t } from "../i18n";
import type { Member } from "../members";
import { assigneeOptions, openPopoverShell, popRow, popSelect } from "./LayoutMenu";

interface Opts {
	anchor: HTMLElement;
	layout: GoalsLayout;
	/** the areas goals belong to, for the area filter */
	areas: string[];
	/** people goals can be assigned to; `hasMe` enables the "Me" options */
	members: Member[];
	hasMe: boolean;
	compact: boolean;
	onChange(next: GoalsLayout): void;
}

const MAX_COLUMNS = 4;

/** The Goals page's "Layout" popover: group, sort, how many cards per row, and an area filter. */
export function openGoalsLayoutMenu(opts: Opts): void {
	let layout = { ...opts.layout };
	openPopoverShell(opts.anchor, opts.compact, (pop, redraw) => {
		const commit = (patch: Partial<GoalsLayout>) => {
			layout = { ...layout, ...patch };
			opts.onChange(layout);
			redraw();
		};
		pop.createDiv({ cls: "tdt-pop-title", text: t("layout") });

		const modes = pop.createDiv({ cls: "tdt-seg is-2" });
		const defs: [GoalsLayout["mode"], string, string][] = [
			["cards", "layout-grid", t("layout.cards")],
			["gantt", getIconIds().includes("lucide-chart-gantt") ? "chart-gantt" : "gantt-chart", t("layout.gantt")],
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
						["area", t("goals.area")],
						["status", t("goals.status")],
						["horizon", t("goals.horizon")],
						...(opts.members.length || layout.groupBy === "assignee" ? ([["assignee", t("layout.assignee")]] as [string, string][]) : []),
						["none", t("layout.none")],
					],
					layout.groupBy,
					(v) => commit({ groupBy: v as GoalGroupBy }),
				),
			layout.groupBy !== DEFAULT_GOALS_LAYOUT.groupBy,
		);
		popRow(
			pop,
			t("layout.sort"),
			(c) =>
				popSelect(
					c,
					[
						["name", t("layout.name")],
						["end", t("goals.sort.end")],
						["start", t("goals.sort.start")],
						["progress", t("goals.progress")],
						["manual", t("layout.manual")],
					],
					layout.sortBy,
					(v) => commit({ sortBy: v as GoalSortBy }),
				),
			layout.sortBy !== DEFAULT_GOALS_LAYOUT.sortBy,
		);
		// a manual order has no direction: it is the order you dragged the cards into
		if (layout.sortBy !== "manual") {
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
				layout.descending !== DEFAULT_GOALS_LAYOUT.descending,
			);
		}
		if (layout.mode === "cards") {
			const columns: [string, string][] = [["0", t("layout.auto")]];
			for (let n = 1; n <= MAX_COLUMNS; n++) columns.push([String(n), String(n)]);
			popRow(
				pop,
				t("layout.columns"),
				(c) => popSelect(c, columns, String(layout.columns), (v) => commit({ columns: Number(v) })),
				layout.columns !== DEFAULT_GOALS_LAYOUT.columns,
			);
		}

		const byPerson = opts.members.length > 0 || layout.assignee !== "";
		if (opts.areas.length || byPerson) pop.createDiv({ cls: "tdt-pop-section", text: "Filter" });
		if (opts.areas.length) {
			popRow(
				pop,
				t("goals.area"),
				(c) => popSelect(c, [["", t("layout.all")], ...opts.areas.map((a) => [a, a] as [string, string])], layout.area, (v) => commit({ area: v })),
				layout.area !== DEFAULT_GOALS_LAYOUT.area,
			);
		}
		if (byPerson) {
			popRow(
				pop,
				t("layout.assignee"),
				(c) => popSelect(c, assigneeOptions(opts.members, opts.hasMe), layout.assignee, (v) => commit({ assignee: v })),
				layout.assignee !== DEFAULT_GOALS_LAYOUT.assignee,
			);
		}

		const reset = pop.createEl("button", { cls: "tdt-reset", text: t("layout.reset"), type: "button" });
		reset.addEventListener("click", () => commit({ ...DEFAULT_GOALS_LAYOUT, mode: layout.mode }));
	});
}
