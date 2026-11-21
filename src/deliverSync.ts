import { requestUrl } from "obsidian";
import { today } from "./dates";
import { buildSchedule } from "./deliver";
import type ObdoistPlugin from "./main";

const QUIET_MS = 30_000;

/** The paid server. The plugin does not ask for an address. */
export const DELIVER_ORIGIN = "https://deliver.obdoist.com";

/**
 * Account page in the language Obsidian is using. The slug is that language code.
 * The vault name makes the sign-in link end in this vault, so a second open vault does not take the token.
 */
export function deliverAccountUrl(lang: string, vaultName?: string): string {
	return `${DELIVER_ORIGIN}/${lang}/account${vaultName ? `?vault=${encodeURIComponent(vaultName)}` : ""}`;
}

export function openExternal(url: string): void {
	try {
		if (typeof require === "function") {
			require("electron").shell.openExternal(url);
			return;
		}
	} catch {
		/* mobile has no electron */
	}
	window.open(url);
}

/**
 * After the index has been quiet for 30 seconds, replace the server's schedule.
 * Editing a task does not wait on this. No token, no request.
 */
export function startDeliverSync(plugin: ObdoistPlugin): void {
	let timer: number | undefined;
	const kick = () => {
		if (!plugin.settings.deliverToken) return;
		if (timer) window.clearTimeout(timer);
		timer = window.setTimeout(() => void upload(plugin), QUIET_MS);
	};
	plugin.register(() => {
		if (timer) window.clearTimeout(timer);
	});
	plugin.registerEvent(plugin.index.on("changed", kick));
}

async function upload(plugin: ObdoistPlugin): Promise<void> {
	if (!plugin.settings.deliverToken || !plugin.index.built) return;
	const schedule = buildSchedule({
		tasks: plugin.index.activeTasks,
		habits: plugin.index.habits.values(),
		todayS: today(),
		now: new Date(),
		reminderTime: plugin.settings.reminderTime,
		digestHour: plugin.settings.deliverHour,
		weekStart: plugin.settings.weekStart,
		me: plugin.settings.me,
		seen: plugin.settings.reminded,
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
		vaultKey: plugin.settings.deliverVaultKey,
		vaultName: plugin.app.vault.getName(),
		refSalt: plugin.settings.deliverRefSalt,
	});
	try {
		const res = await requestUrl({
			url: `${DELIVER_ORIGIN}/v1/schedule`,
			method: "PUT",
			headers: { authorization: `Bearer ${plugin.settings.deliverToken}`, "content-type": "application/json" },
			body: JSON.stringify(schedule),
			throw: false,
		});
		if (res.status >= 200 && res.status < 300) {
			plugin.settings.deliverLastError = "";
			plugin.settings.deliverLastOk = new Date().toISOString();
		} else {
			plugin.settings.deliverLastError = String(res.status);
		}
	} catch (error) {
		console.error("[obdoist] deliver", error);
		plugin.settings.deliverLastError = "network";
	}
	await plugin.saveSettings();
}

declare const require: ((id: string) => { shell: { openExternal: (url: string) => void } }) | undefined;
