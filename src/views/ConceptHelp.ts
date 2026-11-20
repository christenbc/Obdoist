import { setIcon } from "obsidian";
import { t } from "../i18n";
import { openPopover } from "./Popover";

export type Concept = "kr" | "task" | "habit";

const CONCEPTS: { id: Concept; icon: string; name: string }[] = [
	{ id: "kr", icon: "target", name: "goals.keyResults" },
	{ id: "task", icon: "check-circle-2", name: "goals.m.tasks" },
	{ id: "habit", icon: "repeat", name: "goals.m.habits" },
];

/**
 * The popover that tells key results, tasks and habits apart: what each one is and an example.
 * The one the user is looking at is marked. It opens on click or tap (a bottom sheet on phones),
 * so it works without hover, and closes with Escape or a tap outside.
 */
export function openConceptHelp(anchor: HTMLElement, highlight?: Concept): void {
	openPopover(
		anchor,
		(ctx) => {
			const { pop } = ctx;
			pop.addClass("tdt-concept-pop");
			pop.createDiv({ cls: "tdt-pop-title", text: t("help.concepts.title") });
			for (const c of CONCEPTS) {
				const row = pop.createDiv({ cls: `tdt-concept${c.id === highlight ? " is-current" : ""}` });
				setIcon(row.createSpan({ cls: "tdt-concept-ico" }), c.icon);
				const body = row.createDiv({ cls: "tdt-concept-body" });
				body.createDiv({ cls: "tdt-concept-name", text: t(c.name) });
				body.createDiv({ cls: "tdt-concept-what", text: t(`help.${c.id}.what`) });
				body.createDiv({ cls: "tdt-concept-eg", text: t(`help.${c.id}.eg`) });
			}
			pop.createDiv({ cls: "tdt-concept-foot", text: t("help.concepts.foot") });
		},
		{ width: 320 },
	);
}

/** The small "i" button that opens the help. `highlight` is the concept the surrounding section is about. */
export function conceptHelpButton(parent: HTMLElement, highlight?: Concept): HTMLButtonElement {
	const btn = parent.createEl("button", {
		cls: "clickable-icon tdt-help-btn",
		type: "button",
		attr: { "aria-label": t("help.concepts.label"), "aria-haspopup": "dialog" },
	});
	setIcon(btn, "info");
	btn.addEventListener("click", (e) => {
		e.stopPropagation();
		openConceptHelp(btn, highlight);
	});
	return btn;
}
