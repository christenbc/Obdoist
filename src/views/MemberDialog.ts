import { FuzzySuggestModal, Modal, TFile, type App } from "obsidian";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import { isCssColor, isEmail, memberKey, memberReferences, parseAvatar, sanitizeMemberName, type Member } from "../members";
import { renderColorPicker } from "./ColorPicker";
import { memberAvatar } from "./Avatar";
import { IMAGE, PendingImage, uploadImage, watchImagePaste } from "./imagepick";
import { fitModalToViewport } from "./viewport";

/** Pick an image of the vault for an avatar. */
class ImagePicker extends FuzzySuggestModal<TFile> {
	constructor(app: App, private onPick: (file: TFile) => void) {
		super(app);
		this.setPlaceholder(t("member.pick"));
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

/** `settings.me` and the saved Layout assignee filters (tasks and goals) hold a member key: follow a rename. */
export async function memberRenamed(plugin: ObdoistPlugin, oldKey: string, newKey: string): Promise<void> {
	if (oldKey === newKey) return;
	const s = plugin.settings;
	let changed = false;
	if (plugin.renameMe(oldKey, newKey)) changed = true;
	for (const v of Object.values(s.views)) {
		if (v.assignee === oldKey) {
			v.assignee = newKey;
			changed = true;
		}
	}
	if (s.goalsLayout.assignee === oldKey) {
		s.goalsLayout = { ...s.goalsLayout, assignee: newKey };
		changed = true;
	}
	if (changed) await plugin.saveSettings();
}

/**
 * Ask, then send a member's note to the trash. The question says how many tasks, comments and goals
 * mention them: those keep the name, without a link. Clears "Me" when it was this member.
 */
export async function confirmDeleteMember(plugin: ObdoistPlugin, member: Member): Promise<boolean> {
	const r = memberReferences(plugin.index.all, member.key);
	const goals = plugin.index.goals.filter((g) => g.assignee && memberKey(g.assignee) === member.key).length;
	if (!window.confirm(t("member.delete.confirm", member.name, r.assigned, r.openAssigned, r.comments, goals))) return false;
	const ok = await plugin.editor.run(() => plugin.editor.deleteMember(member));
	if (!ok) return false;
	if (plugin.settings.me === member.key) {
		plugin.setMe("");
		await plugin.saveSettings();
	}
	plugin.refreshViews();
	return true;
}

/** Create or edit a member: name (renames the note), email, colour and avatar. */
export class MemberDialog extends Modal {
	private nameEl!: HTMLInputElement;
	private avatarEl!: HTMLInputElement;
	private emailEl!: HTMLInputElement;
	private emailStatusEl!: HTMLElement;
	private previewEl!: HTMLElement;
	private statusEl!: HTMLElement;
	private saveBtn!: HTMLButtonElement;
	/** undefined = automatic (derived from the name) */
	private color: string | undefined;
	/** the colour was changed in this dialog (an odd value already in the note stays unless it is) */
	private colorTouched = false;
	private unfit?: () => void;
	private unwatchPaste?: () => void;
	/** an image from the device; the avatar field shows its file name until it is saved */
	private upload = new PendingImage();

	constructor(private plugin: ObdoistPlugin, private existing?: Member) {
		super(plugin.app);
		this.color = existing?.color && isCssColor(existing.color) ? existing.color : undefined;
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-member-dialog");
		this.unfit = fitModalToViewport(this);
		const el = this.contentEl;
		el.createEl("h3", { text: this.existing ? t("member.edit") : t("member.new") });

		this.previewEl = el.createDiv({ cls: "tdt-member-preview" });

		const f1 = el.createDiv({ cls: "tdt-field" });
		f1.createEl("label", { text: t("member.name") });
		this.nameEl = f1.createEl("input", { type: "text", value: this.existing?.name ?? "", attr: { placeholder: t("member.name.ph") } });
		this.statusEl = f1.createDiv({ cls: "tdt-query-status" });

		const fe = el.createDiv({ cls: "tdt-field" });
		fe.createEl("label", { text: t("member.email") });
		this.emailEl = fe.createEl("input", { type: "email", value: this.existing?.email ?? "", attr: { placeholder: t("member.email.ph"), spellcheck: "false", autocomplete: "off" } });
		this.emailStatusEl = fe.createDiv({ cls: "tdt-query-status" });

		const f2 = el.createDiv({ cls: "tdt-field" });
		f2.createEl("label", { text: t("member.color") });
		renderColorPicker(f2.createDiv(), {
			value: this.color,
			asHex: true,
			clear: { label: t("member.auto") },
			saved: this.plugin.settings.savedColors,
			onPick: (color) => {
				this.color = color ?? undefined;
				this.colorTouched = true;
				this.refresh();
			},
			onRemember: (hex) => void this.plugin.rememberSavedColor(hex),
			onForget: (hex) => void this.plugin.forgetSavedColor(hex),
		});

		const f3 = el.createDiv({ cls: "tdt-field" });
		f3.createEl("label", { text: t("member.avatar") });
		const avatarRow = f3.createDiv({ cls: "tdt-member-avatarrow" });
		this.avatarEl = avatarRow.createEl("input", { type: "text", value: this.existing?.avatar ?? "", attr: { placeholder: t("member.avatar.ph"), spellcheck: "false" } });
		const useFile = (file: File) => {
			this.upload.set(file);
			this.avatarEl.value = this.upload.name ?? "";
			this.refresh();
		};
		this.unwatchPaste = watchImagePaste(this.containerEl, useFile);
		const actions = f3.createDiv({ cls: "tdt-member-avatarrow is-actions" });
		const up = actions.createEl("button", { text: t("image.upload"), type: "button" });
		up.addEventListener("click", () => uploadImage(up.ownerDocument, useFile));
		const pick = actions.createEl("button", { text: t("member.pick.btn"), type: "button" });
		pick.addEventListener("click", () =>
			new ImagePicker(this.app, (file) => {
				this.upload.set(null);
				this.avatarEl.value = `[[${this.app.metadataCache.fileToLinktext(file, this.memberPath())}]]`;
				this.refresh();
			}).open(),
		);
		const clear = actions.createEl("button", { text: t("member.avatar.clear"), type: "button" });
		clear.addEventListener("click", () => {
			this.upload.set(null);
			this.avatarEl.value = "";
			this.refresh();
		});

		const footer = el.createDiv({ cls: "tdt-modal-footer" });
		const left = footer.createDiv({ cls: "tdt-footer-left" });
		if (this.existing) {
			const del = left.createEl("button", { cls: "mod-warning", text: t("member.delete"), type: "button" });
			del.addEventListener("click", () => void this.remove());
		}
		const right = footer.createDiv({ cls: "tdt-footer-right" });
		const cancel = right.createEl("button", { text: t("task.cancel"), type: "button" });
		cancel.addEventListener("click", () => this.close());
		this.saveBtn = right.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		this.saveBtn.addEventListener("click", () => void this.save());

		this.nameEl.addEventListener("input", () => this.refresh());
		this.avatarEl.addEventListener("input", () => {
			this.upload.set(null); // typing a link replaces the chosen file
			this.refresh();
		});
		this.emailEl.addEventListener("input", () => this.refresh());
		for (const input of [this.nameEl, this.emailEl, this.avatarEl]) {
			input.addEventListener("keydown", (e) => {
				if (e.key === "Enter" && !e.isComposing) {
					e.preventDefault();
					void this.save();
				}
			});
		}
		this.refresh();
		window.setTimeout(() => this.nameEl.focus(), 30);
	}

	onClose(): void {
		this.unwatchPaste?.();
		this.upload.set(null);
		this.unfit?.();
		this.contentEl.empty();
	}

	private memberPath(): string {
		return this.existing?.path ?? `${this.plugin.settings.membersFolder}/${sanitizeMemberName(this.nameEl?.value ?? "") || "member"}.md`;
	}

	/** The member as the form describes it so far. */
	private draft(): Member {
		const name = sanitizeMemberName(this.nameEl.value);
		const note = this.existing && name === this.existing.name ? this.existing.note : name;
		return {
			key: memberKey(note || "?"),
			name: name || "?",
			note: note || "?",
			path: this.memberPath(),
			color: this.color,
			avatar: this.avatarEl.value.trim() || undefined,
			email: this.emailEl.value.trim() || undefined,
		};
	}

	/** Another member already goes by this name. */
	private taken(name: string): boolean {
		const key = memberKey(name);
		return !!name && this.plugin.index.members.some((m) => m.key === key && m.path !== this.existing?.path);
	}

	/** Redraw the preview and check the form. Returns true when it can be saved. */
	private refresh(): boolean {
		const d = this.draft();
		this.previewEl.empty();
		memberAvatar(this.previewEl, this.app, d, { src: this.upload.url });
		const name = sanitizeMemberName(this.nameEl.value);
		const avatar = this.avatarEl.value.trim();
		const nameOk = !!name && !this.taken(name);
		const avatarOk = !avatar || !!this.upload.name || !!parseAvatar(avatar);
		const email = this.emailEl.value.trim();
		const emailOk = !email || isEmail(email);
		this.emailStatusEl.empty();
		this.emailStatusEl.toggleClass("is-error", !emailOk);
		if (!emailOk) this.emailStatusEl.setText(t("member.email.invalid"));
		this.statusEl.empty();
		this.statusEl.toggleClass("is-error", !nameOk || !avatarOk);
		if (name && this.taken(name)) this.statusEl.setText(t("member.exists"));
		else if (!avatarOk) this.statusEl.setText(t("member.avatar.invalid"));
		this.saveBtn.disabled = !nameOk || !avatarOk || !emailOk;
		return nameOk && avatarOk && emailOk;
	}

	private async save(): Promise<void> {
		if (!this.refresh()) return;
		const name = sanitizeMemberName(this.nameEl.value);
		const avatar = this.avatarEl.value.trim();
		const email = this.emailEl.value.trim();
		const editor = this.plugin.editor;
		const upload = this.upload;
		if (!this.existing) {
			const m = await editor.run(async () => editor.createMember(name, { color: this.color, avatar, email }, await upload.read()));
			if (!m) return;
		} else {
			const cur = this.existing;
			const renamed = name !== cur.name;
			if (renamed && !(this.app.vault as unknown as { getConfig(k: string): unknown }).getConfig("alwaysUpdateLinks") && !window.confirm(t("member.linksOff"))) return;
			const updated = await editor.run(async () =>
				editor.updateMember(cur, {
					name: renamed ? name : undefined,
					color: this.colorTouched ? (this.color ?? null) : undefined,
					avatar: avatar === (cur.avatar ?? "") ? undefined : avatar || null,
					email: email === (cur.email ?? "") ? undefined : email || null,
				}, await upload.read()),
			);
			if (!updated) return;
			await memberRenamed(this.plugin, cur.key, updated.key);
		}
		this.plugin.refreshViews();
		this.close();
	}

	private async remove(): Promise<void> {
		if (!this.existing) return;
		if (await confirmDeleteMember(this.plugin, this.existing)) this.close();
	}
}
