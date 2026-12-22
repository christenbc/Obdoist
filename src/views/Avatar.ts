import { normalizePath, TFile, type App, type Component } from "obsidian";
import { initials, memberColor, parseAvatar, type Member } from "../members";
import type ObdoistPlugin from "../main";

const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

export interface AvatarEnv {
	plugin: ObdoistPlugin;
	owner: Component;
	app: App;
}

/**
 * Round avatar: the member's image when `avatar` points at one, otherwise
 * their initials and colour. A name that matches no member note is an
 * outlined, dashed circle.
 */
export function renderAvatar(parent: HTMLElement, env: AvatarEnv, name: string, opts: { small?: boolean } = {}): HTMLElement {
	const el = avatarCircle(parent, env.plugin, name, opts);
	const member = env.plugin.index.memberByName(name);
	// clicking opens the member's note
	env.owner.registerDomEvent(el, "click", (e) => {
		e.stopPropagation();
		void env.app.workspace.openLinkText(member?.path ?? name, "", e.ctrlKey || e.metaKey);
	});
	return el;
}

/** The avatar circle alone (no click handler), e.g. for menu entries. */
export function avatarCircle(parent: HTMLElement | DocumentFragment, plugin: ObdoistPlugin, name: string, opts: { small?: boolean } = {}): HTMLElement {
	const member = plugin.index.memberByName(name);
	if (member) return memberAvatar(parent, plugin.app, member, opts);
	return parent.createSpan({
		cls: `tdt-avatar is-unknown${opts.small ? " is-sm" : ""}`,
		text: initials(name),
		attr: { "aria-label": name, title: name },
	});
}

/** The avatar circle of a given member, which may be a draft that is not saved yet (the member dialog's preview). */
export function memberAvatar(parent: HTMLElement | DocumentFragment, app: App, member: Member, opts: { small?: boolean; src?: string } = {}): HTMLElement {
	const label = member.name;
	const src = opts.src ?? resolveMemberAvatar(app, member);
	const el = parent.createSpan({
		cls: `tdt-avatar${opts.small ? " is-sm" : ""}${src ? " has-image" : ""}`,
		text: src ? "" : initials(label),
		attr: { "aria-label": label, title: label },
	});
	el.style.setProperty("--tdt-avatar", memberColor(member));
	if (src) {
		const img = el.createEl("img", { attr: { src, alt: "", draggable: "false" } });
		// a missing file or a blocked URL falls back to the initials
		img.addEventListener("error", () => {
			img.remove();
			el.removeClass("has-image");
			el.setText(initials(label));
		});
	}
	return el;
}

/** https URL as-is, or a vault image (wikilink, path next to the note, or vault path). */
function resolveMemberAvatar(app: App, member: Member): string | undefined {
	const ref = parseAvatar(member.avatar);
	if (!ref) return undefined;
	if (ref.kind === "url") return ref.href;
	const file = findAvatarFile(app, member, ref.link);
	return file ? app.vault.getResourcePath(file) : undefined;
}

function findAvatarFile(app: App, member: Member, link: string): TFile | undefined {
	const linked = app.metadataCache.getFirstLinkpathDest(link, member.path);
	if (linked && IMAGE.test(linked.path)) return linked;
	const folder = member.path.slice(0, member.path.lastIndexOf("/") + 1);
	for (const candidate of [link, folder + link]) {
		const file = app.vault.getAbstractFileByPath(normalizePath(candidate));
		if (file instanceof TFile && IMAGE.test(file.path)) return file;
	}
	return undefined;
}
