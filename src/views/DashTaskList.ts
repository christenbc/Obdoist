import { t } from "../i18n";
import type { Task } from "../model";
import { plainTitle } from "../parentmatch";
import { taskDate } from "../taskdates";
import { openPopover, popItem } from "./Popover";
import { dateLabel, type UICtx } from "./TaskRow";

/** A long list is for the views; this one is for a look. */
const MAX_ROWS = 60;

/** The tasks behind a figure of the Overview that has no view of its own. A click opens the task. */
export function openDashTaskList(ctx: UICtx, anchor: HTMLElement, title: string, tasks: Task[], hint?: string): void {
	openPopover(
		anchor,
		(pop) => {
			pop.pop.createDiv({ cls: "tdt-pop-hint tdt-dash-list-title", text: title });
			if (hint) pop.pop.createDiv({ cls: "tdt-pop-hint", text: hint });
			const list = pop.pop.createDiv({ cls: "tdt-pop-list" });
			for (const task of tasks.slice(0, MAX_ROWS)) {
				const date = taskDate(task);
				popItem(list, {
					icon: task.recurrence ? "repeat" : "circle",
					iconCls: `tdt-dash-list-ico p${task.priority}`,
					label: plainTitle(task.title) || task.titleRaw || "—",
					detail: [date ? dateLabel(date, ctx.todayS) : "", task.time ?? ""].filter(Boolean).join(" "),
					onClick: () => {
						pop.close();
						ctx.openDetail(task);
					},
				});
			}
			if (tasks.length > MAX_ROWS) pop.pop.createDiv({ cls: "tdt-pop-hint", text: t("dash.more", tasks.length - MAX_ROWS) });
		},
		{ width: 340 },
	);
}
