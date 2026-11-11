import type { App, Component } from "obsidian";
import { initials, memberColor } from "../members";
import type ObdoistPlugin from "../main";

export interface AvatarEnv {
	plugin: ObdoistPlugin;
	owner: Component;
	app: App;
}

/**
 * Round avatar with the member's initials and colour. A name that matches no
 * member note is shown as an outlined, dashed circle.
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
	const label = member?.name ?? name;
	const el = parent.createSpan({
		cls: `tdt-avatar${member ? "" : " is-unknown"}${opts.small ? " is-sm" : ""}`,
		text: initials(label),
		attr: { "aria-label": label, title: label },
	});
	if (member) el.style.setProperty("--tdt-avatar", memberColor(member));
	return el;
}
