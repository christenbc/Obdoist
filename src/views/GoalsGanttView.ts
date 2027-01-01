import { appendHighlighted } from "../inline";
import type { Component } from "obsidian";
import { addDays, diffDays, parseYmd, weekday } from "../dates";
import { buildAxis, weekGridOffset, xOf, type Axis } from "../gantt";
import { filterGoals, goalTime, groupGoals, paceTone, sortGoals, visibleGoals, type Goal, type GoalsLayout } from "../goals";
import { GOAL_AXIS_LIMITS, goalDragPatch, goalSpan, type GoalDatesPatch, type GoalSpan } from "../goalsgantt";
import { locale, t } from "../i18n";
import type { GanttZoom } from "../model";
import { groupLabel, renderClosedToggles, type GoalPeople } from "./GoalsView";

const ROW_H = 36;
const ZOOMS: GanttZoom[] = ["day", "week", "month"];

export interface GoalsGanttInput {
	people: GoalPeople;
	/** key of the user's own member, for the "Me" filters; "" when it is not set */
	me: string;
	goals: Goal[];
	layout: GoalsLayout;
	todayS: string;
	weekStart: number;
	/** registers DOM listeners that go away with the view */
	owner: Pick<Component, "registerDomEvent">;
	open(goal: Goal): void;
	setDates(goal: Goal, patch: GoalDatesPatch): void;
	setZoom(zoom: GanttZoom): void;
	setLayout: (next: GoalsLayout) => void;
	/** what the header's search field says: `goals` holds only what it found */
	query?: string;
	/** the saved manual order (goal keys) */
	order: string[];
}

type Row = { kind: "group"; label: string; count: number } | { kind: "goal"; goal: Goal; span?: GoalSpan };

/** The scroll of the timeline, kept across redraws (a drag or a status change redraws the page). */
let scroll: { zoom: GanttZoom; x: number; y: number } | null = null;

function segments(axis: Axis, splitsAt: (d: string) => boolean): { start: string; days: number }[] {
	const out: { start: string; days: number }[] = [];
	for (let i = 0; i < axis.days; i++) {
		const d = addDays(axis.first, i);
		if (!out.length || splitsAt(d)) out.push({ start: d, days: 0 });
		out[out.length - 1].days++;
	}
	return out;
}

/** Goals as bars from `start` to `end`, grouped, sorted and filtered like the cards. The filled part of a bar is its progress. */
export function renderGoalsGantt(parent: HTMLElement, input: GoalsGanttInput): void {
	const { layout, todayS, owner } = input;
	const zoom: GanttZoom = ZOOMS.includes(layout.zoom) ? layout.zoom : "month";
	const everyGoal = sortGoals(filterGoals(input.goals, layout, input.me), layout, input.order);
	const goals = visibleGoals(everyGoal, layout);

	// ------------------------------------------------------------- rows
	const rows: Row[] = [];
	const undated: Goal[] = [];
	const dated: Goal[] = [];
	for (const g of goals) (goalSpan(g) ? dated : undated).push(g);
	for (const group of groupGoals(dated, layout.groupBy)) {
		if (layout.groupBy !== "none") rows.push({ kind: "group", label: groupLabel(layout.groupBy, group, input.people), count: group.goals.length });
		for (const goal of group.goals) rows.push({ kind: "goal", goal, span: goalSpan(goal) });
	}
	if (undated.length) {
		rows.push({ kind: "group", label: t("noDate"), count: undated.length });
		for (const goal of undated) rows.push({ kind: "goal", goal });
	}
	if (!everyGoal.length) {
		parent.createDiv({ cls: "tdt-dash-note", text: t("goals.noMatch") });
		return;
	}
	if (!goals.length) {
		if (!input.query) renderClosedToggles(parent, everyGoal, layout, input.setLayout);
		return;
	}

	const spans = rows.flatMap((r) => (r.kind === "goal" && r.span ? [r.span] : []));
	const axis = buildAxis(spans, todayS, zoom, GOAL_AXIS_LIMITS);
	const laneW = axis.days * axis.dayPx;
	const startOfView = () => xOf(axis, addDays(todayS, -7));

	// ---------------------------------------------------------- controls
	const wrap = parent.createDiv({ cls: `tdt-gantt tdt-goals-gantt is-zoom-${zoom}` });
	const controls = wrap.createDiv({ cls: "tdt-gantt-controls" });
	const seg = controls.createDiv({ cls: "tdt-cal-seg", attr: { role: "tablist", "aria-label": t("gantt.zoom") } });
	for (const z of ZOOMS) {
		const b = seg.createEl("button", {
			cls: `tdt-cal-seg-btn${z === zoom ? " is-active" : ""}`,
			text: t(`gantt.${z}`),
			type: "button",
			attr: { role: "tab", "aria-selected": String(z === zoom) },
		});
		owner.registerDomEvent(b, "click", () => {
			if (z !== zoom) input.setZoom(z);
		});
	}
	const todayBtn = controls.createEl("button", { cls: "tdt-btn", text: t("cal.today"), type: "button" });

	const scroller = wrap.createDiv({ cls: "tdt-gantt-scroll" });
	const board = scroller.createDiv({ cls: "tdt-gantt-board" });
	board.style.setProperty("--tdt-day", `${axis.dayPx}px`);
	board.style.width = `calc(var(--tdt-gl) + ${laneW}px)`;
	owner.registerDomEvent(todayBtn, "click", () => scroller.scrollTo({ left: startOfView(), behavior: "smooth" }));

	// ------------------------------------------------------------ header
	const head = board.createDiv({ cls: "tdt-gantt-head" });
	head.createDiv({ cls: "tdt-gantt-corner" });
	const hz = head.createDiv({ cls: "tdt-gantt-hz" });
	hz.style.width = `${laneW}px`;
	const monthsRow = hz.createDiv({ cls: "tdt-gantt-months" });
	for (const m of segments(axis, (d) => d.endsWith("-01"))) {
		const w = m.days * axis.dayPx;
		const cell = monthsRow.createDiv({
			cls: "tdt-gantt-month",
			text: w < 30 ? "" : new Intl.DateTimeFormat(locale(), { month: w < 90 ? "short" : "long", year: w < 90 ? undefined : "numeric" }).format(parseYmd(m.start)),
		});
		cell.style.width = `${w}px`;
	}
	if (zoom !== "month") {
		const daysRow = hz.createDiv({ cls: "tdt-gantt-days" });
		const dow = new Intl.DateTimeFormat(locale(), { weekday: "narrow" });
		const split = zoom === "day" ? () => true : (d: string) => weekday(d) === input.weekStart;
		for (const part of segments(axis, split)) {
			const cell = daysRow.createDiv({ cls: "tdt-gantt-day" });
			cell.style.width = `${part.days * axis.dayPx}px`;
			const wd = weekday(part.start);
			if (zoom === "day" && (wd === 0 || wd === 6)) cell.addClass("is-weekend");
			if (zoom === "day" && part.start === todayS) cell.addClass("is-today");
			if (zoom === "day") cell.createSpan({ cls: "tdt-gantt-dow", text: dow.format(parseYmd(part.start)) });
			cell.createSpan({ text: String(parseYmd(part.start).getDate()) });
		}
	}

	// -------------------------------------------------------------- body
	const rowsEl = board.createDiv({ cls: "tdt-gantt-rows" });
	rowsEl.style.height = `${rows.length * ROW_H}px`;
	if (zoom !== "month") {
		rowsEl.addClass("has-grid");
		rowsEl.style.setProperty("--tdt-grid-step", `${(zoom === "day" ? 1 : 7) * axis.dayPx}px`);
		rowsEl.style.setProperty("--tdt-grid-off", `${zoom === "day" ? 0 : weekGridOffset(axis, input.weekStart)}px`);
	}
	if (todayS >= axis.first && todayS <= axis.last) {
		const line = rowsEl.createDiv({ cls: "tdt-gantt-today", attr: { "aria-hidden": "true" } });
		line.style.left = `calc(var(--tdt-gl) + ${xOf(axis, todayS) + axis.dayPx / 2 - 1}px)`;
	}

	for (const r of rows) {
		const row = rowsEl.createDiv({ cls: `tdt-gantt-row${r.kind === "group" ? " is-group" : ""}` });
		const label = row.createDiv({ cls: "tdt-gantt-label" });
		const lane = row.createDiv({ cls: "tdt-gantt-lane" });
		lane.style.width = `${laneW}px`;
		if (r.kind === "group") {
			label.createSpan({ cls: "tdt-gantt-group-title", text: r.label });
			label.createSpan({ cls: "tdt-group-count", text: String(r.count) });
			continue;
		}
		const { goal, span } = r;
		label.addClass("is-goal");
		const title = label.createDiv({ cls: `tdt-gantt-title${goal.status === "completed" || goal.status === "abandoned" ? " is-done" : ""}` });
		appendHighlighted(title, goal.note, input.query ?? "");
		owner.registerDomEvent(title, "click", () => input.open(goal));
		if (goal.assignee) input.people.avatar(label, goal.assignee);
		if (!span) continue;
		renderBar(lane, goal, span, axis, input);
	}

	// --------------------------------------------------- scroll position
	if (scroll && scroll.zoom === zoom) {
		scroller.scrollLeft = scroll.x;
		scroller.scrollTop = scroll.y;
	} else {
		scroller.scrollLeft = startOfView();
		scroller.scrollTop = 0;
	}
	const remember = () => (scroll = { zoom, x: scroller.scrollLeft, y: scroller.scrollTop });
	owner.registerDomEvent(scroller, "scroll", remember);
	remember();
	if (!input.query) renderClosedToggles(parent, everyGoal, layout, input.setLayout);
}

function renderBar(lane: HTMLElement, goal: Goal, span: GoalSpan, axis: Axis, input: GoalsGanttInput): void {
	const sd = span.start < axis.first ? axis.first : span.start;
	const ed = span.end > axis.last ? axis.last : span.end;
	const left = xOf(axis, sd);
	const days = diffDays(span.end, span.start) + 1;
	const width = (diffDays(ed, sd) + 1) * axis.dayPx;
	const clipL = span.start < axis.first;
	const clipR = span.end > axis.last;
	// a goal with only a start has a one-day bar, but no end it could be past
	const overdue = goal.status === "active" && !!goal.end && span.end < input.todayS && goal.progress < 100;
	const closed = goal.status === "completed" || goal.status === "abandoned";
	const tone = paceTone(goal.progress, goalTime(goal, input.todayS));

	const bar = lane.createDiv({
		cls: `tdt-gantt-bar is-goal${goal.status === "paused" ? " is-paused" : ""}${closed ? " is-closed" : ""}${overdue ? " is-overdue" : ""}${tone ? ` is-${tone}` : ""}${width < 80 ? " is-short" : ""}`,
		attr: { tabindex: "0", role: "button", "aria-label": `${goal.note}, ${goal.progress}%`, ...(tone ? { title: t(`goals.pace.${tone}`) } : {}) },
	});
	bar.style.left = `${left}px`;
	bar.style.width = `${width}px`;
	const track = bar.createDiv({ cls: "tdt-goal-gantt-track", attr: { "aria-hidden": "true" } });
	track.createDiv({ cls: "tdt-goal-gantt-fill" }).style.width = `${goal.progress}%`;
	bar.createSpan({ cls: "tdt-gantt-bar-title", text: `${goal.progress}%` });

	const hl = clipL ? null : bar.createDiv({ cls: "tdt-gantt-handle is-left" });
	const hr = clipR ? null : bar.createDiv({ cls: "tdt-gantt-handle is-right" });

	type Mode = "move" | "start" | "end";
	const begin = (mode: Mode, target: HTMLElement) => (e: PointerEvent) => {
		if (e.pointerType === "mouse" && e.button !== 0) return;
		e.stopPropagation();
		target.setPointerCapture(e.pointerId);
		const x0 = e.clientX;
		let moved = false;
		let delta = 0;
		bar.addClass("is-dragging");
		const restore = () => {
			bar.setCssProps({ transform: "" });
			bar.style.left = `${left}px`;
			bar.style.width = `${width}px`;
		};
		const onMove = (m: PointerEvent) => {
			const dx = m.clientX - x0;
			if (!moved && Math.abs(dx) < 3) return;
			moved = true;
			const raw = Math.round(dx / axis.dayPx);
			if (mode === "move") {
				delta = raw;
				bar.style.transform = `translateX(${delta * axis.dayPx}px)`;
			} else if (mode === "start") {
				delta = Math.min(raw, days - 1); // cannot pass the right edge
				bar.style.left = `${left + delta * axis.dayPx}px`;
				bar.style.width = `${width - delta * axis.dayPx}px`;
			} else {
				delta = Math.max(raw, -(days - 1));
				bar.style.width = `${width + delta * axis.dayPx}px`;
			}
		};
		const onUp = () => {
			target.removeEventListener("pointermove", onMove);
			target.removeEventListener("pointerup", onUp);
			target.removeEventListener("pointercancel", onUp);
			bar.removeClass("is-dragging");
			if (!moved) {
				restore();
				if (mode === "move") input.open(goal);
				return;
			}
			const patch = goalDragPatch(goal, mode, delta);
			if (patch.start === undefined && patch.end === undefined) {
				restore();
				return;
			}
			input.setDates(goal, patch);
		};
		target.addEventListener("pointermove", onMove);
		target.addEventListener("pointerup", onUp);
		target.addEventListener("pointercancel", onUp);
	};
	input.owner.registerDomEvent(bar, "pointerdown", begin("move", bar));
	if (hl) input.owner.registerDomEvent(hl, "pointerdown", begin("start", hl));
	if (hr) input.owner.registerDomEvent(hr, "pointerdown", begin("end", hr));
	input.owner.registerDomEvent(bar, "keydown", (e) => {
		if (e.key === "Enter") input.open(goal);
	});
}
