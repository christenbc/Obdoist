import { App, Modal } from "obsidian";
import { t } from "../i18n";
import { attachLinkSuggest } from "./LinkSuggest";
import { keyboardAware } from "./keyboard";

export interface SectionInput {
	name: string;
	description: string;
}

export interface PromptOptions extends Partial<SectionInput> {
	/** show the description box (default true) */
	withDescription?: boolean;
	placeholder?: string;
}

class SectionDialog extends Modal {
	private done = false;

	constructor(
		app: App,
		private title: string,
		private initial: SectionInput,
		private resolve: (v: SectionInput | null) => void,
		private opts: { withDescription: boolean; placeholder: string },
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("tdt-modal", "tdt-prompt");
		keyboardAware(this.modalEl);
		this.contentEl.createEl("h3", { text: this.title });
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

		const footer = this.contentEl.createDiv({ cls: "tdt-modal-footer" });
		const cancel = footer.createEl("button", { text: t("task.cancel"), type: "button" });
		const ok = footer.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" });
		const submit = () => {
			const n = name.value.replace(/\s+/g, " ").trim();
			if (!n) return name.focus();
			this.done = true;
			this.resolve({ name: n, description: desc.value.trim() });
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
		setTimeout(() => {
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
	const opts = { withDescription: initial.withDescription ?? true, placeholder: initial.placeholder ?? t("section.name") };
	return new Promise((resolve) =>
		new SectionDialog(app, title, { name: initial.name ?? "", description: initial.description ?? "" }, resolve, opts).open(),
	);
}
