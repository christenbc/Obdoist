import { getIconIds, setIcon } from "obsidian";
import { DEFAULT_VIEW } from "../settings";
import { renderPriorityPicker } from "./PriorityPicker";
import { t } from "../i18n";
import type { Member } from "../members";
import type { GroupBy, SortBy, ViewMode, ViewState } from "../model";

interface Opts {
	anchor: HTMLElement;
	state: ViewState;
	labels: string[];
	/** people tasks can be assigned to; `hasMe` enables the "Me" options */
	members: Member[];
	hasMe: boolean;
	compact: boolean;
	onChange(next: ViewState): void;
}

let openPopover: { el: HTMLElement; close: () => void } | null = null;

/**
 * The popover every layout menu sits in: a card under the button, a bottom sheet when compact.
 * Clicking the button again, the backdrop or Escape closes it. `draw` fills it and is called again by `redraw`.
 */
export function openPopoverShell(anchor: HTMLElement, compact: boolean, draw: (pop: HTMLElement, redraw: () => void) => void): void {
	if (openPopover) {
		openPopover.close();
		return;
	}
	const doc = anchor.ownerDocument;
	const pop = doc.body.createDiv({ cls: "tdt-pop" });
	if (compact) pop.addClass("is-sheet");
	const backdrop = doc.body.createDiv({ cls: "tdt-pop-backdrop" });

	const close = () => {
		pop.remove();
		backdrop.remove();
		doc.removeEventListener("keydown", onKey, true);
		openPopover = null;
	};
	const onKey = (e: KeyboardEvent) => {
		if (e.key === "Escape") {
			e.stopPropagation();
			close();
		}
	};
	doc.addEventListener("keydown", onKey, true);
	backdrop.addEventListener("click", close);
	openPopover = { el: pop, close };

	const redraw = () => {
		pop.empty();
		draw(pop, redraw);
	};
	redraw();

	if (!compact) {
		const r = anchor.getBoundingClientRect();
		const width = 320;
		pop.style.width = `${width}px`;
		pop.style.top = `${Math.round(r.bottom + 6)}px`;
		pop.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, Math.round(r.right - width)))}px`;
	}
}

/** A label on the left and a control on the right; `changed` marks a value that differs from its default. */
export function popRow(pop: HTMLElement, label: string, build: (cell: HTMLElement) => void, changed = false): void {
	const r = pop.createDiv({ cls: "tdt-pop-row" });
	const l = r.createSpan({ text: label });
	if (changed) l.addClass("is-changed");
	build(r.createDiv({ cls: "tdt-pop-cell" }));
}

/** What an assignee filter offers: everyone, "Me" (when it is set), nobody and each member. */
export function assigneeOptions(members: Pick<Member, "key" | "name">[], hasMe: boolean): [string, string][] {
	return [
		["", t("layout.all")],
		...(hasMe ? ([["me", t("assignee.me")], ["me+none", t("assignee.meAndNone")]] as [string, string][]) : []),
		["none", t("assignee.none")],
		...members.map((m) => [m.key, m.name] as [string, string]),
	];
}

export function popSelect(cell: HTMLElement, options: [string, string][], value: string, onChange: (v: string) => void): void {
	const s = cell.createEl("select", { cls: "dropdown" });
	for (const [v, label] of options) s.createEl("option", { value: v, text: label });
	s.value = value;
	s.addEventListener("change", () => onChange(s.value));
}

/** Todoist-like "Layout" popover (bottom sheet when compact). */
export function openLayoutMenu(opts: Opts): void {
	let state = { ...opts.state };
	openPopoverShell(opts.anchor, opts.compact, (pop, redraw) => {
		const commit = (patch: Partial<ViewState>) => {
			state = { ...state, ...patch };
			opts.onChange(state);
			redraw();
		};
		pop.createDiv({ cls: "tdt-pop-title", text: t("layout") });

		const modes = pop.createDiv({ cls: "tdt-seg" });
		const defs: [ViewMode, string, string][] = [
			["list", "list", t("layout.list")],
			["board", "columns-3", t("layout.board")],
			["calendar", "calendar-days", t("layout.calendar")],
			["gantt", getIconIds().includes("lucide-chart-gantt") ? "chart-gantt" : "gantt-chart", t("layout.gantt")],
		];
		for (const [mode, icon, label] of defs) {
			const b = modes.createEl("button", { cls: "tdt-seg-btn", type: "button" });
			if (state.mode === mode) b.addClass("is-active");
			setIcon(b.createSpan({ cls: "tdt-ico" }), icon);
			b.createSpan({ text: label });
			b.addEventListener("click", () => commit({ mode }));
		}

		const row = (label: string, build: (cell: HTMLElement) => void, changed = false) => popRow(pop, label, build, changed);
		const select = popSelect;

		pop.createDiv({ cls: "tdt-pop-section", text: t("layout.sort") });
		row(
			t("layout.group"),
			(c) =>
				select(
					c,
					[
						["none", t("layout.none")],
						["date", t("layout.date")],
						["project", t("layout.project")],
						["priority", t("layout.priority")],
						["label", t("layout.label")],
						// with no members there is nobody to group by, unless the saved layout already does
						...(opts.members.length || state.groupBy === "assignee" ? ([["assignee", t("layout.assignee")]] as [string, string][]) : []),
						["goal", t("layout.goal")],
					],
					state.groupBy,
					(v) => commit({ groupBy: v as GroupBy }),
				),
			state.groupBy !== DEFAULT_VIEW.groupBy,
		);
		row(
			t("layout.sort"),
			(c) =>
				select(
					c,
					[
						["priority", t("layout.priority")],
						["date", t("layout.date")],
						["created", t("layout.created")],
						["name", t("layout.name")],
						["manual", t("layout.manual")],
					],
					state.sortBy,
					(v) => commit({ sortBy: v as SortBy }),
				),
			state.sortBy !== DEFAULT_VIEW.sortBy,
		);
		if (state.sortBy !== "manual")
			row(
			t("layout.direction"),
			(c) =>
				select(
					c,
					[
						["desc", t("layout.desc")],
						["asc", t("layout.asc")],
					],
					state.descending ? "desc" : "asc",
					(v) => commit({ descending: v === "desc" }),
				),
			state.descending !== DEFAULT_VIEW.descending,
		);

		pop.createDiv({ cls: "tdt-pop-section", text: "Filter" });
		row(
			t("layout.priority"),
			(c) => renderPriorityPicker(c, state.priority, (p) => commit({ priority: p }), { withAll: true }),
			state.priority !== 0,
		);
		row(
			t("layout.label"),
			(c) => select(c, [["", t("layout.all")], ...opts.labels.map((l) => [l, `#${l}`] as [string, string])], state.label, (v) => commit({ label: v })),
			state.label !== "",
		);
		if (opts.members.length || state.assignee) {
			const people = assigneeOptions(opts.members, opts.hasMe);
			row(t("layout.assignee"), (c) => select(c, people, state.assignee, (v) => commit({ assignee: v })), state.assignee !== "");
		}
		const toggle = (label: string, key: "hideBlocked" | "onlyInProgress" | "showCompleted" | "showCancelled") =>
			row(
				label,
				(c) => {
					const cb = c.createEl("input", { type: "checkbox" });
					cb.checked = state[key];
					cb.addEventListener("change", () => commit({ [key]: cb.checked }));
				},
				state[key] !== DEFAULT_VIEW[key],
			);
		toggle(t("layout.hideBlocked"), "hideBlocked");
		toggle(t("layout.onlyInProgress"), "onlyInProgress");
		toggle(t("layout.showCompleted"), "showCompleted");
		toggle(t("layout.showCancelled"), "showCancelled");

		const reset = pop.createEl("button", { cls: "tdt-reset", text: t("layout.reset"), type: "button" });
		reset.addEventListener("click", () => commit({ ...DEFAULT_VIEW, mode: state.mode }));
	});
}
