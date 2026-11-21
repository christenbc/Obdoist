import { setIcon } from "obsidian";
import { labelColorClass } from "../codec";
import { addDays, diffDays, parseYmd, weekday } from "../dates";
import { nestedSubtasks, type Group } from "../filters";
import {
	barDragPatch,
	buildAxis,
	dateAt,
	spanDays,
	taskSpan,
	weekGridOffset,
	xOf,
	type Axis,
} from "../gantt";
import { locale, t } from "../i18n";
import { renderInline } from "../inline";
import { plainTitle } from "../parentmatch";
import { navKey, showsAsInProgress, type GanttZoom, type Task } from "../model";
import { datePatch } from "../taskdates";
import { tasksForDrag } from "./dragset";
import { applyToDragged, blockerNames, toggleTask, type UICtx } from "./TaskRow";

const ROW_H = 36;
const ZOOMS: GanttZoom[] = ["day", "week", "month"];
const SVG = "http://www.w3.org/2000/svg";

/** Folded groups (session only) and each screen's scroll, kept across redraws and back/forward. */
const collapsed = new Set<string>();
const ganttScroll = new Map<string, { zoom: GanttZoom; x: number; y: number }>();

type Row = { kind: "group"; id: string; label: string; count: number; groupId?: string } | { kind: "task"; task: Task; depth: number };

interface Placed {
	task: Task;
	row: number;
	left: number;
	width: number;
}

const svgEl = (tag: string, attrs: Record<string, string | number>): SVGElement => {
	const el = document.createElementNS(SVG, tag);
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
	return el;
};

/** Split the axis into consecutive segments whenever `splitsAt(day)` is true. */
function segments(axis: Axis, splitsAt: (d: string) => boolean): { start: string; days: number }[] {
	const out: { start: string; days: number }[] = [];
	for (let i = 0; i < axis.days; i++) {
		const d = addDays(axis.first, i);
		if (!out.length || splitsAt(d)) out.push({ start: d, days: 0 });
		out[out.length - 1].days++;
	}
	return out;
}

/** Gantt: one row per task, a bar from its earliest to its latest date, dependency arrows. */
export function renderGantt(parent: HTMLElement, groups: Group[], ctx: UICtx): void {
	const ed = ctx.plugin.editor;
	const zoom: GanttZoom = ZOOMS.includes(ctx.view.ganttZoom) ? ctx.view.ganttZoom : "week";
	const weekStart = ctx.plugin.settings.weekStart;
	const nk = navKey(ctx.nav);

	// ------------------------------------------------------------- rows
	const hasSpan = (task: Task): boolean =>
		!!taskSpan(task) || nestedSubtasks(task, ctx.visible, ctx.view, ctx.query).some((s) => hasSpan(s));
	const rows: Row[] = [];
	const undated: Task[] = [];
	const pushTask = (task: Task, depth: number) => {
		rows.push({ kind: "task", task, depth });
		for (const s of nestedSubtasks(task, ctx.visible, ctx.view, ctx.query)) pushTask(s, depth + 1);
	};
	for (const g of groups) {
		const roots = g.tasks.filter(hasSpan);
		undated.push(...g.tasks.filter((x) => !hasSpan(x)));
		if (!roots.length && !g.section) continue;
		const key = `${nk}:${g.label || g.id}`;
		if (g.label) rows.push({ kind: "group", id: key, label: g.label, count: roots.length, groupId: g.id });
		if (g.label && collapsed.has(key)) continue;
		for (const task of roots) pushTask(task, 0);
	}
	if (undated.length) {
		const key = `${nk}:undated`;
		rows.push({ kind: "group", id: key, label: t("noDate"), count: undated.length });
		if (!collapsed.has(key)) for (const task of undated) pushTask(task, 0);
	}

	const spans = rows.flatMap((r) => (r.kind === "task" ? [taskSpan(r.task)] : [])).filter((s): s is NonNullable<typeof s> => !!s);
	const axis = buildAxis(spans, ctx.todayS, zoom);
	const laneW = axis.days * axis.dayPx;
	const startOfView = () => xOf(axis, addDays(ctx.todayS, -7));

	// ---------------------------------------------------------- controls
	const wrap = parent.createDiv({ cls: `tdt-gantt is-zoom-${zoom}` });
	const controls = wrap.createDiv({ cls: "tdt-gantt-controls" });
	const seg = controls.createDiv({ cls: "tdt-cal-seg", attr: { role: "tablist", "aria-label": t("gantt.zoom") } });
	for (const z of ZOOMS) {
		const b = seg.createEl("button", {
			cls: `tdt-cal-seg-btn${z === zoom ? " is-active" : ""}`,
			text: t(`gantt.${z}`),
			type: "button",
			attr: { role: "tab", "aria-selected": String(z === zoom) },
		});
		ctx.owner.registerDomEvent(b, "click", () => {
			if (z !== zoom) ctx.setView({ ganttZoom: z });
		});
	}
	const todayBtn = controls.createEl("button", { cls: "tdt-btn", text: t("cal.today"), type: "button" });

	const scroller = wrap.createDiv({ cls: "tdt-gantt-scroll" });
	const board = scroller.createDiv({ cls: "tdt-gantt-board" });
	board.style.setProperty("--tdt-day", `${axis.dayPx}px`);
	board.style.width = `calc(var(--tdt-gl) + ${laneW}px)`;
	ctx.owner.registerDomEvent(todayBtn, "click", () => scroller.scrollTo({ left: startOfView(), behavior: "smooth" }));

	// ------------------------------------------------------------ header
	const head = board.createDiv({ cls: "tdt-gantt-head" });
	head.createDiv({ cls: "tdt-gantt-corner" });
	const hz = head.createDiv({ cls: "tdt-gantt-hz" });
	hz.style.width = `${laneW}px`;
	const monthsRow = hz.createDiv({ cls: "tdt-gantt-months" });
	for (const m of segments(axis, (d) => d.endsWith("-01"))) {
		const w = m.days * axis.dayPx;
		const date = parseYmd(m.start);
		const cell = monthsRow.createDiv({
			cls: "tdt-gantt-month",
			text: w < 30 ? "" : new Intl.DateTimeFormat(locale(), { month: w < 90 ? "short" : "long", year: w < 90 ? undefined : "numeric" }).format(date),
		});
		cell.style.width = `${w}px`;
	}
	if (zoom !== "month") {
		const daysRow = hz.createDiv({ cls: "tdt-gantt-days" });
		const dow = new Intl.DateTimeFormat(locale(), { weekday: "narrow" });
		const split = zoom === "day" ? () => true : (d: string) => weekday(d) === weekStart;
		for (const seg2 of segments(axis, split)) {
			const cell = daysRow.createDiv({ cls: "tdt-gantt-day" });
			cell.style.width = `${seg2.days * axis.dayPx}px`;
			const wd = weekday(seg2.start);
			if (zoom === "day" && (wd === 0 || wd === 6)) cell.addClass("is-weekend");
			if (zoom === "day" && seg2.start === ctx.todayS) cell.addClass("is-today");
			if (zoom === "day") cell.createSpan({ cls: "tdt-gantt-dow", text: dow.format(parseYmd(seg2.start)) });
			cell.createSpan({ text: String(parseYmd(seg2.start).getDate()) });
		}
	}

	// -------------------------------------------------------------- body
	const rowsEl = board.createDiv({ cls: "tdt-gantt-rows" });
	rowsEl.style.height = `${rows.length * ROW_H}px`;
	if (zoom !== "month") {
		rowsEl.addClass("has-grid");
		rowsEl.style.setProperty("--tdt-grid-step", `${(zoom === "day" ? 1 : 7) * axis.dayPx}px`);
		rowsEl.style.setProperty("--tdt-grid-off", `${zoom === "day" ? 0 : weekGridOffset(axis, weekStart)}px`);
		// weekends
		for (let i = 0; i < axis.days; i++) {
			const wd = weekday(addDays(axis.first, i));
			const w = wd === 6 ? 2 : wd === 0 && i === 0 ? 1 : 0;
			if (!w) continue;
			const shade = rowsEl.createDiv({ cls: "tdt-gantt-weekend" });
			shade.style.left = `calc(var(--tdt-gl) + ${i * axis.dayPx}px)`;
			shade.style.width = `${Math.min(w, axis.days - i) * axis.dayPx}px`;
		}
	}
	if (ctx.todayS >= axis.first && ctx.todayS <= axis.last) {
		const line = rowsEl.createDiv({ cls: "tdt-gantt-today", attr: { "aria-hidden": "true" } });
		line.style.left = `calc(var(--tdt-gl) + ${xOf(axis, ctx.todayS) + axis.dayPx / 2 - 1}px)`;
	}

	const placed = new Map<string, Placed>();
	rows.forEach((r, index) => {
		const row = rowsEl.createDiv({ cls: `tdt-gantt-row${r.kind === "group" ? " is-group" : ""}` });
		const label = row.createDiv({ cls: "tdt-gantt-label" });
		const lane = row.createDiv({ cls: "tdt-gantt-lane" });
		lane.style.width = `${laneW}px`;

		if (r.kind === "group") {
			const chev = label.createSpan({ cls: "tdt-chev" });
			setIcon(chev, collapsed.has(r.id) ? "chevron-right" : "chevron-down");
			const title = label.createSpan({ cls: "tdt-gantt-group-title", text: r.label });
			if (ctx.view.groupBy === "label" && r.groupId) {
				const color = labelColorClass(ctx.plugin.settings.labelColors, r.groupId);
				if (color) title.addClass(color);
			}
			label.createSpan({ cls: "tdt-group-count", text: String(r.count) });
			label.addClass("is-clickable");
			ctx.owner.registerDomEvent(label, "click", () => {
				if (collapsed.has(r.id)) collapsed.delete(r.id);
				else collapsed.add(r.id);
				ctx.setView({}); // redraw
			});
			return;
		}

		const { task, depth } = r;
		label.style.paddingLeft = `${8 + depth * 16}px`;
		const locked = task.isBlocked && !task.done;
		const check = label.createEl("button", {
			cls: `tdt-check p${task.priority}${task.done ? " is-done" : ""}${task.cancelled ? " is-cancelled" : ""}${locked ? " is-blocked" : ""}${showsAsInProgress(task) ? " is-in-progress" : ""}`,
			type: "button",
			attr: {
				"aria-disabled": String(locked),
				"aria-label": locked ? `${t("task.blocked")}: ${blockerNames(task)}` : task.cancelled ? t("task.restore") : task.done ? "Reopen" : "Complete",
			},
		});
		setIcon(check.createSpan({ cls: "tdt-check-mark" }), task.cancelled ? "minus" : "check");
		ctx.owner.registerDomEvent(check, "click", (e) => {
			e.stopPropagation();
			void toggleTask(ctx, task);
		});
		const title = label.createDiv({ cls: `tdt-gantt-title${task.done ? " is-done" : ""}${task.cancelled ? " is-cancelled" : ""}` });
		renderInline(title, task.title || task.titleRaw, ctx.app, task.path, ctx.owner, ctx.query);
		ctx.owner.registerDomEvent(title, "click", () => ctx.openDetail(task));

		const span = taskSpan(task);
		if (!span) {
			// no dates: a click on the lane gives the task a date on that day
			lane.addClass("is-undated");
			lane.setAttr("aria-label", t("gantt.pick"));
			ctx.owner.registerDomEvent(lane, "click", (e) => {
				const x = e.clientX - lane.getBoundingClientRect().left;
				void ed.run(() => ed.update(task, datePatch(task, dateAt(axis, x))));
			});
			return;
		}

		const sd = span.start < axis.first ? axis.first : span.start;
		const edd = span.end > axis.last ? axis.last : span.end;
		const left = xOf(axis, sd);
		const width = (diffDays(edd, sd) + 1) * axis.dayPx;
		placed.set(task.key, { task, row: index, left, width });
		renderBar(lane, task, span, { axis, sd, left, width, clipL: span.start < axis.first, clipR: span.end > axis.last }, ctx);
	});

	// -------------------------------------------------- dependency arrows
	if ([...placed.values()].some((p) => p.task.blockers.some((b) => placed.has(b.key)))) {
		const svg = svgEl("svg", { class: "tdt-gantt-deps", width: laneW, height: rows.length * ROW_H });
		(svg as unknown as HTMLElement).style.left = "var(--tdt-gl)";
		const defs = svgEl("defs", {});
		const marker = svgEl("marker", { id: "tdt-gantt-arrow", viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: "auto" });
		marker.appendChild(svgEl("path", { d: "M0 0 L8 4 L0 8 z", class: "tdt-gantt-arrowhead" }));
		defs.appendChild(marker);
		svg.appendChild(defs);
		for (const p of placed.values()) {
			for (const b of p.task.blockers) {
				const q = placed.get(b.key);
				if (!q) continue;
				const x1 = q.left + q.width;
				const y1 = q.row * ROW_H + ROW_H / 2;
				const x2 = p.left;
				const y2 = p.row * ROW_H + ROW_H / 2;
				const mid = y1 + (y2 > y1 ? 1 : -1) * (ROW_H / 2);
				const d =
					x2 >= x1 + 16
						? `M${x1} ${y1} H${x1 + 8} V${y2} H${x2}`
						: `M${x1} ${y1} H${x1 + 8} V${mid} H${x2 - 8} V${y2} H${x2}`;
				const path = svgEl("path", { d, class: `tdt-gantt-dep${b.done ? " is-done" : ""}`, "marker-end": "url(#tdt-gantt-arrow)" });
				svg.appendChild(path);
			}
		}
		rowsEl.appendChild(svg);
	}

	// --------------------------------------------------- scroll position
	const prev = ganttScroll.get(nk);
	if (prev && prev.zoom === zoom) {
		scroller.scrollLeft = prev.x;
		scroller.scrollTop = prev.y;
	} else {
		scroller.scrollLeft = startOfView();
		scroller.scrollTop = 0;
	}
	const remember = () => ganttScroll.set(nk, { zoom, x: scroller.scrollLeft, y: scroller.scrollTop });
	ctx.owner.registerDomEvent(scroller, "scroll", remember);
	remember();
}

// ---------------------------------------------------------------------- bar

interface BarGeom {
	axis: Axis;
	/** first visible day of the bar (the span start, or the axis start when clipped) */
	sd: string;
	left: number;
	width: number;
	clipL: boolean;
	clipR: boolean;
}

function renderBar(lane: HTMLElement, task: Task, span: NonNullable<ReturnType<typeof taskSpan>>, g: BarGeom, ctx: UICtx): void {
	const { axis, left, width } = g;
	const days = spanDays(span);
	const ed = ctx.plugin.editor;
	const late = !!span.deadline && !task.done && span.deadline < ctx.todayS;

	const bar = lane.createDiv({
		cls: `tdt-gantt-bar p${task.priority}${task.done ? " is-done" : ""}${task.cancelled ? " is-cancelled" : ""}${task.isBlocked && !task.done ? " is-blocked" : ""}${width < 80 ? " is-short" : ""}`,
		attr: { tabindex: "0", role: "button", "aria-label": task.title },
	});
	bar.style.left = `${left}px`;
	bar.style.width = `${width}px`;
	bar.createSpan({ cls: "tdt-gantt-bar-title", text: plainTitle(task.title) });

	if (span.date && days > 1 && span.date >= g.sd) {
		const dm = bar.createSpan({ cls: "tdt-gantt-date", attr: { "aria-hidden": "true" } });
		dm.style.left = `${diffDays(span.date, g.sd) * axis.dayPx + axis.dayPx / 2 - 5}px`;
	}
	if (span.deadline && !g.clipR) {
		const target = bar.createSpan({ cls: `tdt-gantt-target${late ? " is-overdue" : ""}`, attr: { "aria-label": `${t("task.deadline")}: ${span.deadline}` } });
		setIcon(target, "target");
	}

	const hl = g.clipL ? null : bar.createDiv({ cls: "tdt-gantt-handle is-left" });
	const hr = g.clipR || task.recurrence ? null : bar.createDiv({ cls: "tdt-gantt-handle is-right" });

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
			bar.style.transform = "";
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
				if (mode === "move") ctx.openDetail(task);
				return;
			}
			const jobs = tasksForDrag(task, ctx.selection, ctx.plugin.index.all, [])
				.map((t) => ({ t, patch: barDragPatch(t, mode, delta) }))
				.filter((j) => Object.keys(j.patch).length);
			if (!jobs.length) {
				restore();
				return;
			}
			void applyToDragged(
				ed,
				jobs.map((j) => j.t),
				(t) => {
					const patch = jobs.find((j) => j.t === t)?.patch;
					return patch ? ed.update(t, patch) : Promise.resolve();
				},
			);
		};
		target.addEventListener("pointermove", onMove);
		target.addEventListener("pointerup", onUp);
		target.addEventListener("pointercancel", onUp);
	};
	ctx.owner.registerDomEvent(bar, "pointerdown", begin("move", bar));
	if (hl) ctx.owner.registerDomEvent(hl, "pointerdown", begin("start", hl));
	if (hr) ctx.owner.registerDomEvent(hr, "pointerdown", begin("end", hr));
	ctx.owner.registerDomEvent(bar, "keydown", (e) => {
		if (e.key === "Enter") ctx.openDetail(task);
	});
}
