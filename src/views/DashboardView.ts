import { setIcon } from "obsidian";
import { formatDuration, labelColor } from "../codec";
import { applyColor } from "../colors";
import { buildDashboard, isSomeoneElses, type Clash, type Dashboard, type DashBlock, type DashInput, type DashLists, type DayLoad, type FocusItem, type Hygiene, type NowStats, type PersonLoad, type ProjectHealth, type Review, type Rhythm } from "../dashboard";
import { goalSignals, goalTime, paceTone, weekAlignment } from "../goals";
import { overdueTasks } from "../filters";
import { plainTitle } from "../parentmatch";
import { formatDateLabel, parseYmd } from "../dates";
import { renderInline } from "../inline";
import { locale, t } from "../i18n";
import type { NavTarget, Task } from "../model";
import { avatarCircle, type AvatarEnv } from "./Avatar";
import { openDashTaskList } from "./DashTaskList";
import { endPhrase } from "./GoalsView";
import { renderGraph, type GraphMemo } from "./GraphView";
import { rescheduleButton } from "./Reschedule";
import { renderRow, type UICtx } from "./TaskRow";

/** How many tasks "What to do now" lists, and projects show before "See all". */
const FOCUS_MAX = 5;
const PROJECTS_MAX = 6;

/** What the page keeps between redraws: completing a task draws it again. */
export interface DashState {
	allProjects: boolean;
	graph: GraphMemo;
}

export interface DashOpts {
	go: (nav: NavTarget) => void;
	hidden: DashBlock[];
	state: DashState;
}

/**
 * The day at a glance: what to do now, then the work drawn as charts. Every figure is written next to its
 * shape, since a phone has no tooltip, and opens the tasks behind it. Tasks are changed through their rows only.
 */
export function renderDashboard(el: HTMLElement, input: DashInput, ctx: UICtx, opts: DashOpts): void {
	const data = buildDashboard(input);
	const { go } = opts;
	const env: AvatarEnv = ctx;
	const root = el.createDiv({ cls: "tdt-dash" });
	const labels = { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") };
	const nice = (d: string) => formatDateLabel(d, input.today, labels, locale());

	if (data.empty) {
		root.createDiv({ cls: "tdt-dash-note", text: t("dash.empty") });
		return;
	}

	const shows = (block: DashBlock) => !opts.hidden.includes(block);
	if (shows("focus")) renderFocus(root, data.focus, ctx, go);
	if (shows("open")) {
		renderOpenWork(root, data, ctx, go);
		renderAlerts(root, data.now, go);
	}
	// side by side when the pane is wide, one after the other when it is not
	const cols = root.createDiv({ cls: "tdt-dash-cols" });
	const left = cols.createDiv({ cls: "tdt-dash-colwrap" });
	const right = cols.createDiv({ cls: "tdt-dash-colwrap" });
	if (shows("week")) renderWeek(left, data, input.capacity ?? 0, nice, ctx, go);
	if (shows("goals")) renderWeekGoals(left, input, go);
	if (shows("people") && data.team) renderPeople(left, data.people, data.imbalance, data.unassignedDeadlines, env);
	if (shows("projects")) renderProjects(right, data.projects, data.team, nice, opts);
	if (shows("rhythm")) renderRhythm(right, data.rhythm, data.review, nice, go);
	if (shows("hygiene")) renderHygiene(right, data.hygiene, data.lists, ctx, go);
	for (const col of [left, right]) if (!col.childElementCount) col.remove();
	if (!cols.childElementCount) cols.remove();
	if (shows("graph")) renderGraphBlock(root, input, data.projects, go, env, opts.state.graph);
	if (!root.childElementCount) root.createDiv({ cls: "tdt-dash-note", text: t("dash.allHidden") });
}

function renderFocus(root: HTMLElement, focus: FocusItem[], ctx: UICtx, go: (nav: NavTarget) => void): void {
	const block = section(root, "zap", t("dash.focus"));
	const head = block.querySelector<HTMLElement>(".tdt-dash-h")!;
	head.createSpan({ cls: "tdt-spacer" });
	// this block is about my day: other people's overdue tasks are not mine to move from here
	const me = ctx.plugin.settings.me;
	rescheduleButton(head, ctx, overdueTasks(ctx.visible, ctx.todayS).filter((task) => !isSomeoneElses(task, me)));
	if (!focus.length) {
		block.createDiv({ cls: "tdt-dash-note", text: t("dash.focusEmpty") });
		return;
	}
	const list = block.createDiv({ cls: "tdt-dash-focus" });
	for (const item of focus.slice(0, FOCUS_MAX)) renderRow(list, item.task, ctx, { why: { text: t(`dash.why.${item.reason}`), tone: item.reason } });
	const rest = focus.length - FOCUS_MAX;
	if (rest <= 0) return;
	const more = block.createEl("button", { cls: "tdt-dash-more", type: "button", text: t("dash.focusMore", rest) });
	more.addEventListener("click", () => openDashTaskList(ctx, more, t("dash.focus"), focus.slice(FOCUS_MAX).map((f) => f.task)));
}

function renderWeekGoals(root: HTMLElement, input: DashInput, go: (nav: NavTarget) => void): void {
	if (!input.goals?.length) return;
	const week = weekAlignment(input.goals, input.tasks, input.today, input.weekStart);
	if (!week.goals.length) return;
	const block = section(root, "compass", t("dash.weekGoals"));
	for (const row of week.goals) {
		const { goal } = row;
		const n = row.tasks.length + row.habits.length;
		const text = n === 0 ? t("goals.nothingWeek") : [row.tasks.length ? (row.tasks.length === 1 ? t("goals.open1") : t("goals.open", row.tasks.length)) : "", row.habits.length ? (row.habits.length === 1 ? t("goals.habits1") : t("goals.habits", row.habits.length)) : ""].filter(Boolean).join(" · ");
		const el = block.createEl("button", { cls: "tdt-goal-week", type: "button" });
		el.addEventListener("click", () => go({ type: "goal", name: goal.note }));
		const top = el.createSpan({ cls: "tdt-goal-week-top" });
		top.createSpan({ cls: "tdt-goal-week-name", text: goal.note });
		top.createSpan({ cls: "tdt-goal-week-n", text });
		// a goal without key results has no progress to draw
		const tone = goal.krTotal ? paceTone(goal.progress, goalTime(goal, input.today)) : undefined;
		if (goal.krTotal) {
			const bar = el.createSpan({ cls: "tdt-goal-week-bar" });
			const track = bar.createSpan({ cls: `tdt-track${tone ? ` is-${tone}` : ""}` });
			track.createSpan({ attr: { style: `width: ${Math.max(0, Math.min(100, goal.progress))}%` } });
			bar.createSpan({ cls: "tdt-goal-week-pct", text: `${goal.progress}%` });
		}
		const signal = goalSignals(goal, input.tasks, input.today);
		const notes = [
			tone ? t(`goals.pace.${tone}`) : "",
			signal.endsIn !== undefined ? endPhrase(goal, input.today, signal.endsIn) : "",
			signal.quiet ? t("goals.quiet.title") : "",
		].filter(Boolean);
		if (notes.length) el.createSpan({ cls: `tdt-goal-week-note${signal.behind || tone === "red" ? " is-warn" : ""}`, text: notes.join(" · ") });
	}
	if (!week.unaligned.length) return;
	const note = block.createDiv({ cls: "tdt-dash-note" });
	note.createDiv({ text: week.unaligned.length === 1 ? t("dash.unaligned1") : t("dash.unaligned", week.unaligned.length) });
	const shown = week.unaligned.slice(0, 4);
	const rest = week.unaligned.length - shown.length;
	const names = shown.map((task) => plainTitle(task.title)).join(", ");
	note.createDiv({ text: rest ? `${names} ${t("dash.more", rest)}` : names });
}

interface WorkPart {
	n: number;
	cls: string;
	label: string;
	title: string;
	open: (at: HTMLElement) => void;
}

function renderOpenWork(root: HTMLElement, data: Dashboard, ctx: UICtx, go: (nav: NavTarget) => void): void {
	const { now, lists } = data;
	const open = data.hygiene.open;
	const to = (nav: NavTarget) => () => go(nav);
	const all: WorkPart[] = [
		{ n: now.overdue, cls: "is-due", label: t("dash.overdue"), title: now.oldestOverdueDays === null ? t("dash.overdue") : `${t("dash.overdue")} · ${ago(now.oldestOverdueDays)}`, open: to({ type: "filter", id: "overdue" }) },
		{ n: now.today, cls: "is-now", label: t("dash.today"), title: now.todayTimed ? `${t("dash.today")} · ${t("dash.todayTimed", now.todayTimed)}` : t("dash.today"), open: to({ type: "today" }) },
		{ n: Math.max(0, now.next7 - now.today), cls: "is-soon", label: t("dash.rest"), title: now.next7Minutes ? `${t("dash.rest")} · ${formatDuration(now.next7Minutes)}` : t("dash.rest"), open: to({ type: "upcoming" }) },
		{ n: lists.later.length, cls: "is-later", label: t("dash.later"), title: t("dash.later"), open: (at) => openDashTaskList(ctx, at, t("dash.later"), lists.later) },
		{ n: now.noDate, cls: "is-none", label: t("noDate"), title: t("noDate"), open: to({ type: "filter", id: "nodate" }) },
	];
	const parts = all.filter((p) => p.n > 0);
	if (!parts.length && !now.p1) return;

	const block = section(root, "chart-pie", t("dash.openWork"));
	const hero = block.createDiv({ cls: "tdt-hero" });
	if (parts.length) {
		const wrap = hero.createDiv({ cls: "tdt-stack-wrap" });
		// the legend below says the same in words, so the bar is not announced or tabbed through twice
		const bar = wrap.createDiv({ cls: "tdt-stack", attr: { "aria-hidden": "true" } });
		const legend = wrap.createDiv({ cls: "tdt-legend" });
		for (const part of parts) {
			const seg = bar.createEl("button", { cls: `tdt-stack-seg ${part.cls}`, type: "button", attr: { tabindex: "-1", title: `${part.title} · ${part.n}` } });
			seg.style.setProperty("--n", String(part.n));
			seg.addEventListener("click", () => part.open(seg));
			const item = legend.createEl("button", { cls: "tdt-legend-i", type: "button", attr: { title: part.title } });
			item.createSpan({ cls: `tdt-swatch ${part.cls}` });
			item.createSpan({ text: part.label });
			item.createSpan({ cls: "tdt-legend-n", text: String(part.n) });
			item.addEventListener("click", () => part.open(item));
		}
	}
	if (open > 0 && now.p1 > 0) {
		const ring = hero.createEl("button", { cls: "tdt-ring is-p1", type: "button" });
		ring.style.setProperty("--p", String(Math.round((100 * now.p1) / open)));
		ring.setAttr("title", t("dash.progress", now.p1, open));
		ring.addEventListener("click", () => go({ type: "filter", id: "p1" }));
		const hole = ring.createSpan({ cls: "tdt-ring-hole" });
		hole.createSpan({ text: `${Math.round((100 * now.p1) / open)}%` });
		hole.createSpan({ text: "P1" });
	}
}

function renderAlerts(root: HTMLElement, now: NowStats, go: (nav: NavTarget) => void): void {
	const alerts = root.createDiv({ cls: "tdt-dash-alerts" });
	if (now.inbox) {
		const age = now.oldestInboxDays;
		const text = age === null ? t("dash.alert.inbox", now.inbox) : age === 1 ? t("dash.alert.inboxOld1", now.inbox) : t("dash.alert.inboxOld", now.inbox, age);
		const pill = alerts.createEl("button", { cls: "tdt-dash-alert", type: "button", text });
		pill.addEventListener("click", () => go({ type: "inbox" }));
	}
	const chip = (n: number, text: string, nav: NavTarget) => {
		if (!n) return;
		alerts.createEl("button", { cls: "tdt-dash-alert", type: "button", text }).addEventListener("click", () => go(nav));
	};
	chip(now.shouldHaveStarted, t("dash.alert.started", now.shouldHaveStarted), { type: "filter", id: "started" });
	chip(now.blockingPath, t("dash.alert.blocking", now.blockingPath), { type: "filter", id: "blocking" });
	if (!alerts.childElementCount) alerts.remove();
}

function renderProjects(root: HTMLElement, projects: ProjectHealth[], team: boolean, nice: (d: string) => string, { go, state }: DashOpts): void {
	const block = section(root, "hash", t("dash.projects"));
	if (!projects.length) {
		block.createDiv({ cls: "tdt-dash-note", text: t("dash.projectsEmpty") });
		return;
	}
	const list = block.createDiv({ cls: "tdt-dash-projects" });
	projects.forEach((project, i) => {
		const button = list.createEl("button", { cls: "tdt-dash-project", type: "button" });
		button.addEventListener("click", () => go({ type: "project", name: project.name }));
		if (i >= PROJECTS_MAX) button.addClass("is-extra");
		const top = button.createDiv({ cls: "tdt-dash-project-top" });
		top.createSpan({ cls: `tdt-health is-${project.health}`, attr: { "aria-hidden": "true" } });
		top.createSpan({ cls: "tdt-dash-project-name", text: project.name });
		button.createDiv({ cls: "tdt-dash-meta", text: projectLine(project, team, nice) });
		if (project.progress !== null) {
			const bar = button.createDiv({ cls: `tdt-track is-${project.health}` });
			bar.createSpan({ attr: { style: `width: ${Math.round(project.progress * 100)}%` } });
		}
		if (project.sections.length) {
			const row = button.createDiv({ cls: "tdt-minis" });
			for (const s of project.sections) {
				const mini = row.createSpan({ cls: "tdt-mini", attr: { title: s.progress === null ? s.name : `${s.name} · ${Math.round(s.progress * 100)}%` } });
				const track = mini.createSpan({ cls: `tdt-track is-${s.health}` });
				if (s.progress !== null) track.createSpan({ attr: { style: `width: ${Math.round(s.progress * 100)}%` } });
				mini.createSpan({ cls: "tdt-mini-l", text: s.name });
			}
		}
	});
	if (projects.length <= PROJECTS_MAX) return;
	const more = block.createEl("button", { cls: "tdt-dash-more", type: "button" });
	const sync = () => {
		list.toggleClass("is-all", state.allProjects);
		more.setText(state.allProjects ? t("dash.fewer") : t("dash.allProjects", projects.length));
		more.setAttr("aria-expanded", String(state.allProjects));
	};
	more.addEventListener("click", () => {
		state.allProjects = !state.allProjects;
		sync();
	});
	sync();
}

function renderGraphBlock(root: HTMLElement, input: DashInput, projects: ProjectHealth[], go: (nav: NavTarget) => void, env: AvatarEnv, memo: GraphMemo): void {
	const block = section(root, "network", t("dash.graph"));
	renderGraph(
		block,
		{
			tasks: input.tasks,
			projects: input.projects,
			members: input.members,
			goals: input.goals ?? [],
			parentOf: input.parentOf ?? (() => undefined),
			today: input.today,
			health: new Map(projects.map((p) => [p.name, p.health])),
			inboxLabel: t("nav.inbox"),
		},
		go,
		env,
		memo,
	);
}

function renderPeople(
	root: HTMLElement,
	people: PersonLoad[],
	imbalance: { kind: "minutes" | "p1"; heavyKey: string; lightKey: string } | null,
	unassignedDeadlines: number,
	env: AvatarEnv,
): void {
	const block = section(root, "users", t("dash.team"));
	if (imbalance) {
		const name = (key: string) => people.find((p) => p.key === key)?.name || key;
		block.createDiv({
			cls: "tdt-dash-note",
			text: t(imbalance.kind === "minutes" ? "dash.imbalance.min" : "dash.imbalance.p1", name(imbalance.heavyKey), name(imbalance.lightKey)),
		});
	}
	if (unassignedDeadlines) block.createDiv({ cls: "tdt-dash-note", text: counted(unassignedDeadlines, "dash.orphan1", "dash.orphan") });
	const useMin = people.some((p) => p.weekMinutes > 0);
	const max = Math.max(1, ...people.map((p) => (useMin ? p.weekMinutes : p.open)));
	for (const person of people) {
		const member = person.key ? env.plugin.index.members.find((m) => m.key === person.key) : undefined;
		const row = member ? block.createEl("button", { cls: "tdt-hbar", type: "button" }) : block.createDiv({ cls: "tdt-hbar" });
		if (member) env.owner.registerDomEvent(row, "click", (e) => void env.app.workspace.openLinkText(member.path, "", e.ctrlKey || e.metaKey));
		const value = useMin ? person.weekMinutes : person.open;
		const bits = [
			person.name || t("dash.unassigned"),
			person.weekMinutes ? formatDuration(person.weekMinutes) : "",
			person.overdue ? counted(person.overdue, "dash.chip.overdue1", "dash.chip.overdue") : "",
			person.p1 ? `P1 ${person.p1}` : "",
		].filter(Boolean);
		row.setAttr("title", bits.join(" · "));
		const name = row.createSpan({ cls: "tdt-hbar-l" });
		const who = member?.note ?? person.name;
		if (who) avatarCircle(name, env.plugin, who, { small: true });
		name.createSpan({ cls: "tdt-hbar-name", text: person.name || t("dash.unassigned") });
		const track = row.createSpan({ cls: "tdt-hbar-track" });
		track.createSpan({
			cls: "tdt-hbar-fill",
			attr: { style: `width: ${(value / max) * 100}%; background: ${person.overdue ? "var(--tdt-red)" : person.color || "var(--text-faint)"}` },
		});
		row.createSpan({ cls: "tdt-hbar-n", text: useMin && person.weekMinutes ? formatDuration(person.weekMinutes) : "" });
	}
}

function renderRhythm(root: HTMLElement, rhythm: Rhythm, review: Review, nice: (d: string) => string, go: (nav: NavTarget) => void): void {
	const block = section(root, "activity", t("dash.rhythm"));
	const max = Math.max(1, ...rhythm.days.map((d) => d.completed));
	const spark = block.createDiv({ cls: "tdt-spark", attr: { role: "img", "aria-label": t("dash.rhythm") } });
	rhythm.days.forEach((day, i) => {
		const h = day.completed ? Math.max(4, Math.round((day.completed / max) * 72)) : 2;
		spark.createSpan({
			cls: i === rhythm.days.length - 1 ? "is-today" : "",
			attr: { style: `height: ${h}px`, title: `${nice(day.date)} · ${day.completed}` },
		});
	});
	if (rhythm.streak) {
		block.createDiv({ cls: "tdt-dash-note", text: `${t("dash.streak")} ${rhythm.streak === 1 ? t("dash.day") : t("dash.days", rhythm.streak)}` });
	}
	const charts = block.createDiv({ cls: "tdt-dash-charts" });
	const left = charts.createDiv({ cls: "tdt-hbar-col" });
	if (rhythm.created || rhythm.completed) {
		hbar(left, [
			{ label: t("dash.entered"), value: rhythm.created, cls: "is-in" },
			{ label: t("dash.exited"), value: rhythm.completed, nav: { type: "completed" } },
		], go);
	}
	if (rhythm.thisWeekDone || rhythm.lastWeekDone || rhythm.thisWeekMinutes || rhythm.lastWeekMinutes) {
		const useMin = !!(rhythm.thisWeekMinutes || rhythm.lastWeekMinutes);
		hbar(left, [
			{ label: t("dash.thisWeek"), value: useMin ? rhythm.thisWeekMinutes : rhythm.thisWeekDone, text: useMin ? formatDuration(rhythm.thisWeekMinutes) : String(rhythm.thisWeekDone || "") },
			{ label: t("dash.lastWeek"), value: useMin ? rhythm.lastWeekMinutes : rhythm.lastWeekDone, text: useMin ? formatDuration(rhythm.lastWeekMinutes) : String(rhythm.lastWeekDone || ""), cls: "is-in" },
		], go);
	}
	if (rhythm.onTimeSample) {
		const pct = Math.round((100 * rhythm.onTime) / rhythm.onTimeSample);
		const ring = charts.createDiv({ cls: "tdt-ring", attr: { title: `${t("dash.onTimeHint")} ${t("dash.onTimeOf", rhythm.onTime, rhythm.onTimeSample)}` } });
		ring.style.setProperty("--p", String(pct));
		const hole = ring.createSpan({ cls: "tdt-ring-hole" });
		hole.createSpan({ text: `${pct}%` });
		hole.createSpan({ text: t("dash.onTime") });
	}
	if (!left.childElementCount && !charts.querySelector(".tdt-ring")) charts.remove();
	const recent: string[] = [];
	if (review.advancedProjects.length) {
		const shown = review.advancedProjects.slice(0, 4);
		const rest = review.advancedProjects.length - shown.length;
		recent.push(t("dash.advanced", rest ? `${shown.join(", ")} ${t("dash.more", rest)}` : shown.join(", ")));
	}
	if (review.comments) recent.push(review.comments === 1 ? t("dash.commentLine1") : t("dash.commentLine", review.comments));
	if (recent.length) block.createDiv({ cls: "tdt-dash-note", text: `${t("dash.review")}: ${recent.join(" · ")}` });
}

/** Height of a day's column, in px. The CSS track is as tall. */
const DAY_H = 88;

function renderWeek(root: HTMLElement, data: Dashboard, capacity: number, nice: (d: string) => string, ctx: UICtx, go: (nav: NavTarget) => void): void {
	const { week, clashes, deadlinesThisWeek: deadlines } = data;
	const block = section(root, "calendar", t("dash.week"));
	// hours when something has them to compare; otherwise the number of tasks
	const hasEvents = week.some((d) => d.events > 0);
	const byMinutes = week.some((d) => d.minutes > 0) || (capacity > 0 && hasEvents);
	const max = Math.max(1, byMinutes ? capacity : 0, ...week.map((d) => (byMinutes ? d.minutes + d.events : d.tasks)));
	const px = (n: number) => (n ? Math.max(4, Math.round((n / max) * DAY_H)) : 0);
	const days = block.createDiv({ cls: "tdt-dash-days" });
	if (byMinutes && capacity) days.style.setProperty("--cap", `${Math.round((capacity / max) * DAY_H)}px`);
	for (const day of week) renderDay(days, day, byMinutes, capacity, px, nice, ctx, day.date === week[0].date);

	if (byMinutes && (hasEvents || capacity)) {
		const legend = block.createDiv({ cls: "tdt-legend" });
		const key = (cls: string, text: string) => {
			const item = legend.createSpan({ cls: "tdt-legend-i" });
			item.createSpan({ cls: `tdt-swatch ${cls}` });
			item.createSpan({ text });
		};
		key("is-now", t("dash.tasks"));
		if (hasEvents) key("is-event", t("dash.events"));
		if (capacity) key("is-cap", t("dash.limit", formatDuration(capacity)));
	}
	const unsized = week.reduce((n, d) => n + d.unsized, 0);
	if (byMinutes && unsized) block.createDiv({ cls: "tdt-dash-note", text: counted(unsized, "dash.unsized1", "dash.unsized") });
	if (byMinutes && !capacity) block.createDiv({ cls: "tdt-dash-note", text: t("dash.limitHint") });
	if (clashes.length) {
		const list = block.createDiv({ cls: "tdt-dash-clashes" });
		for (const clash of clashes.slice(0, 3)) renderClash(list, clash, nice, ctx);
		if (clashes.length > 3) list.createDiv({ text: t("dash.clashMore", clashes.length - 3) });
	}
	if (deadlines) {
		const button = block.createEl("button", { cls: "tdt-dash-alert", type: "button" });
		button.setText(counted(deadlines, "dash.deadlinesWeek1", "dash.deadlinesWeek"));
		button.addEventListener("click", () => go({ type: "filter", id: "deadline" }));
	}
}

/** One day: its load over the bar, the calendar under the tasks, and what does not fit under the name. */
function renderDay(parent: HTMLElement, day: DayLoad, byMinutes: boolean, capacity: number, px: (n: number) => number, nice: (d: string) => string, ctx: UICtx, isToday: boolean): void {
	const total = day.minutes + day.events;
	const label = [
		nice(day.date),
		day.tasks ? (day.tasks === 1 ? t("goals.open1") : t("goals.open", day.tasks)) : "",
		day.minutes ? `${t("dash.tasks")} ${formatDuration(day.minutes)}` : "",
		byMinutes && day.events ? `${t("dash.events")} ${formatDuration(day.events)}` : "",
		day.over ? t("dash.over", formatDuration(day.over)) : "",
	].filter(Boolean).join(" · ");
	const cls = `tdt-dash-day${day.over ? " is-over" : day.clashes ? " is-clash" : ""}${isToday ? " is-today" : ""}`;
	const col = day.tasks ? parent.createEl("button", { cls, type: "button" }) : parent.createDiv({ cls });
	col.setAttr("aria-label", label);
	col.setAttr("title", label);
	const value = byMinutes ? (total ? formatDuration(total) : "") : day.tasks ? String(day.tasks) : "";
	col.createSpan({ cls: "tdt-dash-day-v", text: value || "\u00a0" });
	const bar = col.createSpan({ cls: `tdt-dash-col${byMinutes && capacity ? " has-cap" : ""}` });
	if (byMinutes ? day.minutes : day.tasks) bar.createSpan({ cls: "tdt-dash-fill", attr: { style: `height: ${px(byMinutes ? day.minutes : day.tasks)}px` } });
	if (byMinutes && day.events) bar.createSpan({ cls: "tdt-dash-fill is-event", attr: { style: `height: ${px(day.events)}px` } });
	col.createSpan({ cls: "tdt-dash-day-l", text: new Intl.DateTimeFormat(locale(), { weekday: "short" }).format(parseYmd(day.date)).replace(/\.$/, "") });
	if (day.over) col.createSpan({ cls: "tdt-dash-day-over", text: `+${formatDuration(day.over)}` });
	if (!day.tasks) return;
	const hint = byMinutes && day.unsized ? counted(day.unsized, "dash.unsized1", "dash.unsized") : undefined;
	col.addEventListener("click", () => openDashTaskList(ctx, col, nice(day.date), day.list, hint));
}

/** Date, then each task title, so a `[[link]]` inside a title opens that note. */
function renderClash(parent: HTMLElement, clash: Clash, nice: (d: string) => string, env: AvatarEnv): void {
	const line = parent.createDiv();
	for (const bit of t("dash.clashPair", "\uE000", "\uE001", "\uE002").split(/([\uE000-\uE002])/)) {
		if (bit === "\uE000") line.appendText(nice(clash.date));
		else if (bit === "\uE001") renderInline(line.createSpan(), clash.a, env.app, clash.pathA, env.owner);
		else if (bit === "\uE002") renderInline(line.createSpan(), clash.b, env.app, clash.pathB, env.owner);
		else if (bit) line.appendText(bit);
	}
}

/** Labels listed under Housekeeping, those with most overdue tasks first. */
const LABELS_MAX = 8;

/** Two short lines: what is off, each with its count, and the labels where overdue tasks pile up. */
function renderHygiene(root: HTMLElement, hygiene: Hygiene, lists: DashLists, ctx: UICtx, go: (nav: NavTarget) => void): void {
	const show = hygiene.p1Inflated || hygiene.outside > 0 || hygiene.overdueLabels.length > 0 || hygiene.mixedParents > 0 || hygiene.recurringOverdue > 0;
	if (!show) return;
	const block = section(root, "alert-triangle", t("dash.hygiene"));
	const facts = block.createDiv({ cls: "tdt-dash-facts" });
	const fact = (icon: string, label: string, n: string, title: string, open: (at: HTMLElement) => void) => {
		const el = facts.createEl("button", { cls: "tdt-legend-i", type: "button", attr: { title, "aria-label": title } });
		setIcon(el.createSpan({ cls: "tdt-ico" }), icon);
		el.createSpan({ text: label });
		el.createSpan({ cls: "tdt-legend-n", text: n });
		el.addEventListener("click", () => open(el));
	};
	const listed = (icon: string, label: string, tasks: Task[], one: string, many: string) => {
		if (!tasks.length) return;
		const title = counted(tasks.length, one, many);
		fact(icon, label, String(tasks.length), title, (at) => openDashTaskList(ctx, at, title, tasks));
	};
	listed("repeat", t("dash.short.recurring"), lists.recurring, "dash.recurring1", "dash.recurring");
	listed("git-fork", t("dash.short.mixed"), lists.mixed, "dash.mixed1", "dash.mixed");
	listed("folder", t("dash.short.outside"), lists.outside, "dash.outside1", "dash.outside");
	if (hygiene.p1Inflated) fact("flag", t("dash.p1"), `${hygiene.p1}/${hygiene.open}`, t("dash.p1many", hygiene.p1, hygiene.open), () => go({ type: "filter", id: "p1" }));
	if (!facts.childElementCount) facts.remove();

	if (!hygiene.overdueLabels.length) return;
	const row = block.createDiv({ cls: "tdt-dash-labels" });
	row.createSpan({ cls: "tdt-dash-labels-t", text: t("dash.byLabel") });
	for (const { label, count } of hygiene.overdueLabels.slice(0, LABELS_MAX)) {
		const title = count === 1 ? t("dash.labelOverdue1", label) : t("dash.labelOverdue", label, count);
		const chip = row.createEl("button", { cls: "tdt-dash-alert tdt-dash-label", type: "button", attr: { title, "aria-label": title } });
		applyColor(chip, labelColor(ctx.plugin.settings.labelColors, label));
		chip.createSpan({ cls: "tdt-dash-label-name", text: `#${label}` });
		chip.createSpan({ cls: "tdt-legend-n", text: String(count) });
		chip.addEventListener("click", () => go({ type: "label", name: label }));
	}
	const rest = hygiene.overdueLabels.length - LABELS_MAX;
	if (rest > 0) row.createSpan({ cls: "tdt-dash-labels-t", text: t("dash.more", rest) });
}

interface Bar {
	label: string;
	value: number;
	text?: string;
	cls?: string;
	nav?: NavTarget;
}

function hbar(parent: HTMLElement, rows: Bar[], go: (nav: NavTarget) => void): void {
	if (!rows.length) return;
	const max = Math.max(1, ...rows.map((r) => r.value));
	const col = parent.createDiv({ cls: "tdt-hbar-col" });
	for (const row of rows) {
		const el = row.nav ? col.createEl("button", { cls: "tdt-hbar", type: "button" }) : col.createDiv({ cls: "tdt-hbar" });
		if (row.nav) el.addEventListener("click", () => go(row.nav!));
		el.createSpan({ cls: "tdt-hbar-l", text: row.label });
		const track = el.createSpan({ cls: "tdt-hbar-track" });
		track.createSpan({ cls: `tdt-hbar-fill ${row.cls ?? ""}`.trim(), attr: { style: `width: ${(row.value / max) * 100}%` } });
		el.createSpan({ cls: "tdt-hbar-n", text: row.text ?? (row.value ? String(row.value) : "") });
	}
}

function section(parent: HTMLElement, icon: string, title: string): HTMLElement {
	const block = parent.createEl("section", { cls: "tdt-dash-block" });
	const h = block.createEl("h2", { cls: "tdt-dash-h" });
	setIcon(h.createSpan({ cls: "tdt-ico" }), icon);
	h.createSpan({ text: title });
	return block;
}

/** The reason for the light, then the counts. A reason that a count already tells ("3 overdue") is left to the count. */
function projectLine(project: ProjectHealth, team: boolean, nice: (d: string) => string): string {
	const reason = project.reasons[0];
	const counted = reason === "blocked" || reason === "overdue" || reason === "nodate" || reason === "unassigned";
	return [counted ? "" : projectStatus(project, nice), ...chipsFor(project, team)].filter(Boolean).join(" · ");
}

function projectStatus(project: ProjectHealth, nice: (d: string) => string): string {
	if (project.leafDone + project.leafOpen === 0) return t("dash.noTasks");
	const reason = project.reasons[0];
	if (reason === "stale") return project.inactiveDays === null ? t("dash.health.staleNever") : t("dash.health.staleDays", project.inactiveDays);
	if (reason) return t(`dash.health.${reason}`);
	if (project.nearestDeadline) return t("dash.deadline", nice(project.nearestDeadline));
	return t("dash.health.ok");
}

function chipsFor(project: ProjectHealth, team: boolean): string[] {
	const chips: string[] = [];
	if (project.overdue) chips.push(counted(project.overdue, "dash.chip.overdue1", "dash.chip.overdue"));
	if (project.blocked) chips.push(counted(project.blocked, "dash.chip.blocked1", "dash.chip.blocked"));
	if (project.brokenDeps) chips.push(counted(project.brokenDeps, "dash.chip.broken1", "dash.chip.broken"));
	if (project.noDate) chips.push(counted(project.noDate, "dash.chip.nodate1", "dash.chip.nodate"));
	if (team && project.unassigned) chips.push(counted(project.unassigned, "dash.chip.unassigned1", "dash.chip.unassigned"));
	if (project.deadlinesSoon) chips.push(counted(project.deadlinesSoon, "dash.chip.soon1", "dash.chip.soon"));
	if (project.remainingMinutes) chips.push(t("dash.chip.left", formatDuration(project.remainingMinutes)));
	return chips;
}

function counted(n: number, oneKey: string, manyKey: string): string {
	return n === 1 ? t(oneKey) : t(manyKey, n);
}

function ago(n: number): string {
	return n === 1 ? t("dash.ago1") : t("dash.ago", n);
}
