import { App, Modal } from "obsidian";
import { t } from "../i18n";
import { renderColorPicker } from "./ColorPicker";
import { attachLinkSuggest } from "./LinkSuggest";

export interface SectionInput {
	name: string;
	description: string;
	/** set when the dialog offered a colour picker; null is the default (no colour) */
	color?: string | null;
}

/** Colour field shown in the dialog, saved with the rest when the user confirms. */
export interface PromptColor {
	label: string;
	/** palette name or `#rrggbb`; empty means the default */
	value?: string;
	clearLabel: string;
	saved: readonly string[];
	onRemember: (hex: string) => void;
	onForget: (hex: string) => void;
}

export interface PromptOptions {
	name?: string;
	description?: string;
	/** show the description box (default true) */
	withDescription?: boolean;
	placeholder?: string;
	color?: PromptColor;
}

class SectionDialog extends Modal {
	private done = false;
	private picked: string | null;

	constructor(
		app: App,
		private title: string,
		private initial: SectionInput,
		private resolve: (v: SectionInput | null) => void,
		private opts: { withDescription: boolean; placeholder: string; color?: PromptColor },
	) {
		super(app);
		this.picked = opts.color?.value || null;
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-prompt");
		// the modal already reserves a title row; a second heading below it leaves a blank band
		this.titleEl.setText(this.title);
		const name = this.contentEl.createEl("input", {
			type: "text",
			cls: "tdt-prompt-input",
			value: this.initial.name,
			attr: { placeholder: this.opts.placeholder, enterkeyhint: this.opts.withDescription ? "next" : "done" },
		});
		const desc = this.contentEl.createEl("textarea", {
			cls: "tdt-prompt-desc",
			attr: { placeholder: t("task.desc.ph"), rows: "3" },
		});
		desc.value = this.initial.description;
		if (this.opts.withDescription) attachLinkSuggest(this.app, desc);
		else desc.hide();

		const color = this.opts.color;
		if (color) {
			const field = this.contentEl.createDiv({ cls: "tdt-field tdt-prompt-color" });
			field.createEl("label", { text: color.label });
			renderColorPicker(field.createDiv(), {
				value: this.picked ?? undefined,
				clear: { label: color.clearLabel },
				saved: color.saved,
				onPick: (next) => {
					this.picked = next;
				},
				onRemember: color.onRemember,
				onForget: color.onForget,
			});
		}

		const footer = this.contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const ok = footer.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		const submit = () => {
			const n = name.value.replace(/\s+/g, " ").trim();
			if (!n) return name.focus();
			this.done = true;
			const out: SectionInput = { name: n, description: desc.value.trim() };
			if (this.opts.color) out.color = this.picked;
			this.resolve(out);
			this.close();
		};
		cancel.addEventListener("click", () => this.close());
		ok.addEventListener("click", submit);
		name.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !e.isComposing) {
				e.preventDefault();
				submit();
			}
		});
		desc.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				submit();
			}
		});
		window.setTimeout(() => {
			name.focus();
			name.select();
		}, 30);
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.done) this.resolve(null);
	}
}

/** Name + description dialog for creating or editing a section. Resolves null when cancelled. */
export function promptSection(app: App, title: string, initial: PromptOptions = {}): Promise<SectionInput | null> {
	const opts = { withDescription: initial.withDescription ?? true, placeholder: initial.placeholder ?? t("section.name"), color: initial.color };
	return new Promise((resolve) =>
		new SectionDialog(app, title, { name: initial.name ?? "", description: initial.description ?? "" }, resolve, opts).open(),
	);
}
