import { requestUrl } from "obsidian";
import { today } from "../dates";
import type ObdoistPlugin from "../main";
import { CONNECT_ORIGIN } from "./client";
import { buildSchedule } from "./schedule";

const QUIET_MS = 30_000;

/**
 * After the index has been quiet for 30 seconds, replace the server's schedule.
 * Editing a task does not wait on this. No token, no request.
 */
export function startScheduleSync(plugin: ObdoistPlugin): () => void {
	let timer: number | undefined;
	const kick = () => {
		if (!plugin.settings.accountToken) return;
		if (timer) window.clearTimeout(timer);
		timer = window.setTimeout(() => void upload(plugin), QUIET_MS);
	};
	plugin.register(() => {
		if (timer) window.clearTimeout(timer);
	});
	plugin.registerEvent(plugin.index.on("changed", kick));
	// Right after sign-in the server has not seen this vault yet, and waiting for an edit would leave its page empty.
	return () => void upload(plugin);
}

async function upload(plugin: ObdoistPlugin): Promise<void> {
	if (!plugin.settings.accountToken || !plugin.index.built) return;
	const schedule = buildSchedule({
		tasks: plugin.index.activeTasks,
		habits: plugin.index.habits.values(),
		todayS: today(),
		now: new Date(),
		reminderTime: plugin.settings.reminderTime,
		digestHour: plugin.settings.digestHour,
		weekStart: plugin.settings.weekStart,
		me: plugin.settings.me,
		seen: plugin.settings.reminded,
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
		members: plugin.index.members,
		vaultKey: plugin.settings.vaultKey,
		vaultName: plugin.app.vault.getName(),
		refSalt: plugin.settings.refSalt,
		skipBells: plugin.calendarSync?.covered(),
	});
	try {
		const res = await requestUrl({
			url: `${CONNECT_ORIGIN}/v1/schedule`,
			method: "PUT",
			headers: { authorization: `Bearer ${plugin.settings.accountToken}`, "content-type": "application/json" },
			body: JSON.stringify(schedule),
			throw: false,
		});
		if (res.status >= 200 && res.status < 300) {
			plugin.settings.connectLastError = "";
			plugin.settings.connectLastOk = new Date().toISOString();
		} else {
			plugin.settings.connectLastError = String(res.status);
		}
	} catch (error) {
		console.error("[obdoist] connect", error);
		plugin.settings.connectLastError = "network";
	}
	await plugin.saveSettings();
}
