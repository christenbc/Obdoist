import { DASH_BLOCKS, type DashBlock } from "../dashboard";
import { t } from "../i18n";
import { openPopoverShell, popRow } from "./LayoutMenu";

const TITLES: Record<DashBlock, string> = {
	focus: "dash.focus",
	open: "dash.openWork",
	week: "dash.week",
	goals: "dash.weekGoals",
	people: "dash.team",
	projects: "dash.projects",
	rhythm: "dash.rhythm",
	hygiene: "dash.hygiene",
	graph: "dash.graph",
};

interface Opts {
	anchor: HTMLElement;
	hidden: DashBlock[];
	compact: boolean;
	onChange(hidden: DashBlock[]): void;
}

/** The Overview's "Layout" popover: which blocks it shows. */
export function openDashLayoutMenu(opts: Opts): void {
	let hidden = [...opts.hidden];
	openPopoverShell(opts.anchor, opts.compact, (pop, redraw) => {
		const commit = (next: DashBlock[]) => {
			hidden = next;
			opts.onChange(hidden);
			redraw();
		};
		pop.createDiv({ cls: "tdt-pop-title", text: t("dash.blocks") });
		for (const block of DASH_BLOCKS) {
			const off = hidden.includes(block);
			popRow(
				pop,
				t(TITLES[block]),
				(c) => {
					const cb = c.createEl("input", { type: "checkbox", attr: { "aria-label": t(TITLES[block]) } });
					cb.checked = !off;
					cb.addEventListener("change", () => commit(cb.checked ? hidden.filter((b) => b !== block) : [...hidden, block]));
				},
				off,
			);
		}
		const reset = pop.createEl("button", { cls: "tdt-reset", text: t("layout.reset"), type: "button" });
		reset.addEventListener("click", () => commit([]));
	});
}
