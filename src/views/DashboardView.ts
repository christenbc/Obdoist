import { setIcon } from "obsidian";
import { formatDuration } from "../codec";
import { buildDashboard, type Clash, type DashInput, type DayLoad, type Hygiene, type NowStats, type PersonLoad, type ProjectHealth, type Review, type Rhythm } from "../dashboard";
import { weekAlignment } from "../goals";
import { plainTitle } from "../parentmatch";
import { formatDateLabel, parseYmd } from "../dates";
import { renderInline } from "../inline";
import { locale, t } from "../i18n";
import type { NavTarget } from "../model";
import { avatarCircle, type AvatarEnv } from "./Avatar";
import { renderGraph } from "./GraphView";

/**
 * Read-only summary drawn as charts. Counts stay on the shape (and in the
 * tooltip); the page does not repeat them as a grid of figures.
 */
export function renderDashboard(el: HTMLElement, input: DashInput, go: (nav: NavTarget) => void, env: AvatarEnv): void {
	const data = buildDashboard(input);
	const root = el.createDiv({ cls: "tdt-dash" });
	const labels = { today: t("today"), tomorrow: t("tomorrow"), yesterday: t("yesterday") };
	const nice = (d: string) => formatDateLabel(d, input.today, labels, locale());

	if (data.empty) {
		root.createDiv({ cls: "tdt-dash-note", text: t("dash.empty") });
		return;
	}

	renderOpenWork(root, data.now, data.hygiene.open, go);
	renderAlerts(root, data.now, go);
	renderWeek(root, data.week, data.clashes, data.deadlinesThisWeek, nice, go, env);
	renderWeekGoals(root, input, go);
	renderProjects(root, data.projects, data.team, nice, go);
	renderGraphBlock(root, input, data.projects, go, env);
	if (data.team) renderPeople(root, data.people, data.imbalance, data.unassignedDeadlines, env);
	renderRhythm(root, data.rhythm, nice, go);
	renderHygiene(root, data.hygiene, go);
	renderReview(root, data.review, go);
}

function renderWeekGoals(root: HTMLElement, input: DashInput, go: (nav: NavTarget) => void): void {
	if (!input.goals?.length) return;
	const week = weekAlignment(input.goals, input.tasks, input.today, input.weekStart);
	if (!week.goals.length) return;
	const block = section(root, "compass", t("dash.weekGoals"));
	for (const row of week.goals) {
		const n = row.tasks.length + row.habits.length;
		const text = n === 0 ? t("goals.nothingWeek") : [row.tasks.length ? (row.tasks.length === 1 ? t("goals.open1") : t("goals.open", row.tasks.length)) : "", row.habits.length ? (row.habits.length === 1 ? t("goals.habits1") : t("goals.habits", row.habits.length)) : ""].filter(Boolean).join(" · ");
		const el = block.createEl("button", { cls: "tdt-goal-week", type: "button" });
		el.addEventListener("click", () => go({ type: "goal", name: row.goal.note }));
		el.createSpan({ cls: "tdt-goal-week-name", text: row.goal.note });
		el.createSpan({ cls: "tdt-goal-week-n", text });
	}
	if (!week.unaligned.length) return;
	const note = block.createDiv({ cls: "tdt-dash-note" });
	note.createDiv({ text: week.unaligned.length === 1 ? t("dash.unaligned1") : t("dash.unaligned", week.unaligned.length) });
	const shown = week.unaligned.slice(0, 4);
	const rest = week.unaligned.length - shown.length;
	const names = shown.map((task) => plainTitle(task.title)).join(", ");
	note.createDiv({ text: rest ? `${names} ${t("dash.more", rest)}` : names });
}

function renderOpenWork(root: HTMLElement, now: NowStats, open: number, go: (nav: NavTarget) => void): void {
	const rest = Math.max(0, now.next7 - now.today);
	const later = Math.max(0, open - now.overdue - now.next7 - now.noDate);
	const part = (n: number, cls: string, label: string, title: string, nav?: NavTarget) => ({ n, cls, label, title, nav });
	const parts = [
		part(now.overdue, "is-due", t("dash.overdue"), now.oldestOverdueDays === null ? t("dash.overdue") : `${t("dash.overdue")} · ${ago(now.oldestOverdueDays)}`, { type: "filter", id: "overdue" }),
		part(now.today, "is-now", t("dash.today"), now.todayTimed ? `${t("dash.today")} · ${t("dash.todayTimed", now.todayTimed)}` : t("dash.today"), { type: "today" }),
		part(rest, "is-soon", t("dash.rest"), now.next7Minutes ? `${t("dash.rest")} · ${formatDuration(now.next7Minutes)}` : t("dash.rest"), { type: "upcoming" }),
		part(later, "is-later", t("dash.later"), t("dash.later")),
		part(now.noDate, "is-none", t("noDate"), t("noDate"), { type: "filter", id: "nodate" }),
	].filter((p) => p.n > 0);
	if (!parts.length && !now.p1) return;

	const block = section(root, "chart-pie", t("dash.openWork"));
	const hero = block.createDiv({ cls: "tdt-hero" });
	if (parts.length) {
		const wrap = hero.createDiv({ cls: "tdt-stack-wrap" });
		const bar = wrap.createDiv({ cls: "tdt-stack", attr: { role: "img", "aria-label": t("dash.openWork") } });
		for (const part of parts) {
			const seg = part.nav ? bar.createEl("button", { cls: `tdt-stack-seg ${part.cls}`, type: "button" }) : bar.createDiv({ cls: `tdt-stack-seg ${part.cls}` });
			seg.style.setProperty("--n", String(part.n));
			seg.setAttr("title", `${part.title} · ${part.n}`);
			if (part.nav) seg.addEventListener("click", () => go(part.nav!));
		}
		const legend = wrap.createDiv({ cls: "tdt-legend" });
		for (const part of parts) {
			const item = legend.createSpan({ cls: "tdt-legend-i" });
			item.createSpan({ cls: `tdt-swatch ${part.cls}` });
			item.createSpan({ text: part.label });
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

function renderProjects(root: HTMLElement, projects: ProjectHealth[], team: boolean, nice: (d: string) => string, go: (nav: NavTarget) => void): void {
	const block = section(root, "hash", t("dash.projects"));
	if (!projects.length) {
		block.createDiv({ cls: "tdt-dash-note", text: t("dash.projectsEmpty") });
		return;
	}
	for (const project of projects) {
		const button = block.createEl("button", { cls: "tdt-dash-project", type: "button" });
		button.addEventListener("click", () => go({ type: "project", name: project.name }));
		const status = projectStatus(project, nice);
		const detail = [status, ...chipsFor(project, team)].filter(Boolean).join(" · ");
		button.setAttr("title", detail);
		const top = button.createDiv({ cls: "tdt-dash-project-top" });
		top.createSpan({ cls: `tdt-health is-${project.health}`, attr: { "aria-hidden": "true" } });
		top.createSpan({ cls: "tdt-dash-project-name", text: project.name });
		button.createDiv({ cls: "tdt-dash-meta", text: status });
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
	}
}

function renderGraphBlock(root: HTMLElement, input: DashInput, projects: ProjectHealth[], go: (nav: NavTarget) => void, env: AvatarEnv): void {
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

function renderRhythm(root: HTMLElement, rhythm: Rhythm, nice: (d: string) => string, go: (nav: NavTarget) => void): void {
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
}

function renderWeek(root: HTMLElement, week: DayLoad[], clashes: Clash[], deadlines: number, nice: (d: string) => string, go: (nav: NavTarget) => void, env: AvatarEnv): void {
	const block = section(root, "calendar", t("dash.week"));
	const byMinutes = week.some((d) => d.minutes > 0);
	const max = Math.max(1, ...week.map((d) => (byMinutes ? d.minutes : d.tasks)));
	const days = block.createDiv({ cls: "tdt-dash-days" });
	for (const day of week) {
		const col = days.createDiv({ cls: `tdt-dash-day${day.clashes ? " is-clash" : ""}${day.date === week[0].date ? " is-today" : ""}` });
		const value = byMinutes ? day.minutes : day.tasks;
		const h = value ? Math.max(4, Math.round((value / max) * 88)) : 2;
		const label = [nice(day.date), day.tasks ? String(day.tasks) : "", day.minutes ? formatDuration(day.minutes) : ""].filter(Boolean).join(" · ");
		const bar = col.createDiv({ cls: "tdt-dash-col", attr: { title: label } });
		bar.createSpan({ attr: { style: `height: ${h}px` } });
		col.createSpan({ cls: "tdt-dash-day-l", text: new Intl.DateTimeFormat(locale(), { weekday: "short" }).format(parseYmd(day.date)).replace(/\.$/, "") });
	}
	if (clashes.length) {
		const list = block.createDiv({ cls: "tdt-dash-clashes" });
		for (const clash of clashes.slice(0, 3)) renderClash(list, clash, nice, env);
		if (clashes.length > 3) list.createDiv({ text: t("dash.clashMore", clashes.length - 3) });
	}
	if (deadlines) {
		const button = block.createEl("button", { cls: "tdt-dash-alert", type: "button" });
		button.setText(counted(deadlines, "dash.deadlinesWeek1", "dash.deadlinesWeek"));
		button.addEventListener("click", () => go({ type: "filter", id: "deadline" }));
	}
}

/** Date, then each task title, so a `[[link]]` inside a title opens that note. */
function renderClash(parent: HTMLElement, clash: Clash, nice: (d: string) => string, env: AvatarEnv): void {
	const line = parent.createDiv();
	for (const bit of t("dash.clashPair", "\u0001", "\u0002", "\u0003").split(/(\u0001|\u0002|\u0003)/)) {
		if (bit === "\u0001") line.appendText(nice(clash.date));
		else if (bit === "\u0002") renderInline(line.createSpan(), clash.a, env.app, clash.pathA, env.owner);
		else if (bit === "\u0003") renderInline(line.createSpan(), clash.b, env.app, clash.pathB, env.owner);
		else if (bit) line.appendText(bit);
	}
}

function renderHygiene(root: HTMLElement, hygiene: Hygiene, go: (nav: NavTarget) => void): void {
	const show = hygiene.p1Inflated || hygiene.outside > 0 || hygiene.overdueLabels.length > 0 || hygiene.mixedParents > 0 || hygiene.recurringOverdue > 0;
	if (!show) return;
	const block = section(root, "alert-triangle", t("dash.hygiene"));
	const list = block.createDiv({ cls: "tdt-dash-issues" });
	if (hygiene.p1Inflated) issue(list, t("dash.p1many", hygiene.p1, hygiene.open), { type: "filter", id: "p1" }, go);
	if (hygiene.outside) issue(list, counted(hygiene.outside, "dash.outside1", "dash.outside"), undefined, go);
	for (const label of hygiene.overdueLabels.slice(0, 5)) {
		const text = label.count === 1 ? t("dash.labelOverdue1", label.label) : t("dash.labelOverdue", label.label, label.count);
		issue(list, text, { type: "label", name: label.label }, go);
	}
	if (hygiene.mixedParents) issue(list, counted(hygiene.mixedParents, "dash.mixed1", "dash.mixed"), undefined, go);
	if (hygiene.recurringOverdue) issue(list, counted(hygiene.recurringOverdue, "dash.recurring1", "dash.recurring"), undefined, go);
}

function renderReview(root: HTMLElement, review: Review, go: (nav: NavTarget) => void): void {
	const any = review.done || review.created || review.slipped || review.comments || review.advancedProjects.length;
	if (!any) return;
	const block = section(root, "history", t("dash.review"));
	if (review.done || review.created || review.slipped) {
		hbar(block, [
			{ label: t("dash.reviewDone"), value: review.done, nav: { type: "completed" } },
			{ label: t("dash.reviewCreated"), value: review.created, cls: "is-in" },
			{ label: t("dash.reviewSlipped"), value: review.slipped, cls: "is-due", nav: { type: "filter", id: "overdue" } },
		], go);
	}
	const notes: string[] = [];
	if (review.comments) notes.push(review.comments === 1 ? t("dash.commentLine1") : t("dash.commentLine", review.comments));
	if (review.advancedProjects.length) {
		const shown = review.advancedProjects.slice(0, 4);
		const rest = review.advancedProjects.length - shown.length;
		const names = rest ? `${shown.join(", ")} ${t("dash.more", rest)}` : shown.join(", ");
		notes.push(t("dash.advanced", names));
	}
	if (notes.length) block.createDiv({ cls: "tdt-dash-note", text: notes.join(" · ") });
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

function issue(parent: HTMLElement, text: string, nav: NavTarget | undefined, go: (nav: NavTarget) => void): void {
	const el = nav ? parent.createEl("button", { cls: "tdt-dash-issue", type: "button" }) : parent.createDiv({ cls: "tdt-dash-issue" });
	el.setText(text);
	if (nav) el.addEventListener("click", () => go(nav));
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
