import { FuzzySuggestModal, Menu, Modal, TFile, getIconIds, normalizePath, setIcon, type App } from "obsidian";
import { addDays, nextWeekday, parseYmd, today } from "../dates";
import { COVER_CENTER, FOCUS_MAX, GOAL_STATUSES, HORIZONS, datesForHorizon, formatCoverPosition, goalKey, type CoverPosition, type Goal, type GoalFields, type GoalStatus } from "../goals";
import { locale, t } from "../i18n";
import type ObdoistPlugin from "../main";
import { parseAvatar } from "../members";
import { attachAreaSuggest } from "./AreaSuggest";
import { avatarCircle } from "./Avatar";
import { attachLinkSuggest } from "./LinkSuggest";
import { closeActivePopover, openPopover, popItem } from "./Popover";
import { openAssigneePicker } from "./TaskProps";
import { dateClass, dateLabel } from "./TaskRow";
import { bindTitleField, fitTextarea } from "./titlefield";
import { IMAGE, PendingImage, uploadImage, watchImagePaste } from "./imagepick";
import { fitModalToViewport } from "./viewport";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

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

let iconSet: Set<string> | undefined;
/** The first of `names` this Obsidian actually has (icon ids changed between versions). */
function pickIcon(names: string[]): string {
	if (!iconSet) iconSet = new Set(getIconIds());
	return names.find((name) => iconSet!.has(name) || iconSet!.has(`lucide-${name}`)) ?? names[names.length - 1];
}

function statusIcon(status: GoalStatus): string {
	const candidates: Record<GoalStatus, string[]> = {
		active: ["circle"],
		paused: ["circle-pause", "pause-circle", "pause"],
		completed: ["circle-check", "check-circle-2", "check-circle", "check"],
		abandoned: ["circle-slash", "slash", "circle-x", "x-circle", "x"],
	};
	return pickIcon(candidates[status]);
}

function shortDate(s: string): string {
	return new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric", month: "short" }).format(parseYmd(s));
}

/**
 * Create or edit a goal, laid out like the task dialog: a borderless title, the "why"
 * as a quiet description, and the rest as chips. The long note stays in the markdown.
 * `onDone` receives the note name, or `deleted` when the note was trashed.
 */
export class GoalDialog extends Modal {
	private nameEl!: HTMLTextAreaElement;
	private whyEl?: HTMLTextAreaElement;
	private descWrap!: HTMLElement;
	private propsEl!: HTMLElement;
	private previewEl!: HTMLElement;
	private statusMsg!: HTMLElement;
	private saveBtn!: HTMLButtonElement;
	private unbindTitle?: () => void;
	private unfit?: () => void;
	private unwatchPaste?: () => void;
	/** an image from the device; the cover field shows its file name until it is saved */
	private upload = new PendingImage();
	private draft: GoalFields;
	/** the why field is open, even when it is still empty */
	private whyOpen: boolean;
	/** which part of the cover shows; dragging the preview changes it */
	private coverPos: CoverPosition;
	/** the cover the position belongs to: another image starts centred again */
	private coverKey: string;
	/** the horizon filled in that date, so a different horizon may change it and "no horizon" takes it back */
	private startAuto = false;
	private endAuto = false;

	constructor(
		private plugin: ObdoistPlugin,
		private existing?: Goal,
		private onDone?: (name: string, deleted?: boolean) => void,
	) {
		super(plugin.app);
		const g = existing;
		this.coverPos = g?.coverPos ? { ...g.coverPos } : { ...COVER_CENTER };
		this.coverKey = g?.cover ?? "";
		this.whyOpen = !!g?.why;
		this.draft = {
			name: g?.note ?? "",
			status: g?.status ?? "active",
			focus: !!g?.focus,
			area: g?.area ?? "",
			why: g?.why ?? "",
			assignee: g?.assignee ?? "",
			horizon: g?.horizon ?? "",
			start: g?.start ?? "",
			end: g?.end ?? "",
			cover: g?.cover ?? "",
			coverPos: this.coverPos,
		};
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-detail", "tdt-goal-dialog");
		this.unfit = fitModalToViewport(this);
		const el = this.contentEl;
		const g = this.existing;

		const head = el.createDiv({ cls: "tdt-detail-head" });
		const title = head.createEl("textarea", {
			cls: "tdt-detail-title",
			attr: { rows: "1", enterkeyhint: "done", placeholder: t("goals.name.ph"), "aria-label": t("goals.name") },
		});
		title.value = this.draft.name;
		this.nameEl = title;
		this.unbindTitle = bindTitleField(title);
		const titleLinks = attachLinkSuggest(this.app, title, this.notePath());
		title.addEventListener("input", () => {
			this.draft.name = title.value;
			this.syncValidity();
		});
		title.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !e.isComposing && !titleLinks.busy()) {
				e.preventDefault();
				void this.save();
			}
		});
		if (g) {
			const more = head.createEl("button", { cls: "clickable-icon tdt-detail-more", type: "button", attr: { "aria-label": t("detail.more") } });
			setIcon(more, "more-horizontal");
			more.addEventListener("click", (ev) => this.openMore(ev));
		}

		this.descWrap = el.createDiv({ cls: "tdt-desc-wrap" });
		this.drawWhy();

		this.statusMsg = el.createDiv({ cls: "tdt-query-status" });
		this.propsEl = el.createDiv({ cls: "tdt-props" });
		this.previewEl = el.createDiv({ cls: "tdt-goal-cover-preview" });
		el.createDiv({ cls: "tdt-goal-hint", text: t("goals.bodyHint") });

		const footer = el.createDiv({ cls: "tdt-modal-footer tdt-detail-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		cancel.addEventListener("click", () => this.close());
		this.saveBtn = footer.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		this.saveBtn.addEventListener("click", () => void this.save());

		el.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.defaultPrevented) {
				e.preventDefault();
				void this.save();
			}
		});

		this.unwatchPaste = watchImagePaste(this.containerEl, (file) => this.useFile(file));
		this.paint();
		window.setTimeout(() => this.nameEl.focus(), 30);
	}

	/** The cover becomes an image of the device. */
	private useFile(file: File): void {
		closeActivePopover();
		this.setCover("");
		this.upload.set(file);
		this.draft.cover = this.upload.name ?? "";
		this.paint();
	}

	onClose(): void {
		this.unwatchPaste?.();
		this.upload.set(null);
		closeActivePopover();
		this.unbindTitle?.();
		this.unbindTitle = undefined;
		this.unfit?.();
		this.contentEl.empty();
	}

	private openMore(e: MouseEvent): void {
		const goal = this.existing;
		if (!goal) return;
		const menu = new Menu();
		menu.addItem((i) =>
			i
				.setTitle(t("goals.openNote"))
				.setIcon("file-text")
				.onClick(() => {
					void this.app.workspace.openLinkText(goal.path, "", false);
					this.close();
				}),
		);
		menu.addSeparator();
		menu.addItem((i) =>
			i
				.setTitle(t("goals.delete"))
				.setIcon("trash-2")
				.onClick(() => void this.remove()),
		);
		menu.showAtMouseEvent(e);
	}

	/** Ghost button until there is a why, then the same borderless field as a task description. */
	private drawWhy(focus = false): void {
		this.whyEl = undefined;
		this.descWrap.empty();
		if (!this.draft.why && !this.whyOpen) {
			const add = this.descWrap.createEl("button", { cls: "tdt-ghost-btn", type: "button" });
			setIcon(add.createSpan({ cls: "tdt-ico" }), "align-left");
			add.createSpan({ text: t("goals.addWhy") });
			add.addEventListener("click", () => {
				this.whyOpen = true;
				this.drawWhy(true);
			});
			return;
		}
		const why = this.descWrap.createEl("textarea", {
			cls: "tdt-detail-desc tdt-desc-text",
			attr: { placeholder: t("goals.why.ph"), rows: "1", "aria-label": t("goals.why") },
		});
		why.value = this.draft.why;
		this.whyEl = why;
		const grow = () => {
			fitTextarea(why, 280);
		};
		why.addEventListener("input", () => {
			this.draft.why = why.value;
			grow();
		});
		attachLinkSuggest(this.app, why, this.notePath());
		window.setTimeout(grow, 0);
		if (focus) window.setTimeout(() => why.focus(), 0);
	}

	private paint(): void {
		this.drawChips();
		this.paintPreview();
		this.syncValidity();
	}

	private drawChips(): void {
		const box = this.propsEl;
		box.empty();
		const todayS = today();
		const chip = (opts: { icon: string; lead?: (el: HTMLElement) => void; text: string; empty?: boolean; cls?: string; open: (anchor: HTMLElement) => void }) => {
			const b = box.createEl("button", {
				cls: `tdt-prop${opts.empty ? " is-empty" : ""}${opts.cls ? ` ${opts.cls}` : ""}`,
				type: "button",
			});
			const ico = b.createSpan({ cls: "tdt-ico" });
			if (opts.lead) opts.lead(ico);
			else setIcon(ico, opts.icon);
			b.createSpan({ cls: "tdt-prop-text", text: opts.text });
			b.addEventListener("click", () => opts.open(b));
		};

		const status = this.draft.status;
		chip({
			icon: statusIcon(status),
			text: t(`goals.status.${status}`),
			cls: "tdt-goal-prop-status",
			open: (a) => this.openStatus(a),
		});

		const who = this.draft.assignee;
		if (who || this.plugin.index.members.length) {
			chip({
				icon: "user",
				lead: who ? (el) => void avatarCircle(el, this.plugin, who, { small: true }) : undefined,
				text: who ? (this.plugin.index.memberByName(who)?.name ?? who) : t("layout.assignee"),
				empty: !who,
				open: (a) =>
					openAssigneePicker(this.plugin, a, who, (v) => {
						this.draft.assignee = v;
						this.paint();
					}),
			});
		}

		const horizon = this.draft.horizon;
		const knownHorizon = (HORIZONS as readonly string[]).includes(horizon);
		chip({
			icon: pickIcon(["clock"]),
			text: !horizon ? t("goals.horizon") : knownHorizon ? t(`goals.h.${horizon}`) : horizon,
			empty: !horizon,
			open: (a) => this.openHorizon(a),
		});

		chip({
			icon: "calendar",
			text: this.dateText(this.draft.start, t("goals.start"), todayS),
			empty: !this.draft.start,
			open: (a) => this.openDate(a, "start"),
		});
		chip({
			icon: "target",
			text: this.dateText(this.draft.end, t("goals.end"), todayS),
			empty: !this.draft.end,
			cls: YMD.test(this.draft.end) ? `tdt-date ${dateClass(this.draft.end, todayS)}` : "",
			open: (a) => this.openDate(a, "end"),
		});

		chip({
			icon: pickIcon(["layers", "folder"]),
			text: this.draft.area.trim() || t("goals.area"),
			empty: !this.draft.area.trim(),
			open: (a) => this.openArea(a),
		});
		chip({
			icon: pickIcon(["star", "bookmark"]),
			text: t("goals.focus"),
			empty: !this.draft.focus,
			cls: "tdt-goal-prop-focus",
			open: (a) => this.onFocus(a),
		});
		chip({
			icon: pickIcon(["image", "file-image", "paperclip"]),
			text: t("goals.cover"),
			empty: !this.draft.cover.trim(),
			open: (a) => this.openCover(a),
		});
	}

	private openStatus(anchor: HTMLElement): void {
		this.openChoices(
			anchor,
			GOAL_STATUSES.map((s) => ({
				icon: statusIcon(s),
				label: t(`goals.status.${s}`),
				checked: this.draft.status === s,
				run: () => {
					this.draft.status = s;
				},
			})),
		);
	}

	private openHorizon(anchor: HTMLElement): void {
		const cur = this.draft.horizon;
		const rows: { icon: string; label: string; value: string }[] = [
			{ icon: "x", label: t("goals.h.none"), value: "" },
			...HORIZONS.map((h) => ({ icon: pickIcon(["clock"]), label: t(`goals.h.${h}`), value: h })),
		];
		if (cur && !(HORIZONS as readonly string[]).includes(cur)) rows.push({ icon: pickIcon(["clock"]), label: cur, value: cur });
		this.openChoices(
			anchor,
			rows.map((r) => ({
				icon: r.icon,
				label: r.label,
				checked: cur === r.value,
				run: () => {
					this.draft.horizon = r.value;
					this.fillDates();
				},
			})),
		);
	}

	private openChoices(anchor: HTMLElement, rows: { icon: string; label: string; checked?: boolean; run: () => void }[]): void {
		openPopover(anchor, (ctx) => {
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
			for (const row of rows) {
				popItem(list, {
					icon: row.icon,
					label: row.label,
					checked: row.checked,
					onClick: () => {
						row.run();
						ctx.close();
						this.paint();
					},
				});
			}
			ctx.place();
		});
	}

	private openDate(anchor: HTMLElement, which: "start" | "end"): void {
		const todayS = today();
		openPopover(anchor, (ctx) => {
			const current = this.draft[which];
			const apply = (v: string) => {
				if (which === "start") {
					this.draft.start = v;
					this.startAuto = false;
					// clearing a start stops the horizon from putting today straight back
					if (!v) this.endAuto = false;
					else if (this.endAuto) this.fillDates();
				} else {
					this.draft.end = v;
					this.endAuto = false;
				}
				ctx.close();
				this.paint();
			};
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
			const weekStart = this.plugin.settings.weekStart;
			const quick = [
				{ icon: "calendar", label: t("today"), value: todayS },
				{ icon: "sunrise", label: t("tomorrow"), value: addDays(todayS, 1) },
				{ icon: "sofa", label: t("thisWeekend"), value: nextWeekday(todayS, 6) },
				{ icon: "calendar-plus", label: t("nextWeek"), value: nextWeekday(todayS, weekStart) },
			];
			for (const q of quick) {
				popItem(list, {
					icon: q.icon,
					label: q.label,
					detail: shortDate(q.value),
					checked: current === q.value,
					onClick: () => apply(q.value),
				});
			}
			if (current) popItem(list, { icon: "calendar-x", label: t("noDate"), onClick: () => apply("") });
			const pick = ctx.pop.createDiv({ cls: "tdt-pop-field" });
			const date = pick.createEl("input", {
				type: "date",
				value: YMD.test(current) ? current : "",
				attr: { "aria-label": which === "start" ? t("goals.start") : t("goals.end") },
			});
			date.addEventListener("change", () => apply(date.value));
			ctx.place();
		});
	}

	private openArea(anchor: HTMLElement): void {
		openPopover(anchor, (ctx) => {
			const field = ctx.pop.createDiv({ cls: "tdt-pop-field" });
			const input = field.createEl("input", {
				type: "text",
				value: this.draft.area,
				attr: { placeholder: t("goals.area"), "aria-label": t("goals.area") },
			});
			input.autocomplete = "off";
			const suggest = attachAreaSuggest(this.plugin, input);
			input.addEventListener("input", () => {
				this.draft.area = input.value;
				this.drawChips();
			});
			input.addEventListener("keydown", (e) => {
				if (e.key === "Enter" && !e.isComposing && !suggest.busy()) {
					e.preventDefault();
					ctx.close();
				}
			});
			if (this.draft.area.trim()) {
				const list = ctx.pop.createDiv({ cls: "tdt-pop-list is-separated" });
				popItem(list, {
					icon: "x",
					label: t("goals.noArea"),
					onClick: () => {
						this.draft.area = "";
						ctx.close();
						this.paint();
					},
				});
			}
			input.focus({ preventScroll: true });
			input.setSelectionRange(input.value.length, input.value.length);
			ctx.place();
		});
	}

	private openCover(anchor: HTMLElement): void {
		openPopover(
			anchor,
			(ctx) => {
				const field = ctx.pop.createDiv({ cls: "tdt-pop-field" });
				const input = field.createEl("input", {
					type: "text",
					value: this.draft.cover,
					attr: { placeholder: t("goals.cover.ph"), spellcheck: "false", "aria-label": t("goals.cover") },
				});
				const hint = ctx.pop.createDiv({ cls: "tdt-pop-hint" });
				const syncHint = () => {
					const cover = input.value.trim();
					const bad = !!cover && !this.upload.name && !parseAvatar(cover);
					hint.setText(bad ? t("goals.cover.invalid") : "");
					hint.toggleClass("is-error", bad);
				};
				input.addEventListener("input", () => {
					this.setCover(input.value);
					syncHint();
					this.paintPreview();
					this.syncValidity();
					this.drawChips();
					ctx.place();
				});
				input.addEventListener("keydown", (e) => {
					if (e.key === "Enter" && !e.isComposing) {
						e.preventDefault();
						ctx.close();
					}
				});
				const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
				popItem(list, {
					icon: pickIcon(["upload", "image-up", "paperclip"]),
					label: t("image.upload"),
					onClick: () => uploadImage(anchor.ownerDocument, (file) => this.useFile(file)),
				});
				popItem(list, {
					icon: pickIcon(["image", "file-image", "paperclip"]),
					label: t("member.pick.btn"),
					onClick: () => {
						ctx.close();
						new ImagePicker(this.app, (file) => {
							this.setCover(`[[${this.app.metadataCache.fileToLinktext(file, this.notePath())}]]`);
							this.paint();
						}).open();
					},
				});
				if (this.draft.cover.trim()) {
					popItem(list, {
						icon: "x",
						label: t("goals.cover.clear"),
						onClick: () => {
							this.setCover("");
							ctx.close();
							this.paint();
						},
					});
				}
				syncHint();
				input.focus({ preventScroll: true });
				input.setSelectionRange(input.value.length, input.value.length);
				ctx.place();
			},
			{ width: 320 },
		);
	}

	/** Another goal already holds the focus slots, so this one cannot join them. */
	private focusFull(): boolean {
		const path = this.existing?.path;
		const n = this.plugin.index.goals.filter((x) => x.focus && x.status === "active" && x.path !== path).length;
		return n >= FOCUS_MAX;
	}

	private onFocus(anchor: HTMLElement): void {
		if (!this.draft.focus && this.focusFull()) {
			openPopover(anchor, (ctx) => {
				ctx.pop.createDiv({ cls: "tdt-pop-hint", text: t("goals.focus.full", FOCUS_MAX) });
				ctx.place();
			});
			return;
		}
		this.draft.focus = !this.draft.focus;
		this.paint();
	}

	private dateText(value: string, emptyLabel: string, todayS: string): string {
		if (!value) return emptyLabel;
		return YMD.test(value) ? dateLabel(value, todayS) : value;
	}

	private notePath(): string {
		const folder = this.plugin.settings.goalsFolder.replace(/\/+$/, "");
		if (this.existing) return this.existing.path;
		const name = this.nameEl?.value.trim() || this.draft.name.trim() || "goal";
		return folder ? `${folder}/${name}.md` : name;
	}

	private fields(): GoalFields {
		const status = this.draft.status;
		return {
			...this.draft,
			name: this.nameEl.value,
			why: this.whyEl ? this.whyEl.value : this.draft.why,
			status: (GOAL_STATUSES as readonly string[]).includes(status) ? status : "active",
			cover: this.draft.cover.trim(),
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

	/** Remember a new cover string. A different image starts centred again. */
	private setCover(raw: string): void {
		const cover = raw.trim();
		if (this.upload.name) {
			this.upload.set(null);
			this.coverKey = "";
			this.coverPos = { ...COVER_CENTER };
		}
		if (cover !== this.coverKey) {
			this.coverKey = cover;
			this.coverPos = { ...COVER_CENTER };
		}
		this.draft.cover = raw;
		this.draft.coverPos = this.coverPos;
	}

	private paintPreview(): void {
		const cover = this.draft.cover.trim();
		this.previewEl.empty();
		const src = this.upload.url ?? goalCoverSrc(this.app, this.notePath(), cover);
		if (!src) return;
		const img = this.previewEl.createEl("img", { attr: { src, alt: "", draggable: "false" } });
		img.style.objectPosition = formatCoverPosition(this.coverPos);
		this.dragToReposition(img);
		this.previewEl.createDiv({ cls: "tdt-goal-cover-hint", text: t("goals.cover.drag") });
	}

	/** Name and cover decide whether Save is allowed. The message only appears when something is wrong. */
	private syncValidity(): boolean {
		const name = this.cleanName(this.nameEl?.value ?? this.draft.name);
		const cover = this.draft.cover.trim();
		const nameOk = !!name && !this.taken(name);
		const coverOk = !cover || !!this.upload.name || !!parseAvatar(cover);
		this.statusMsg.empty();
		this.statusMsg.toggleClass("is-error", !nameOk || !coverOk);
		if (name && this.taken(name)) this.statusMsg.setText(t("goals.exists"));
		else if (!coverOk) this.statusMsg.setText(t("goals.cover.invalid"));
		if (this.saveBtn) this.saveBtn.disabled = !nameOk || !coverOk;
		return nameOk && coverOk;
	}

	/** Set the dates the picked horizon stands for, or take back the ones it filled in. */
	private fillDates(): void {
		const d = datesForHorizon({ start: this.draft.start, end: this.draft.end, startAuto: this.startAuto, endAuto: this.endAuto }, this.draft.horizon, today());
		this.draft.start = d.start;
		this.draft.end = d.end;
		this.startAuto = d.startAuto;
		this.endAuto = d.endAuto;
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
				this.draft.coverPos = this.coverPos;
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
		if (!this.syncValidity()) return;
		const fields = this.fields();
		const ed = this.plugin.editor;
		const name = this.existing
			? await ed.run(async () => ed.updateGoal(this.existing!, fields, await this.upload.read()))
			: await ed.run(async () => ed.createGoal(fields, await this.upload.read()));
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
