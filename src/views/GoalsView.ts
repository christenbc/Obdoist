import { setIcon } from "obsidian";
import type { Goal } from "../goals";
import { alignsTo } from "../goals";
import { t } from "../i18n";
import type { Task } from "../model";

export interface GoalsPageInput {
	goals: Goal[];
	tasks: Task[];
	folder: string;
	open(goal: Goal): void;
	setProgress(goal: Goal, progress: number): void;
	edit(goal: Goal): void;
	create(): void;
	/** resolved cover image, when the note has one */
	coverSrc(goal: Goal): string | undefined;
}

export interface LinkedHabit {
	id: string;
	title: string;
	streak: number;
	unit: "day" | "week" | "month";
	rate30: number | null;
}

export interface GoalBannerInput {
	goal: Goal;
	tasks: Task[];
	habits: LinkedHabit[];
	setProgress(progress: number): void;
	openNote(): void;
	edit(): void;
	addTask(): void;
	openHabit(id: string): void;
	coverSrc?: string;
}

/** Whether the closed-goals block is unfolded. Kept across redraws of the page. */
let closedOpen = false;

const percent = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);

function span(n: number, unit: "day" | "week" | "month"): string {
	if (unit === "day") return n === 1 ? t("dash.day") : t("dash.days", n);
	if (unit === "week") return n === 1 ? t("habits.week") : t("habits.weeks", n);
	return n === 1 ? t("habits.month") : t("habits.months", n);
}

function openTasks(tasks: Task[], goal: Goal): Task[] {
	return tasks.filter((x) => !x.done && !x.cancelled && alignsTo(x, goal));
}

function countLine(tasks: Task[], goal: Goal): string {
	const open = openTasks(tasks, goal);
	const habits = open.filter((x) => x.recurrence).length;
	const plain = open.length - habits;
	const bits: string[] = [];
	if (plain) bits.push(plain === 1 ? t("goals.open1") : t("goals.open", plain));
	if (habits) bits.push(habits === 1 ? t("goals.habits1") : t("goals.habits", habits));
	return bits.join(" · ");
}

function meter(parent: HTMLElement, goal: Goal, set: (n: number) => void): void {
	const row = parent.createDiv({ cls: "tdt-goal-meter" });
	const input = row.createEl("input", { type: "range", attr: { min: "0", max: "100", value: String(goal.progress), "aria-label": t("goals.progress") } });
	const label = row.createSpan({ cls: "tdt-goal-pct", text: `${goal.progress}%` });
	input.addEventListener("input", () => label.setText(`${input.value}%`));
	input.addEventListener("change", () => {
		const n = Number(input.value);
		if (n !== goal.progress) set(n);
	});
	input.addEventListener("click", (e) => e.stopPropagation());
	input.addEventListener("keydown", (e) => e.stopPropagation());
}

function coverButton(parent: HTMLElement, src: string | undefined, label: string, onOpen: () => void): void {
	if (!src) return;
	const btn = parent.createEl("button", { cls: "tdt-goal-cover", type: "button", attr: { "aria-label": label } });
	btn.createEl("img", { attr: { src, alt: "" } });
	btn.addEventListener("click", onOpen);
}

function card(parent: HTMLElement, goal: Goal, tasks: Task[], input: GoalsPageInput, paused = false): void {
	const el = parent.createDiv({ cls: `tdt-goal-card${paused ? " is-paused" : ""}` });
	coverButton(el, input.coverSrc(goal), goal.note, () => input.open(goal));
	const top = el.createDiv({ cls: "tdt-goal-top" });
	const open = top.createEl("button", { cls: "tdt-goal-name", type: "button", text: goal.note });
	open.addEventListener("click", () => input.open(goal));
	const edit = top.createEl("button", { cls: "clickable-icon tdt-goal-edit", type: "button", attr: { "aria-label": t("goals.edit") } });
	setIcon(edit, "pencil");
	edit.addEventListener("click", (e) => {
		e.stopPropagation();
		input.edit(goal);
	});
	if (goal.status !== "activo") top.createSpan({ cls: "tdt-goal-status", text: t(`goals.status.${goal.status}`) });
	if (goal.why) el.createDiv({ cls: "tdt-goal-why", text: goal.why });
	meter(el, goal, (n) => input.setProgress(goal, n));
	const meta = countLine(tasks, goal);
	if (meta) el.createDiv({ cls: "tdt-goal-meta", text: meta });
}

function byArea(goals: Goal[]): { area: string; goals: Goal[] }[] {
	const map = new Map<string, Goal[]>();
	for (const g of goals) {
		const list = map.get(g.area) ?? [];
		list.push(g);
		map.set(g.area, list);
	}
	return [...map.entries()]
		.sort((a, b) => (a[0] === "" ? 1 : b[0] === "" ? -1 : a[0].localeCompare(b[0])))
		.map(([area, list]) => ({ area, goals: list }));
}

/** The goals page: active goals by area, paused ones dimmed, closed ones folded. */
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
	const active = input.goals.filter((g) => g.status === "activo");
	const paused = input.goals.filter((g) => g.status === "pausado");
	const closed = input.goals.filter((g) => g.status === "completado" || g.status === "abandonado");
	for (const group of byArea(active)) {
		const sec = root.createDiv({ cls: "tdt-goal-area" });
		sec.createDiv({ cls: "tdt-goal-area-name", text: group.area || t("goals.noArea") });
		for (const g of group.goals) card(sec, g, input.tasks, input);
	}
	if (paused.length) {
		const sec = root.createDiv({ cls: "tdt-goal-area" });
		sec.createDiv({ cls: "tdt-goal-area-name", text: t("goals.paused") });
		for (const g of paused) card(sec, g, input.tasks, input, true);
	}
	if (closed.length) {
		const sec = root.createDiv({ cls: "tdt-goal-area" });
		const head = sec.createEl("button", { cls: "tdt-goal-area-name tdt-goal-fold", type: "button" });
		setIcon(head.createSpan({ cls: "tdt-ico" }), closedOpen ? "chevron-down" : "chevron-right");
		head.createSpan({ text: t("goals.closed") });
		head.addEventListener("click", () => {
			closedOpen = !closedOpen;
			el.empty();
			renderGoals(el, input);
		});
		if (closedOpen) for (const g of closed) card(sec, g, input.tasks, input, true);
	}
}

/** Header of one goal: why, the progress you set by hand, its habits, then the task list below. */
export function renderGoalBanner(el: HTMLElement, input: GoalBannerInput): void {
	const box = el.createDiv({ cls: "tdt-goal-banner" });
	if (input.coverSrc) {
		const frame = box.createDiv({ cls: "tdt-goal-cover" });
		frame.createEl("img", { attr: { src: input.coverSrc, alt: "" } });
	}
	const bits = [input.goal.area, t(`goals.status.${input.goal.status}`)].filter(Boolean);
	if (bits.length) box.createDiv({ cls: "tdt-goal-kicker", text: bits.join(" · ") });
	if (input.goal.why) box.createDiv({ cls: "tdt-goal-why", text: input.goal.why });
	meter(box, input.goal, input.setProgress);
	const actions = box.createDiv({ cls: "tdt-goal-actions" });
	const edit = actions.createEl("button", { cls: "tdt-link-btn", type: "button" });
	setIcon(edit.createSpan({ cls: "tdt-ico" }), "pencil");
	edit.createSpan({ text: t("goals.edit") });
	edit.addEventListener("click", () => input.edit());
	const note = actions.createEl("button", { cls: "tdt-link-btn", type: "button" });
	setIcon(note.createSpan({ cls: "tdt-ico" }), "file-text");
	note.createSpan({ text: t("goals.openNote") });
	note.addEventListener("click", () => input.openNote());
	const add = actions.createEl("button", { cls: "tdt-link-btn", type: "button" });
	setIcon(add.createSpan({ cls: "tdt-ico" }), "plus");
	add.createSpan({ text: t("addTask") });
	add.addEventListener("click", () => input.addTask());
	if (!input.habits.length) return;
	const block = box.createDiv({ cls: "tdt-goal-habits" });
	block.createDiv({ cls: "tdt-goal-area-name", text: t("goals.linkedHabits") });
	for (const h of input.habits) {
		const row = h.id ? block.createEl("button", { cls: "tdt-goal-habit", type: "button" }) : block.createDiv({ cls: "tdt-goal-habit" });
		row.createSpan({ cls: "tdt-goal-habit-title", text: h.title });
		const rate = percent(h.rate30);
		row.createSpan({ cls: "tdt-goal-meta", text: `${span(h.streak, h.unit)} · ${rate}` });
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
