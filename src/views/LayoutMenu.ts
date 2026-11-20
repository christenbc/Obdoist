import { getIconIds, setIcon } from "obsidian";
import { DEFAULT_VIEW } from "../settings";
import { renderPriorityPicker } from "./PriorityPicker";
import { t } from "../i18n";
import type { Member } from "../members";
import type { GroupBy, Priority, SortBy, ViewMode, ViewState } from "../model";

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

/** Todoist-like "Layout" popover (bottom sheet when compact). */
export function openLayoutMenu(opts: Opts): void {
	if (openPopover) {
		openPopover.close();
		return;
	}
	let state = { ...opts.state };
	const doc = opts.anchor.ownerDocument;
	const pop = doc.body.createDiv({ cls: "tdt-pop" });
	if (opts.compact) pop.addClass("is-sheet");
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

	const commit = (patch: Partial<ViewState>) => {
		state = { ...state, ...patch };
		opts.onChange(state);
		render();
	};

	const render = () => {
		pop.empty();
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

		const row = (label: string, build: (cell: HTMLElement) => void, changed = false) => {
			const r = pop.createDiv({ cls: "tdt-pop-row" });
			const l = r.createSpan({ text: label });
			if (changed) l.addClass("is-changed");
			build(r.createDiv({ cls: "tdt-pop-cell" }));
		};
		const select = (cell: HTMLElement, options: [string, string][], value: string, onChange: (v: string) => void) => {
			const s = cell.createEl("select", { cls: "dropdown" });
			for (const [v, label] of options) s.createEl("option", { value: v, text: label });
			s.value = value;
			s.addEventListener("change", () => onChange(s.value));
		};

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
						["assignee", t("layout.assignee")],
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
			(c) => renderPriorityPicker(c, state.priority, (p) => commit({ priority: p as ViewState["priority"] }), { withAll: true }),
			state.priority !== 0,
		);
		row(
			t("layout.label"),
			(c) => select(c, [["", t("layout.all")], ...opts.labels.map((l) => [l, `#${l}`] as [string, string])], state.label, (v) => commit({ label: v })),
			state.label !== "",
		);
		const people: [string, string][] = [
			["", t("layout.all")],
			...(opts.hasMe ? ([["me", t("assignee.me")], ["me+none", t("assignee.meAndNone")]] as [string, string][]) : []),
			["none", t("assignee.none")],
			...opts.members.map((m) => [m.key, m.name] as [string, string]),
		];
		row(t("layout.assignee"), (c) => select(c, people, state.assignee, (v) => commit({ assignee: v })), state.assignee !== "");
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
	};
	render();

	if (!opts.compact) {
		const r = opts.anchor.getBoundingClientRect();
		const width = 320;
		pop.style.width = `${width}px`;
		pop.style.top = `${Math.round(r.bottom + 6)}px`;
		pop.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, Math.round(r.right - width)))}px`;
	}
}
