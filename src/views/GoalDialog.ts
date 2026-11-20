import { FuzzySuggestModal, Modal, TFile, normalizePath, type App } from "obsidian";
import { today } from "../dates";
import { COVER_CENTER, FOCUS_MAX, GOAL_STATUSES, HORIZONS, endFromHorizon, formatCoverPosition, goalKey, type CoverPosition, type Goal, type GoalFields, type GoalStatus } from "../goals";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import { parseAvatar } from "../members";
import { attachAreaSuggest } from "./AreaSuggest";
import { fitModalToViewport } from "./viewport";

const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

/** Pick a vault image for a goal cover. */
class ImagePicker extends FuzzySuggestModal<TFile> {
	constructor(app: App, private onPick: (file: TFile) => void) {
		super(app);
		this.setPlaceholder(t("goals.pick"));
	}
	getItems(): TFile[] {
		return this.app.vault.getFiles().filter((f) => IMAGE.test(f.path));
	}
	getItemText(f: TFile): string {
		return f.path;
	}
	onChooseItem(f: TFile): void {
		this.onPick(f);
	}
}

/** https URL as-is, or a vault image (wikilink, path next to the note, or vault path). */
export function goalCoverSrc(app: App, path: string, cover: string | undefined): string | undefined {
	const ref = parseAvatar(cover);
	if (!ref) return undefined;
	if (ref.kind === "url") return ref.href;
	const linked = app.metadataCache.getFirstLinkpathDest(ref.link, path);
	if (linked instanceof TFile && IMAGE.test(linked.path)) return app.vault.getResourcePath(linked);
	const direct = app.vault.getAbstractFileByPath(normalizePath(ref.link));
	if (direct instanceof TFile && IMAGE.test(direct.path)) return app.vault.getResourcePath(direct);
	return undefined;
}

/**
 * Create or edit a goal. The dialog writes the frontmatter the page shows, including the cover.
 * The long note (key results, log) stays in the markdown.
 * `onDone` receives the note name, or `deleted` when the note was trashed.
 */
export class GoalDialog extends Modal {
	private nameEl!: HTMLInputElement;
	private statusEl!: HTMLSelectElement;
	private areaEl!: HTMLInputElement;
	private whyEl!: HTMLTextAreaElement;
	private coverEl!: HTMLInputElement;
	private horizonEl!: HTMLSelectElement;
	private startEl!: HTMLInputElement;
	private endEl!: HTMLInputElement;
	private focusEl!: HTMLInputElement;
	private previewEl!: HTMLElement;
	private statusMsg!: HTMLElement;
	private saveBtn!: HTMLButtonElement;
	private unfit?: () => void;
	private areaSuggest?: { busy(): boolean };
	/** which part of the cover shows; dragging the preview changes it */
	private coverPos: CoverPosition = COVER_CENTER;
	/** the cover the position belongs to: another image starts centred again */
	private coverKey = "";
	/** `end` was filled in from the horizon, so a different horizon may fill it again */
	private endAuto = false;

	constructor(
		private plugin: ObdoistPlugin,
		private existing?: Goal,
		private onDone?: (name: string, deleted?: boolean) => void,
	) {
		super(plugin.app);
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-goal-dialog");
		this.unfit = fitModalToViewport(this);
		const el = this.contentEl;
		const g = this.existing;
		this.coverPos = g?.coverPos ?? COVER_CENTER;
		this.coverKey = g?.cover ?? "";
		el.createEl("h3", { text: g ? t("goals.edit") : t("goals.new") });
		this.previewEl = el.createDiv({ cls: "tdt-goal-cover-preview" });

		this.nameEl = this.field(el, t("goals.name"), "text", g?.note ?? "", t("goals.name.ph"));
		this.statusMsg = el.createDiv({ cls: "tdt-query-status" });

		const status = el.createDiv({ cls: "tdt-field" });
		status.createEl("label", { text: t("goals.status") });
		this.statusEl = status.createEl("select");
		for (const s of GOAL_STATUSES) this.statusEl.createEl("option", { value: s, text: t(`goals.status.${s}`) });
		this.statusEl.value = g?.status ?? "active";

		this.areaEl = this.field(el, t("goals.area"), "text", g?.area ?? "");
		this.areaEl.autocomplete = "off";
		this.areaSuggest = attachAreaSuggest(this.plugin, this.areaEl);
		const why = el.createDiv({ cls: "tdt-field" });
		why.createEl("label", { text: t("goals.why") });
		this.whyEl = why.createEl("textarea", { attr: { rows: "3", placeholder: t("goals.why.ph") } });
		this.whyEl.value = g?.why ?? "";

		const cover = el.createDiv({ cls: "tdt-field" });
		cover.createEl("label", { text: t("goals.cover") });
		const coverRow = cover.createDiv({ cls: "tdt-member-avatarrow" });
		this.coverEl = coverRow.createEl("input", { type: "text", value: g?.cover ?? "", attr: { placeholder: t("goals.cover.ph"), spellcheck: "false" } });
		const pick = coverRow.createEl("button", { text: t("goals.pick"), type: "button" });
		pick.addEventListener("click", () =>
			new ImagePicker(this.app, (file) => {
				this.coverEl.value = `[[${this.app.metadataCache.fileToLinktext(file, this.notePath())}]]`;
				this.refresh();
			}).open(),
		);
		const clear = coverRow.createEl("button", { text: t("goals.cover.clear"), type: "button" });
		clear.addEventListener("click", () => {
			this.coverEl.value = "";
			this.refresh();
		});

		const horizon = el.createDiv({ cls: "tdt-field" });
		horizon.createEl("label", { text: t("goals.horizon") });
		this.horizonEl = horizon.createEl("select");
		this.horizonEl.createEl("option", { value: "", text: t("goals.h.none") });
		for (const h of HORIZONS) this.horizonEl.createEl("option", { value: h, text: t(`goals.h.${h}`) });
		const written = g?.horizon ?? "";
		// a horizon the note wrote some other way stays as it is instead of being lost
		if (written && !(HORIZONS as readonly string[]).includes(written)) this.horizonEl.createEl("option", { value: written, text: written });
		this.horizonEl.value = g ? written : "year";
		const dates = el.createDiv({ cls: "tdt-goal-dates" });
		this.startEl = this.field(dates, t("goals.start"), "date", g?.start ?? (g ? "" : today()));
		this.endEl = this.field(dates, t("goals.end"), "date", g?.end ?? (g ? "" : (endFromHorizon(today(), "year") ?? "")));
		this.endAuto = !g;
		this.endEl.addEventListener("input", () => (this.endAuto = false));
		// moving the start moves an end the horizon filled in
		this.startEl.addEventListener("input", () => {
			if (this.endAuto) this.fillEnd();
		});
		this.horizonEl.addEventListener("change", () => this.fillEnd());

		const focus = el.createDiv({ cls: "tdt-field tdt-goal-focus" });
		const focusLabel = focus.createEl("label");
		this.focusEl = focusLabel.createEl("input", { type: "checkbox" });
		this.focusEl.checked = !!g?.focus;
		focusLabel.createSpan({ text: t("goals.focus") });
		const others = this.plugin.index.goals.filter((x) => x.focus && x.status === "active" && x.path !== g?.path).length;
		if (others >= FOCUS_MAX && !g?.focus) {
			this.focusEl.disabled = true;
			focus.createDiv({ cls: "tdt-dash-note", text: t("goals.focus.full", FOCUS_MAX) });
		}

		el.createDiv({ cls: "tdt-dash-note", text: t("goals.bodyHint") });

		const footer = el.createDiv({ cls: "tdt-modal-footer" });
		const left = footer.createDiv({ cls: "tdt-footer-left" });
		if (g) {
			const del = left.createEl("button", { cls: "mod-warning", text: t("goals.delete"), type: "button" });
			del.addEventListener("click", () => void this.remove());
		}
		const right = footer.createDiv({ cls: "tdt-footer-right" });
		const cancel = right.createEl("button", { text: t("task.cancel"), type: "button" });
		cancel.addEventListener("click", () => this.close());
		this.saveBtn = right.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		this.saveBtn.addEventListener("click", () => void this.save());

		for (const input of [this.nameEl, this.areaEl, this.coverEl]) {
			input.addEventListener("input", () => this.refresh());
			input.addEventListener("keydown", (e) => {
				if (e.key === "Enter" && !e.isComposing) {
					e.preventDefault();
					if (input === this.areaEl && this.areaSuggest?.busy()) return;
					void this.save();
				}
			});
		}
		this.coverEl.addEventListener("input", () => this.refresh());
		this.refresh();
		setTimeout(() => this.nameEl.focus(), 30);
	}

	onClose(): void {
		this.unfit?.();
		this.contentEl.empty();
	}

	private field(parent: HTMLElement, label: string, type: string, value: string, placeholder = ""): HTMLInputElement {
		const wrap = parent.createDiv({ cls: "tdt-field" });
		wrap.createEl("label", { text: label });
		return wrap.createEl("input", { type, value, attr: placeholder ? { placeholder } : undefined });
	}

	private notePath(): string {
		const folder = this.plugin.settings.goalsFolder.replace(/\/+$/, "");
		if (this.existing) return this.existing.path;
		const name = this.nameEl?.value.trim() || "goal";
		return folder ? `${folder}/${name}.md` : name;
	}

	private fields(): GoalFields {
		const status = this.statusEl.value as GoalStatus;
		return {
			name: this.nameEl.value,
			status: (GOAL_STATUSES as readonly string[]).includes(status) ? status : "active",
			focus: this.focusEl.checked,
			area: this.areaEl.value,
			why: this.whyEl.value,
			horizon: this.horizonEl.value,
			start: this.startEl.value,
			end: this.endEl.value,
			cover: this.coverEl.value.trim(),
			coverPos: this.coverPos,
		};
	}

	/** The name a file can actually take. */
	private cleanName(raw: string): string {
		return raw.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
	}

	/** Another goal already has this name. */
	private taken(name: string): boolean {
		const key = goalKey(name);
		return !!key && this.plugin.index.goals.some((g) => g.key === key && g.path !== this.existing?.path);
	}

	private refresh(): boolean {
		const name = this.cleanName(this.nameEl.value);
		const cover = this.coverEl.value.trim();
		const nameOk = !!name && !this.taken(name);
		const coverOk = !cover || !!parseAvatar(cover);
		this.previewEl.empty();
		if (cover !== this.coverKey) {
			this.coverKey = cover;
			this.coverPos = COVER_CENTER;
		}
		const src = goalCoverSrc(this.app, this.notePath(), cover);
		if (src) {
			const img = this.previewEl.createEl("img", { attr: { src, alt: "", draggable: "false" } });
			img.style.objectPosition = formatCoverPosition(this.coverPos);
			this.dragToReposition(img);
			this.previewEl.createDiv({ cls: "tdt-goal-cover-hint", text: t("goals.cover.drag") });
		}
		this.statusMsg.empty();
		this.statusMsg.toggleClass("is-error", !nameOk || !coverOk);
		if (name && this.taken(name)) this.statusMsg.setText(t("goals.exists"));
		else if (!coverOk) this.statusMsg.setText(t("goals.cover.invalid"));
		this.saveBtn.disabled = !nameOk || !coverOk;
		return nameOk && coverOk;
	}

	/**
	 * Picking a horizon sets the end from the start: a month, a quarter or a year later. It only fills
	 * an empty end, or one it filled itself, so a date written by hand stays. With no start it begins today.
	 */
	private fillEnd(): void {
		if (this.endEl.value && !this.endAuto) return;
		const start = this.startEl.value || today();
		const end = endFromHorizon(start, this.horizonEl.value);
		if (!end) return;
		if (!this.startEl.value) this.startEl.value = start;
		this.endEl.value = end;
		this.endAuto = true;
	}

	/** Drag the preview to choose which part of the image shows: the image follows the pointer. */
	private dragToReposition(img: HTMLImageElement): void {
		img.addClass("is-draggable");
		img.addEventListener("pointerdown", (e) => {
			if (e.pointerType === "mouse" && e.button !== 0) return;
			const nw = img.naturalWidth;
			const nh = img.naturalHeight;
			if (!nw || !nh) return;
			e.preventDefault();
			// how far the image overflows its frame on each side is how far it can move
			const scale = Math.max(img.clientWidth / nw, img.clientHeight / nh);
			const roomX = nw * scale - img.clientWidth;
			const roomY = nh * scale - img.clientHeight;
			const x0 = e.clientX;
			const y0 = e.clientY;
			const start = this.coverPos;
			const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
			img.setPointerCapture(e.pointerId);
			img.addClass("is-dragging");
			const onMove = (m: PointerEvent) => {
				this.coverPos = {
					x: roomX > 1 ? clamp(start.x - ((m.clientX - x0) / roomX) * 100) : start.x,
					y: roomY > 1 ? clamp(start.y - ((m.clientY - y0) / roomY) * 100) : start.y,
				};
				img.style.objectPosition = formatCoverPosition(this.coverPos);
			};
			const onUp = () => {
				img.removeEventListener("pointermove", onMove);
				img.removeEventListener("pointerup", onUp);
				img.removeEventListener("pointercancel", onUp);
				img.removeClass("is-dragging");
			};
			img.addEventListener("pointermove", onMove);
			img.addEventListener("pointerup", onUp);
			img.addEventListener("pointercancel", onUp);
		});
	}

	private async save(): Promise<void> {
		if (!this.refresh()) return;
		const fields = this.fields();
		const ed = this.plugin.editor;
		const name = this.existing
			? await ed.run(() => ed.updateGoal(this.existing!, fields))
			: await ed.run(() => ed.createGoal(fields));
		if (!name) return;
		this.onDone?.(name);
		this.close();
	}

	private async remove(): Promise<void> {
		const goal = this.existing;
		if (!goal || !window.confirm(t("goals.delete.confirm", goal.note))) return;
		const ok = await this.plugin.editor.run(() => this.plugin.editor.deleteGoal(goal));
		if (!ok) return;
		this.onDone?.(goal.note, true);
		this.close();
	}
}
