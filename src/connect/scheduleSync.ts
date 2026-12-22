import { requestUrl } from "obsidian";
import { today } from "../dates";
import type ObdoistPlugin from "../main";
import { CONNECT_ORIGIN } from "./client";
import { buildSchedule } from "./schedule";
import { errorCode, errorOf, headerOf, parseRetryAfter, UploadGate } from "./uploadPolicy";

const QUIET_MS = 30_000;
/** While the notes may be old (see `Freshness`), look again this often. */
const WAIT_MS = 10_000;
/** An upload that is the same as the last good one waits this long before it is sent again. The server drops what it was never refreshed on after a week. */
export const REPUSH_MS = 6 * 60 * 60_000;

/**
 * After the index has been quiet for 30 seconds, replace the server's schedule.
 * Editing a task does not wait on this. No token, no request. An upload identical to the last good one is not sent,
 * and a refusal slows or stops the next attempts (see `UploadGate`).
 */
export function startScheduleSync(plugin: ObdoistPlugin): () => void {
	const gate = new UploadGate();
	let timer: number | undefined;
	let lastJson = "";
	let lastOk = 0;

	const schedule = (delay: number) => {
		if (timer) window.clearTimeout(timer);
		timer = window.setTimeout(() => void upload(false), delay);
	};
	const kick = () => {
		const token = plugin.settings.accountToken;
		if (!token || gate.isBlocked(token)) return;
		schedule(Math.max(QUIET_MS, gate.waitMs()));
	};

	async function upload(force: boolean): Promise<void> {
		const token = plugin.settings.accountToken;
		if (!token || !plugin.index.built) return;
		if (!gate.allowed(token, force)) return;
		// an old list would bring back reminders of what is already done
		if (!force && !plugin.freshness.fresh()) return schedule(WAIT_MS);
		const built = buildSchedule({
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
		const json = JSON.stringify(built);
		if (!force && json === lastJson && Date.now() - lastOk < REPUSH_MS) return;
		try {
			const res = await requestUrl({
				url: `${CONNECT_ORIGIN}/v1/schedule`,
				method: "PUT",
				headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
				body: json,
				throw: false,
			});
			let answer: unknown;
			if (res.status === 422) {
				try {
					answer = res.json;
				} catch {
					/* no JSON body */
				}
			}
			const outcome = { status: res.status, error: errorOf(answer), retryAfterSec: parseRetryAfter(headerOf(res.headers, "retry-after")) };
			const verdict = gate.record(outcome);
			if (verdict === "ok") {
				lastJson = json;
				lastOk = Date.now();
				plugin.settings.connectLastError = "";
				plugin.settings.connectLastOk = new Date().toISOString();
			} else {
				plugin.settings.connectLastError = errorCode(outcome);
				// one retry by itself, later; the next edit moves it no earlier than the wait
				if (verdict === "retry") schedule(gate.waitMs());
			}
		} catch (error) {
			console.error("[obdoist] connect", error);
			gate.record({ status: 0 });
			plugin.settings.connectLastError = "network";
			schedule(gate.waitMs());
		}
		await plugin.saveSettings();
	}

	plugin.register(() => {
		if (timer) window.clearTimeout(timer);
	});
	plugin.registerEvent(plugin.index.on("changed", kick));
	// Right after sign-in the server has not seen this vault yet, and waiting for an edit would leave its page empty.
	// It is forced: a new sign-in is the way out of a block.
	return () => void upload(true);
}
