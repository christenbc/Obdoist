import { setIcon } from "obsidian";
import { COFFEE_URL, SPONSOR_URL } from "../funding";
import { t } from "../i18n";

export type FundingNoteOpts = {
	/** Shown when set. Hides the whole note in the task view after use. */
	onDismiss?: () => void;
	/** Called when a support link is opened (also marks the task-view note as seen). */
	onLinkFollow?: () => void;
};

/** Text plus Sponsor / Coffee links, and an optional dismiss control. */
export function appendFundingNote(parent: HTMLElement, opts: FundingNoteOpts = {}): void {
	const note = parent.createDiv({ cls: "tdt-funding-note" });
	const body = note.createDiv({ cls: "tdt-funding-body" });
	body.createDiv({ cls: "tdt-funding-title", text: t("funding.title") });
	body.createDiv({ cls: "tdt-funding-text", text: t("funding.text") });
	const links = body.createDiv({ cls: "tdt-funding-links" });
	const badge = (cls: string, icon: string, label: string, url: string) => {
		const a = links.createEl("a", {
			cls: `tdt-funding-badge ${cls}`,
			href: url,
			attr: { target: "_blank", rel: "noopener noreferrer" },
		});
		setIcon(a, icon);
		a.createSpan({ text: label });
		if (opts.onLinkFollow) a.addEventListener("click", () => opts.onLinkFollow!());
	};
	badge("is-sponsor", "heart", t("funding.sponsor"), SPONSOR_URL);
	badge("is-coffee", "coffee", t("funding.coffee"), COFFEE_URL);
	if (opts.onDismiss) {
		const close = note.createEl("button", {
			cls: "clickable-icon tdt-funding-close",
			attr: { type: "button", "aria-label": t("funding.dismiss") },
		});
		setIcon(close, "x");
		close.addEventListener("click", opts.onDismiss);
	}
}