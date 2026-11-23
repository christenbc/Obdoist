import { App, Modal } from "obsidian";
import { locale, t } from "../i18n";
import { parseYmd } from "../dates";
import type { CalendarFeed, ExtEvent } from "../ics";

const fmtMin = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** When an external event happens, as text: the day, then the clock range unless it is all day. */
export function whenText(ev: ExtEvent): string {
	const day = new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(parseYmd(ev.date));
	if (ev.allDay) return `${day} · ${t("cal.allday")}`;
	return `${day} · ${fmtMin(ev.start)}–${fmtMin(ev.end >= 1440 ? 1440 : ev.end)}`;
}

/** Read-only detail of an event from a subscribed calendar. */
export class ExtEventModal extends Modal {
	constructor(app: App, private ev: ExtEvent, private feed: CalendarFeed | undefined) {
		super(app);
	}

	onOpen(): void {
		const { contentEl, titleEl } = this;
		contentEl.addClass("tdt-ext-modal");
		titleEl.setText(this.ev.title || t("cal.ext.untitled"));
		const meta = contentEl.createDiv({ cls: "tdt-ext-meta" });
		meta.createDiv({ text: whenText(this.ev) });
		if (this.ev.location) meta.createDiv({ text: this.ev.location });
		if (this.feed) {
			const row = meta.createDiv({ cls: "tdt-ext-feed" });
			const dot = row.createSpan({ cls: "tdt-ext-dot" });
			dot.style.background = this.feed.color;
			row.createSpan({ text: this.feed.name || t("cal.ext.feed") });
		}
		if (this.ev.description) contentEl.createDiv({ cls: "tdt-ext-desc", text: this.ev.description });
		contentEl.createDiv({ cls: "tdt-muted", text: t("cal.ext.readonly") });
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
