import { appendHighlighted } from "../inline";
import type { StreakUnit } from "../habits";
import { percent, streakText } from "./habitText";
import { getIconIds, setIcon } from "obsidian";
import { moveInOrder } from "../order";
import { FOCUS_MAX, HORIZONS, formatCoverPosition, filterGoals, durationParts, goalSignals, goalTaskProgress, goalTime, groupGoals, paceTone, sortGoals, visibleGoals, type Area, type Goal, type GoalGroup, type GoalGroupBy, type GoalStatus, type GoalsLayout, type KeyResult, type Pace } from "../goals";
import { locale, t } from "../i18n";
import type { Task } from "../model";
import { norm } from "../query";
import { conceptHelpButton } from "./ConceptHelp";

/** How the goal views show the member a goal is assigned to. */
export interface GoalPeople {
	/** the member's name, or the text in the note when no member has it */
	nameOf(assignee: string): string;
	avatar(parent: HTMLElement, assignee: string): HTMLElement;
}

export interface GoalsPageInput {
	people: GoalPeople;
	/** key of the user's own member, for the "Me" filters; "" when it is not set */
	me: string;
	goals: Goal[];
	areas: Area[];
	layout: GoalsLayout;
	/** what the header's search field says: `goals` holds only what it found */
	query?: string;
	tasks: Task[];
	todayS: string;
	folder: string;
	open(goal: Goal): void;
	setStatus: (goal: Goal, status: GoalStatus) => void;
	/** average 30-day rate of the goal's habits (0–1), or null when it has none with a log */
	rhythm(goal: Goal): number | null;
	setLayout: (next: GoalsLayout) => void;
	/** the saved manual order (goal keys), and a way to change it */
	order: string[];
	setOrder(next: string[]): void;
	edit(goal: Goal): void;
	create(): void;
	/** resolved cover image, when the note has one */
	coverSrc(goal: Goal): string | undefined;
}

export interface LinkedHabit {
	id: string;
	title: string;
	streak: number;
	unit: StreakUnit;
	rate30: number | null;
}

export interface GoalBannerInput {
	people: GoalPeople;
	goal: Goal;
	tasks: Task[];
	todayS: string;
	/** average 30-day rate of the goal's habits (0–1), or null when it has none with a log */
	rhythm: number | null;
	setStatus: (status: GoalStatus) => void;
	toggleKeyResult(kr: KeyResult): void;
	addKeyResult(text: string): void;
	editKeyResult(kr: KeyResult, text: string): void;
	removeKeyResult(kr: KeyResult): void;
	/** put the key result at this position among the key results */
	moveKeyResult(kr: KeyResult, to: number): void;
	coverSrc?: string;
}

/** "3 months and 12 days": the two largest units between two dates, in the language of the app. */
function durationText(from: string, to: string): string {
	const words = durationParts(from, to).map((p) => t(`goals.unit.${p.unit}${p.n === 1 ? "1" : ""}`, p.n));
	try {
		return new Intl.ListFormat(locale(), { style: "long", type: "conjunction" }).format(words);
	} catch {
		return words.join(" ");
	}
}

/**
 * A small secondary measure: label, a thin bar, and "43% · 3/7". When `short` is given and the full text does not
 * fit the room the row has (a narrow card, a long "3 months and 12 days"), the shorter text is shown instead.
 */
function miniMetric(parent: HTMLElement, kind: "time" | "tasks" | "habits", label: string, pct: number, detail: string, short?: string, tone?: Pace): void {
	const item = parent.createDiv({ cls: `tdt-goal-mini is-${kind}${tone ? ` is-${tone}` : ""}` });
	item.createSpan({ cls: "tdt-goal-mini-label", text: label });
	const bar = item.createDiv({ cls: "tdt-goal-bar", attr: { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(pct), "aria-label": label, ...(tone ? { title: t(`goals.pace.${tone}`) } : {}) } });
	bar.createDiv({ cls: "tdt-goal-bar-fill" }).style.width = `${pct}%`;
	const value = item.createSpan({ cls: "tdt-goal-mini-value", text: `${pct}% · ${detail}` });
	if (!short || short === detail) return;
	// measure the full text, and fall back to the short one when it overflows; again whenever the row is resized
	const fit = () => {
		value.setText(`${pct}% · ${detail}`);
		if (item.scrollWidth > item.clientWidth + 1) value.setText(`${pct}% · ${short}`);
	};
	fit();
	if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(item);
}

/**
 * Where the goal stands. The key results are the headline: the thickest bar, with a bolder percentage to its right.
 * Tasks done and the habits' 30-day rate sit under it, smaller, and only when there is something to measure.
 * Not editable here.
 */
function metrics(parent: HTMLElement, goal: Goal, tasks: Task[], rhythm: number | null, todayS: string): void {
	const box = parent.createDiv({ cls: "tdt-goal-metrics" });
	const hero = box.createDiv({ cls: "tdt-goal-hero" });
	const time = goalTime(goal, todayS);
	if (goal.krTotal) {
		const tone = paceTone(goal.progress, time);
		if (tone) hero.addClass(`is-${tone}`);
		// the bar sits in a wrapper so a tick can mark how much of the time has gone by: ahead of the fill is behind schedule
		const wrap = hero.createDiv({ cls: "tdt-goal-bar-wrap" });
		const bar = wrap.createDiv({ cls: "tdt-goal-bar is-hero", attr: { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(goal.progress), "aria-label": t("goals.keyResults"), ...(tone ? { title: t(`goals.pace.${tone}`) } : {}) } });
		bar.createDiv({ cls: "tdt-goal-bar-fill" }).style.width = `${goal.progress}%`;
		if (time?.state === "running") {
			const tick = wrap.createDiv({ cls: "tdt-goal-time-tick", attr: { title: t("goals.timeMarker", time.pct), "aria-hidden": "true" } });
			tick.style.left = `${time.pct}%`;
		}
		hero.createSpan({ cls: "tdt-goal-hero-pct", text: `${goal.progress}%` });
		hero.createSpan({ cls: "tdt-goal-hero-detail", text: t("goals.krs", Math.round((goal.krDone ?? 0) * 10) / 10, goal.krTotal) });
	} else {
		hero.createSpan({ cls: "tdt-goal-meta", text: t("goals.noKr") });
	}
	const work = goalTaskProgress(goal, tasks);
	if (!work.total && rhythm === null && !time) return;
	const secondary = box.createDiv({ cls: "tdt-goal-secondary" });
	if (time) {
		// the full wording (months and days) and, for when it does not fit, the same in days only
		const days = (n: number) => t(n === 1 ? "goals.unit.day1" : "goals.unit.day", n);
		let detail: string;
		let short: string | undefined;
		if (time.state === "upcoming") {
			detail = t("goals.startsIn", durationText(todayS, goal.start ?? todayS));
			short = t("goals.startsIn", days(time.startsIn));
		} else if (time.state === "over") {
			detail = t("goals.endedAgo", durationText(goal.end ?? todayS, todayS));
			short = t("goals.endedAgo", days(-time.daysLeft));
		} else if (time.daysLeft === 0) {
			detail = t("goals.endsTodayShort");
		} else {
			detail = leftText(todayS, goal.end ?? todayS);
			short = t(time.daysLeft === 1 ? "goals.left1" : "goals.left", days(time.daysLeft));
		}
		miniMetric(secondary, "time", t("goals.m.time"), time.pct, detail, short);
	}
	if (work.total) {
		const pct = Math.round((work.done / work.total) * 100);
		miniMetric(secondary, "tasks", t("goals.m.tasks"), pct, `${work.done}/${work.total}`, undefined, paceTone(pct, time));
	}
	if (rhythm !== null) {
		const pct = Math.round(rhythm * 100);
		miniMetric(secondary, "habits", t("goals.m.habits"), pct, t("goals.days30"), undefined, paceTone(pct, time));
	}
}

/** "3 months and 12 days left": the singular verb when what is left is one single unit of 1. */
function leftText(todayS: string, endS: string): string {
	const parts = durationParts(todayS, endS);
	return t(parts.length === 1 && parts[0].n === 1 ? "goals.left1" : "goals.left", durationText(todayS, endS));
}

/** The first of `names` this Obsidian actually has (icon ids changed between versions). */
function pickIcon(names: string[]): string {
	const ids = new Set(getIconIds());
	return names.find((name) => ids.has(name) || ids.has(`lucide-${name}`)) ?? names[names.length - 1];
}

function iconSpan(parent: HTMLElement, names: string[]): HTMLElement {
	const el = parent.createSpan({ cls: "tdt-ico", attr: { "aria-hidden": "true" } });
	setIcon(el, pickIcon(names));
	return el;
}

/** "Ended 4 days ago" / "Ends today" / "Ends in 2 months". */
export function endPhrase(goal: Goal, todayS: string, endsIn: number): string {
	if (endsIn < 0) return t("goals.ended", durationText(goal.end ?? todayS, todayS));
	if (endsIn === 0) return t("goals.endsToday");
	return t("goals.endsIn", durationText(todayS, goal.end ?? todayS));
}

/** The three things that make a goal quiet, each with its own icon. */
function quietReasons(parent: HTMLElement): void {
	const row = parent.createDiv({ cls: "tdt-goal-signal-reasons" });
	const chip = (names: string[], label: string) => {
		const el = row.createSpan({ cls: "tdt-goal-signal-reason" });
		iconSpan(el, names);
		el.createSpan({ text: label });
	};
	chip(["calendar-off", "calendar-x", "calendar"], t("goals.quiet.dated"));
	chip(["circle-dashed", "circle-slash", "circle"], t("goals.quiet.done"));
	chip(["notebook-pen", "notebook", "book-open", "scroll"], t("goals.quiet.review"));
}

function signalActions(parent: HTMLElement, setStatus: (s: GoalStatus) => void): void {
	const actions = parent.createDiv({ cls: "tdt-goal-actions" });
	const pause = actions.createEl("button", { cls: "tdt-goal-signal-btn", type: "button" });
	iconSpan(pause, ["pause", "circle-pause"]);
	pause.createSpan({ text: t("goals.pause") });
	pause.addEventListener("click", () => setStatus("paused"));
	const drop = actions.createEl("button", { cls: "tdt-goal-signal-btn is-drop", type: "button" });
	iconSpan(drop, ["log-out", "door-open", "circle-slash"]);
	drop.createSpan({ text: t("goals.letGo") });
	drop.addEventListener("click", () => setStatus("abandoned"));
}

/**
 * Ending soon or quiet. A date on its own is one line. A goal that needs a decision
 * (behind, or gone quiet) gets a card: an icon, the reason, and Pause / Let go.
 */
function signals(parent: HTMLElement, goal: Goal, tasks: Task[], todayS: string, setStatus: (s: GoalStatus) => void): void {
	const s = goalSignals(goal, tasks, todayS);
	if (s.endsIn === undefined && !s.quiet) return;
	const needsDecision = s.behind || s.quiet;
	if (!needsDecision && s.endsIn !== undefined) {
		const line = parent.createDiv({ cls: "tdt-goal-signal is-info" });
		iconSpan(line, ["calendar-clock", "clock", "calendar"]);
		line.createSpan({ text: endPhrase(goal, todayS, s.endsIn) });
		return;
	}
	const quietOnly = s.quiet && !s.behind;
	const box = parent.createDiv({ cls: `tdt-goal-signal ${quietOnly ? "is-quiet" : "is-warn"}` });
	const head = box.createDiv({ cls: "tdt-goal-signal-head" });
	const badge = head.createSpan({ cls: "tdt-goal-signal-badge", attr: { "aria-hidden": "true" } });
	setIcon(badge, quietOnly ? pickIcon(["moon", "moon-star", "cloud-moon"]) : pickIcon(["alarm-clock", "triangle-alert", "alert-triangle", "clock"]));
	const copy = head.createDiv({ cls: "tdt-goal-signal-copy" });
	copy.createDiv({ cls: "tdt-goal-signal-title", text: s.endsIn !== undefined ? endPhrase(goal, todayS, s.endsIn) : t("goals.quiet.title") });
	copy.createDiv({ cls: "tdt-goal-signal-lead", text: t("goals.decide") });
	if (s.quiet) quietReasons(box);
	signalActions(box, setStatus);
}

function coverButton(parent: HTMLElement, src: string | undefined, label: string, onOpen: () => void, pos?: Goal["coverPos"]): void {
	if (!src) return;
	const btn = parent.createEl("button", { cls: "tdt-goal-cover", type: "button", attr: { "aria-label": label } });
	const img = btn.createEl("img", { attr: { src, alt: "" } });
	if (pos) img.style.objectPosition = formatCoverPosition(pos);
	btn.addEventListener("click", onOpen);
}

/** The first icon of each list this Obsidian has (names changed between versions of its icon set). */
function statusIcon(status: Exclude<GoalStatus, "active">): string {
	const candidates: Record<typeof status, string[]> = {
		paused: ["circle-pause", "pause-circle", "pause"],
		completed: ["circle-check", "check-circle-2", "check-circle", "check"],
		abandoned: ["circle-slash", "slash", "circle-x", "x-circle", "x"],
	};
	return pickIcon(candidates[status]);
}

/**
 * Drag a card by its grip to another card of the same section. The card follows the pointer and the card
 * it would land beside shows a line before or after it; letting go asks for that place. Mouse, pen and touch.
 */
function dragCard(grip: HTMLElement, el: HTMLElement, els: HTMLElement[], index: number, drop: (target: number, where: "before" | "after") => void): void {
	grip.addEventListener("pointerdown", (e) => {
		if (e.pointerType === "mouse" && e.button !== 0) return;
		e.preventDefault();
		grip.setPointerCapture(e.pointerId);
		const rects = els.map((c) => c.getBoundingClientRect());
		const x0 = e.clientX;
		const y0 = e.clientY;
		let target = -1;
		let where: "before" | "after" = "before";
		let moved = false;
		const clear = () => els.forEach((c) => c.removeClass("is-drop-before", "is-drop-after"));
		el.addClass("is-dragging");
		const onMove = (m: PointerEvent) => {
			const dx = m.clientX - x0;
			const dy = m.clientY - y0;
			if (!moved && Math.hypot(dx, dy) < 4) return;
			moved = true;
			el.style.transform = `translate(${dx}px, ${dy}px)`;
			// the card under the pointer, or the nearest one
			let best = -1;
			let bestDistance = Infinity;
			rects.forEach((r, i) => {
				if (i === index) return;
				const inside = m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top && m.clientY <= r.bottom;
				const d = inside ? 0 : Math.hypot(m.clientX - (r.left + r.width / 2), m.clientY - (r.top + r.height / 2));
				if (d < bestDistance) {
					bestDistance = d;
					best = i;
				}
			});
			clear();
			target = best;
			if (best < 0) return;
			const r = rects[best];
			const above = m.clientY - (r.top + r.height / 2);
			// well above or below its middle decides by height; near the middle, by which side of it
			where = Math.abs(above) > r.height * 0.25 ? (above < 0 ? "before" : "after") : m.clientX < r.left + r.width / 2 ? "before" : "after";
			els[best].addClass(where === "before" ? "is-drop-before" : "is-drop-after");
		};
		const onUp = () => {
			grip.removeEventListener("pointermove", onMove);
			grip.removeEventListener("pointerup", onUp);
			grip.removeEventListener("pointercancel", onUp);
			el.removeClass("is-dragging");
			el.setCssProps({ transform: "" });
			clear();
			if (moved && target >= 0) drop(target, where);
		};
		grip.addEventListener("pointermove", onMove);
		grip.addEventListener("pointerup", onUp);
		grip.addEventListener("pointercancel", onUp);
	});
}

function card(parent: HTMLElement, goal: Goal, tasks: Task[], input: GoalsPageInput, mode: "normal" | "paused" | "dim" | "focus" = "normal"): HTMLElement {
	const el = parent.createDiv({ cls: `tdt-goal-card${mode === "paused" ? " is-paused" : ""}${mode === "dim" ? " is-dim" : ""}${mode === "focus" ? " is-focus" : ""}` });
	coverButton(el, input.coverSrc(goal), goal.note, () => input.open(goal), goal.coverPos);
	const top = el.createDiv({ cls: "tdt-goal-top" });
	const open = top.createEl("button", { cls: "tdt-goal-name", type: "button" });
	appendHighlighted(open, goal.note, input.query ?? "");
	open.addEventListener("click", () => input.open(goal));
	// a paused, finished or dropped goal shows an icon (its name is the tooltip), just left of the pencil
	if (goal.status !== "active") {
		const status = top.createSpan({ cls: `tdt-goal-status is-${goal.status}`, attr: { role: "img", "aria-label": t(`goals.status.${goal.status}`), title: t(`goals.status.${goal.status}`) } });
		setIcon(status, statusIcon(goal.status));
	}
	if (goal.assignee) input.people.avatar(top, goal.assignee);
	const edit = top.createEl("button", { cls: "clickable-icon tdt-goal-edit", type: "button", attr: { "aria-label": t("goals.edit") } });
	setIcon(edit, "pencil");
	edit.addEventListener("click", (e) => {
		e.stopPropagation();
		input.edit(goal);
	});
	if (goal.why) appendHighlighted(el.createDiv({ cls: "tdt-goal-why" }), goal.why, input.query ?? "");
	metrics(el, goal, tasks, input.rhythm(goal), input.todayS);
	signals(el, goal, tasks, input.todayS, (s) => input.setStatus(goal, s));
	return el;
}

/** The cards of one section: as many columns as fit, or the number the layout asks for. */
function grid(parent: HTMLElement, layout: GoalsLayout): HTMLElement {
	const el = parent.createDiv({ cls: "tdt-goal-grid" });
	if (layout.columns > 0) {
		el.addClass("has-cols");
		el.style.setProperty("--tdt-goal-cols", String(layout.columns));
	}
	return el;
}

export function groupLabel(by: GoalGroupBy, group: GoalGroup, people: GoalPeople): string {
	const key = group.key;
	if (by === "status") return t(`goals.status.${key}`);
	if (by === "area") return key || t("goals.noArea");
	if (by === "assignee") return key ? people.nameOf(group.goals[0].assignee ?? key) : t("assignee.none");
	const known = key.toLowerCase();
	if (!key) return t("goals.h.none");
	return (HORIZONS as readonly string[]).includes(known) ? t(`goals.h.${known}`) : key;
}

/** The goals page: grouped and sorted as the layout says, cards in a grid, paused ones dimmed, closed ones folded. */
export function renderGoals(el: HTMLElement, input: GoalsPageInput): void {
	const root = el.createDiv({ cls: "tdt-goals" });
	if (!input.folder) {
		root.createDiv({ cls: "tdt-dash-note", text: t("goals.empty") });
		return;
	}
	if (!input.goals.length) {
		root.createDiv({ cls: "tdt-dash-note", text: t("goals.noneFound", input.folder) });
		const add = root.createEl("button", { cls: "tdt-link-btn", type: "button" });
		setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
		add.createSpan({ text: t("goals.new") });
		add.addEventListener("click", () => input.create());
		return;
	}
	const layout = input.layout;
	const all = sortGoals(filterGoals(input.goals, layout, input.me), layout, input.order);
	if (!all.length) {
		root.createDiv({ cls: "tdt-dash-note", text: t("goals.noMatch") });
		return;
	}
	const goals = visibleGoals(all, layout);
	const section = (title: string | null, list: Goal[], mode: "normal" | "paused" | "dim" | "focus", direction?: string): void => {
		const sec = root.createDiv({ cls: "tdt-goal-area" });
		if (title) sec.createDiv({ cls: "tdt-goal-area-name", text: title });
		if (direction) sec.createDiv({ cls: "tdt-goal-direction", text: direction });
		const cards = grid(sec, layout);
		const els = list.map((g) => card(cards, g, input.tasks, input, mode));
		// in a manual order each card gets a grip to drag it to another place in this section
		if (layout.sortBy === "manual" && list.length > 1 && !input.query) {
			const keys = list.map((g) => g.key);
			els.forEach((el, index) => {
				const grip = createSpan({ cls: "tdt-goal-grip", attr: { "aria-label": t("goals.drag"), title: t("goals.drag") } });
				setIcon(grip, "grip-vertical");
				el.find(".tdt-goal-top")?.prepend(grip);
				dragCard(grip, el, els, index, (target, where) => {
					const next = moveInOrder(keys, input.order, keys[index], keys[target], where);
					if (next !== input.order) input.setOrder(next);
				});
			});
		}
	};

	if (layout.groupBy === "status") {
		for (const group of groupGoals(goals, "status")) section(groupLabel("status", group, input.people), group.goals, group.key === "active" ? "normal" : "paused");
		return;
	}

	const active = goals.filter((g) => g.status === "active");
	const paused = goals.filter((g) => g.status === "paused");
	// the few that matter this quarter go first; with a focus set, the rest step back
	const focus = active.filter((g) => g.focus).slice(0, FOCUS_MAX);
	if (focus.length) section(t("goals.focusTitle"), focus, "focus");
	for (const group of groupGoals(active.filter((g) => !focus.includes(g)), layout.groupBy)) {
		const direction = layout.groupBy === "area" && group.key ? input.areas.find((a) => a.key === norm(group.key))?.direction : undefined;
		section(layout.groupBy === "none" ? null : groupLabel(layout.groupBy, group, input.people), group.goals, focus.length ? "dim" : "normal", direction);
	}
	if (paused.length) section(t("goals.paused"), paused, "paused");
	const completed = goals.filter((g) => g.status === "completed");
	if (completed.length) section(t("goals.status.completed"), completed, "paused");
	const abandoned = goals.filter((g) => g.status === "abandoned");
	if (abandoned.length) section(t("goals.status.abandoned"), abandoned, "paused");
	if (!input.query) renderClosedToggles(root, all, layout, input.setLayout);
}

/**
 * "Show paused (N)", "Show completed (N)" and "Show abandoned (N)" under the goals, like the task lists have.
 * A button only appears when there is something to show or hide. Grouped by status there are none.
 */
export function renderClosedToggles(parent: HTMLElement, all: Goal[], layout: GoalsLayout, setLayout: (next: GoalsLayout) => void): void {
	if (layout.groupBy === "status") return;
	const box = parent.createDiv({ cls: "tdt-settled-toggles" });
	const toggle = (status: "paused" | "completed" | "abandoned", on: boolean, icon: string, patch: Partial<GoalsLayout>): void => {
		const n = all.filter((g) => g.status === status).length;
		if (!on && !n) return;
		const b = box.createEl("button", { cls: `tdt-link-btn tdt-show-${status}`, type: "button" });
		setIcon(b.createSpan({ cls: "tdt-ico" }), icon);
		b.createSpan({ text: on ? t(`goals.hide.${status}`) : t(`goals.show.${status}`, n) });
		b.addEventListener("click", () => setLayout({ ...layout, ...patch }));
	};
	toggle("paused", layout.showPaused, statusIcon("paused"), { showPaused: !layout.showPaused });
	toggle("completed", layout.showCompleted, "check-circle-2", { showCompleted: !layout.showCompleted });
	toggle("abandoned", layout.showAbandoned, "ban", { showAbandoned: !layout.showAbandoned });
	if (!box.childElementCount) box.remove();
}

/**
 * Drag a key result by its checkbox to reorder the list. A click still ticks it; moving the pointer a few
 * pixels turns it into a drag: the row follows the pointer, the others make room, and letting go asks
 * for the new position. Works with a mouse and with touch.
 */
function dragToReorder(box: HTMLInputElement, rows: HTMLElement[], from: number, move: (to: number) => void): void {
	const THRESHOLD = 4;
	let swallowClick = false;
	// the click that ends a drag must not also tick the box
	box.addEventListener("click", (e) => {
		if (!swallowClick) return;
		e.preventDefault();
		e.stopImmediatePropagation();
	});
	box.addEventListener("pointerdown", (e) => {
		if (e.pointerType === "mouse" && e.button !== 0) return;
		box.setPointerCapture(e.pointerId);
		const row = rows[from];
		const rects = rows.map((r) => r.getBoundingClientRect());
		const step = rects[from].height;
		const y0 = e.clientY;
		let dragging = false;
		let to = from;
		const start = () => {
			dragging = true;
			row.addClass("is-dragging");
			rows.forEach((r, i) => i !== from && r.addClass("is-shifting"));
		};
		const onMove = (m: PointerEvent) => {
			const dy = m.clientY - y0;
			if (!dragging) {
				if (Math.abs(dy) < THRESHOLD) return;
				start();
			}
			row.style.transform = `translateY(${dy}px)`;
			// where the dragged row's middle now sits among the others
			const middle = rects[from].top + step / 2 + dy;
			to = rects.filter((r, i) => i !== from && r.top + r.height / 2 < middle).length;
			rows.forEach((r, i) => {
				if (i === from) return;
				const shift = from < to && i > from && i <= to ? -step : from > to && i >= to && i < from ? step : 0;
				r.style.transform = shift ? `translateY(${shift}px)` : "";
			});
		};
		const onUp = () => {
			box.removeEventListener("pointermove", onMove);
			box.removeEventListener("pointerup", onUp);
			box.removeEventListener("pointercancel", onUp);
			if (!dragging) return;
			row.removeClass("is-dragging");
			for (const r of rows) {
				r.removeClass("is-shifting");
				r.setCssProps({ transform: "" });
			}
			swallowClick = true;
			window.setTimeout(() => (swallowClick = false), 0);
			if (to !== from) move(to);
		};
		box.addEventListener("pointermove", onMove);
		box.addEventListener("pointerup", onUp);
		box.addEventListener("pointercancel", onUp);
	});
}

/** The goal's key results: tick, reword, reorder, remove and add them here; the note stays the place they are kept. */
function renderKeyResults(parent: HTMLElement, input: GoalBannerInput): void {
	const block = parent.createDiv({ cls: "tdt-goal-krs" });
	const head = block.createDiv({ cls: "tdt-goal-krs-head" });
	head.createDiv({ cls: "tdt-goal-area-name", text: t("goals.keyResults") });
	conceptHelpButton(head, "kr");
	block.createDiv({ cls: "tdt-goal-meta", text: t("goals.kr.hint") });
	const rows: HTMLElement[] = [];
	for (const [index, kr] of (input.goal.keyResults ?? []).entries()) {
		const row = block.createDiv({ cls: `tdt-goal-kr is-${kr.state}` });
		rows.push(row);
		const box = row.createEl("input", { type: "checkbox", attr: { "aria-label": kr.text } });
		box.checked = kr.state === "done";
		box.addEventListener("change", () => input.toggleKeyResult(kr));
		dragToReorder(box, rows, index, (to) => input.moveKeyResult(kr, to));
		const label = row.createEl("button", { cls: "tdt-goal-kr-text", type: "button", text: kr.text, attr: { title: t("goals.kr.edit") } });
		label.addEventListener("click", () => {
			const edit = createEl("input", { type: "text", cls: "tdt-goal-kr-input", value: kr.text });
			label.replaceWith(edit);
			edit.focus();
			edit.select();
			let done = false;
			const finish = (save: boolean) => {
				if (done) return;
				done = true;
				const next = edit.value.trim();
				if (save && next && next !== kr.text) input.editKeyResult(kr, next);
				else edit.replaceWith(label);
			};
			edit.addEventListener("keydown", (e) => {
				if (e.isComposing) return;
				if (e.key === "Enter") finish(true);
				else if (e.key === "Escape") finish(false);
			});
			edit.addEventListener("blur", () => finish(true));
		});
		const drop = row.createEl("button", { cls: "clickable-icon tdt-goal-kr-remove", type: "button", attr: { "aria-label": t("goals.kr.remove") } });
		setIcon(drop, "x");
		drop.addEventListener("click", () => input.removeKeyResult(kr));
	}
	// a quiet "+ Add key result" that turns into the field only when asked for
	const addBtn = block.createEl("button", { cls: "tdt-goal-kr-add", type: "button" });
	setIcon(addBtn.createSpan({ cls: "tdt-ico" }), "plus");
	addBtn.createSpan({ text: t("goals.kr.addBtn") });
	addBtn.addEventListener("click", () => {
		const field = createEl("input", { type: "text", cls: "tdt-goal-kr-input", attr: { placeholder: t("goals.kr.add") } });
		addBtn.replaceWith(field);
		field.focus();
		let done = false;
		const finish = (save: boolean) => {
			if (done) return;
			done = true;
			const text = field.value.trim();
			if (save && text) input.addKeyResult(text);
			else field.replaceWith(addBtn);
		};
		field.addEventListener("keydown", (e) => {
			if (e.isComposing) return;
			if (e.key === "Enter") finish(true);
			else if (e.key === "Escape") finish(false);
		});
		field.addEventListener("blur", () => finish(true));
	});
}

/** Body of one goal: cover, why, progress, key results, what needs a decision. Edit and Open note sit in the page header; its tasks and then its habits follow below. */
export function renderGoalBanner(el: HTMLElement, input: GoalBannerInput): void {
	const box = el.createDiv({ cls: "tdt-goal-banner" });
	if (input.coverSrc) {
		const frame = box.createDiv({ cls: "tdt-goal-cover" });
		const img = frame.createEl("img", { attr: { src: input.coverSrc, alt: "" } });
		if (input.goal.coverPos) img.style.objectPosition = formatCoverPosition(input.goal.coverPos);
	}
	const bits = [input.goal.area, t(`goals.status.${input.goal.status}`)].filter(Boolean);
	if (bits.length) box.createDiv({ cls: "tdt-goal-kicker", text: bits.join(" · ") });
	if (input.goal.assignee) {
		const who = box.createDiv({ cls: "tdt-goal-person" });
		input.people.avatar(who, input.goal.assignee);
		who.createSpan({ text: input.people.nameOf(input.goal.assignee) });
	}
	if (input.goal.why) box.createDiv({ cls: "tdt-goal-why", text: input.goal.why });
	metrics(box, input.goal, input.tasks, input.rhythm, input.todayS);
	renderKeyResults(box, input);
	signals(box, input.goal, input.tasks, input.todayS, input.setStatus);
}

export interface GoalHabitsInput {
	habits: LinkedHabit[];
	openHabit(id: string): void;
}

/** The goal's habits, after its tasks: "2 habits" in the same count style, then one row each. */
export function renderGoalHabits(el: HTMLElement, input: GoalHabitsInput): void {
	if (!input.habits.length) return;
	const block = el.createDiv({ cls: "tdt-goal-habits" });
	block.createDiv({ cls: "tdt-subtitle", text: input.habits.length === 1 ? t("goals.habits1") : t("goals.habits", input.habits.length) });
	for (const h of input.habits) {
		const row = h.id ? block.createEl("button", { cls: "tdt-goal-habit", type: "button" }) : block.createDiv({ cls: "tdt-goal-habit" });
		row.createSpan({ cls: "tdt-goal-habit-title", text: h.title });
		const rate = percent(h.rate30);
		row.createSpan({ cls: "tdt-goal-meta", text: `${streakText(h.streak, h.unit)} · ${rate}` });
		if (h.id) row.addEventListener("click", () => input.openHabit(h.id));
	}
}

export function renderGoalMissing(el: HTMLElement, back: () => void): void {
	const box = el.createDiv({ cls: "tdt-empty" });
	box.createEl("h3", { text: t("goals.notfound") });
	const b = box.createEl("button", { cls: "tdt-link-btn", type: "button" });
	setIcon(b.createSpan({ cls: "tdt-ico" }), "compass");
	b.createSpan({ text: t("nav.goals") });
	b.addEventListener("click", back);
}
