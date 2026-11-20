import { FuzzySuggestModal, Modal, TFile, normalizePath, type App } from "obsidian";
import { today } from "../dates";
import { GOAL_STATUSES, goalKey, type Goal, type GoalFields, type GoalStatus } from "../goals";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import { parseAvatar } from "../members";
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
	private horizonEl!: HTMLInputElement;
	private startEl!: HTMLInputElement;
	private endEl!: HTMLInputElement;
	private parentEl!: HTMLInputElement;
	private progressEl!: HTMLInputElement;
	private previewEl!: HTMLElement;
	private statusMsg!: HTMLElement;
	private saveBtn!: HTMLButtonElement;
	private unfit?: () => void;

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
		const year = today().slice(0, 4);
		el.createEl("h3", { text: g ? t("goals.edit") : t("goals.new") });
		this.previewEl = el.createDiv({ cls: "tdt-goal-cover-preview" });

		this.nameEl = this.field(el, t("goals.name"), "text", g?.note ?? "", t("goals.name.ph"));
		this.statusMsg = el.createDiv({ cls: "tdt-query-status" });

		const status = el.createDiv({ cls: "tdt-field" });
		status.createEl("label", { text: t("goals.status") });
		this.statusEl = status.createEl("select");
		for (const s of GOAL_STATUSES) this.statusEl.createEl("option", { value: s, text: t(`goals.status.${s}`) });
		this.statusEl.value = g?.status ?? "activo";

		this.areaEl = this.field(el, t("goals.area"), "text", g?.area ?? "");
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

		this.horizonEl = this.field(el, t("goals.horizon"), "text", g?.horizon ?? (g ? "" : "año"));
		const dates = el.createDiv({ cls: "tdt-goal-dates" });
		this.startEl = this.field(dates, t("goals.start"), "date", g?.start ?? (g ? "" : today()));
		this.endEl = this.field(dates, t("goals.end"), "date", g?.end ?? (g ? "" : `${year}-12-31`));
		this.parentEl = this.field(el, t("goals.parent"), "text", g?.parent ?? "");
		this.progressEl = this.field(el, t("goals.progress"), "number", String(g?.progress ?? 0));
		this.progressEl.min = "0";
		this.progressEl.max = "100";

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

		for (const input of [this.nameEl, this.areaEl, this.coverEl, this.horizonEl, this.parentEl]) {
			input.addEventListener("input", () => this.refresh());
			input.addEventListener("keydown", (e) => {
				if (e.key === "Enter" && !e.isComposing) {
					e.preventDefault();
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
		const n = Number(this.progressEl.value);
		return {
			name: this.nameEl.value,
			status: (GOAL_STATUSES as readonly string[]).includes(status) ? status : "activo",
			progress: Number.isFinite(n) ? n : 0,
			area: this.areaEl.value,
			why: this.whyEl.value,
			horizon: this.horizonEl.value,
			start: this.startEl.value,
			end: this.endEl.value,
			parent: this.parentEl.value,
			cover: this.coverEl.value.trim(),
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
		const src = goalCoverSrc(this.app, this.notePath(), cover);
		if (src) this.previewEl.createEl("img", { attr: { src, alt: "" } });
		this.statusMsg.empty();
		this.statusMsg.toggleClass("is-error", !nameOk || !coverOk);
		if (name && this.taken(name)) this.statusMsg.setText(t("goals.exists"));
		else if (!coverOk) this.statusMsg.setText(t("goals.cover.invalid"));
		this.saveBtn.disabled = !nameOk || !coverOk;
		return nameOk && coverOk;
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
