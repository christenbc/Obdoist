import { setIcon } from "obsidian";
import { t } from "../i18n";
import { renderInline } from "../inline";
import type { Task } from "../model";
import { taskDate } from "../taskdates";
import { ownTouches } from "./drawerswipe";
import { rescheduleButton } from "./Reschedule";
import { beginTaskDrag, dateLabel, endTaskDrag, taskMenu, toggleTask, type UICtx } from "./TaskRow";
import { enableTouchDrag, touchDragJustEnded } from "./touchdrag";

const STORE = "obdoist-cal-overdue-closed";

/**
 * The overdue tasks above the calendar, whatever days are on screen. Each one can be dragged to a day,
 * or to an hour of the time grid (long press with a finger), or all rescheduled at once.
 */
export function renderOverdueTray(parent: HTMLElement, tasks: Task[], ctx: UICtx): void {
	if (!tasks.length) return;
	const tray = parent.createDiv({ cls: "tdt-od" });
	const head = tray.createDiv({ cls: "tdt-od-head" });
	const toggle = head.createEl("button", { cls: "tdt-od-toggle", type: "button" });
	const chev = toggle.createSpan({ cls: "tdt-chev" });
	toggle.createSpan({ cls: "tdt-od-title", text: t("overdue") });
	toggle.createSpan({ cls: "tdt-group-count", text: String(tasks.length) });
	head.createSpan({ cls: "tdt-od-hint", text: t("cal.overdueHint") });
	head.createSpan({ cls: "tdt-spacer" });
	rescheduleButton(head, ctx, tasks);

	const list = tray.createDiv({ cls: "tdt-od-list" });
	ownTouches(ctx.owner, list); // it scrolls sideways on a phone
	const setClosed = (closed: boolean) => {
		tray.toggleClass("is-closed", closed);
		toggle.setAttr("aria-expanded", String(!closed));
		setIcon(chev, closed ? "chevron-right" : "chevron-down");
	};
	setClosed(!!ctx.app.loadLocalStorage(STORE));
	ctx.owner.registerDomEvent(toggle, "click", () => {
		const closed = !tray.hasClass("is-closed");
		setClosed(closed);
		ctx.app.saveLocalStorage(STORE, closed ? "1" : null);
	});

	for (const task of tasks) {
		const chip = list.createDiv({ cls: `tdt-od-chip p${task.priority}`, attr: { role: "button", tabindex: "0" } });
		const check = chip.createEl("button", { cls: `tdt-tg-check p${task.priority}${task.isBlocked ? " is-blocked" : ""}`, type: "button", attr: { "aria-label": t("bulk.complete") } });
		ctx.owner.registerDomEvent(check, "click", (e) => {
			e.stopPropagation();
			void toggleTask(ctx, task);
		});
		renderInline(chip.createSpan({ cls: "tdt-od-text" }), task.title || task.titleRaw || "—", ctx.app, task.path, ctx.owner, ctx.query);
		chip.createSpan({ cls: "tdt-od-date", text: dateLabel(taskDate(task)!, ctx.todayS) });

		chip.draggable = true;
		const touch = enableTouchDrag({ row: chip, listen: (type, cb, options) => ctx.owner.registerDomEvent(chip, type, cb, options) });
		ctx.owner.registerDomEvent(chip, "dragstart", (e) => beginTaskDrag(ctx, task, chip, e));
		ctx.owner.registerDomEvent(chip, "dragend", () => endTaskDrag());
		ctx.owner.registerDomEvent(chip, "contextmenu", (e) => {
			e.preventDefault();
			if (!touch.lastWasTouch()) taskMenu(ctx, task, e); // with a finger, a long press picks it up
		});
		ctx.owner.registerDomEvent(chip, "click", () => {
			if (!touchDragJustEnded()) ctx.openDetail(task);
		});
		ctx.owner.registerDomEvent(chip, "keydown", (e) => {
			if (e.key === "Enter" && e.target === chip) ctx.openDetail(task);
		});
	}
}
