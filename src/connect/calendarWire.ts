import { Notice, requestUrl } from "obsidian";
import { today } from "../dates";
import { compileFilter } from "../query";
import { t } from "../i18n";
import type ObdoistPlugin from "../main";
import type { Task } from "../model";
import { taskReminderIdentity } from "../reminders";
import { CONNECT_ORIGIN } from "./client";
import { CalendarSync, type CalendarHost } from "./calendarSync";
import { headerOf, parseRetryAfter } from "./uploadPolicy";

const QUIET_MS = 30_000;
const POLL_MS = 120_000;
/** While the notes may be old (see `Freshness`), look again this often. */
const WAIT_MS = 10_000;

/** The covered set is read by the reminder watch and the upload of bells. */
export function calendarCovers(plugin: ObdoistPlugin): ReadonlySet<string> {
	return plugin.calendarSync?.covered() ?? new Set();
}

export function isCovered(covered: ReadonlySet<string>, task: Parameters<typeof taskReminderIdentity>[0]): boolean {
	return covered.size > 0 && covered.has(taskReminderIdentity(task));
}

function hostFor(plugin: ObdoistPlugin): CalendarHost {
	const settings = plugin.settings;
	return {
		state: settings,
		accountToken: () => settings.accountToken,
		vaultKey: () => settings.vaultKey,
		refSalt: () => settings.refSalt,
		genericTitle: () => t("cal.sync.genericTitle"),
		timezone: () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
		todayS: () => today(),
		now: () => Date.now(),
		ready: () => plugin.index.built,
		tasks: () => plugin.index.activeTasks,
		matcher: () => {
			if (!settings.calendarFilter) return () => true;
			// a filter that was deleted syncs nothing, rather than everything
			const filter = plugin.index.filters.find((f) => f.id === settings.calendarFilter);
			if (!filter) return () => false;
			const compiled = compileFilter(filter.query, today(), { me: settings.me });
			if (!compiled.ok) return () => false;
			return (task: Task) => compiled.test(task);
		},
		assignIds: (tasks) => plugin.editor.assignIds(tasks),
		applyPatches: (list) => plugin.editor.applyCalendarChanges(list),
		reindex: async (paths) => {
			for (const path of paths) await plugin.index.reindexPath(path);
		},
		http: async (method, path, body) => {
			try {
				const res = await requestUrl({
					url: `${CONNECT_ORIGIN}${path}`,
					method,
					headers: { authorization: `Bearer ${settings.accountToken}`, "x-obdoist-device": plugin.deviceId(), ...(body ? { "content-type": "application/json" } : {}) },
					...(body ? { body: JSON.stringify(body) } : {}),
					throw: false,
				});
				let json: unknown = null;
				try {
					json = res.json;
				} catch {
					/* no JSON body */
				}
				return { status: res.status, json, retryAfter: parseRetryAfter(headerOf(res.headers, "retry-after")) };
			} catch (error) {
				console.error("[obdoist] calendar", error);
				return { status: 0, json: null };
			}
		},
		save: () => plugin.saveSettings(),
		notify: (message) => void new Notice(message),
	};
}

/**
 * Starts the calendar sync. It follows the same quiet period as the schedule upload and also looks at the
 * calendars every two minutes while Obsidian is open. Without an account, a connection or the switch, it asks for nothing.
 */
export function startCalendarSync(plugin: ObdoistPlugin): CalendarSync {
	const sync = new CalendarSync(hostFor(plugin));
	let timer: number | undefined;
	const go = () => {
		if (plugin.freshness.fresh()) return void sync.run();
		if (timer) window.clearTimeout(timer);
		timer = window.setTimeout(go, WAIT_MS);
	};
	const kick = () => {
		if (!plugin.settings.accountToken || (!plugin.settings.calendarSync && !plugin.settings.calendarUploaded)) return;
		if (timer) window.clearTimeout(timer);
		timer = window.setTimeout(go, QUIET_MS);
	};
	plugin.register(() => {
		if (timer) window.clearTimeout(timer);
	});
	plugin.registerEvent(plugin.index.on("changed", kick));
	plugin.registerInterval(window.setInterval(go, POLL_MS));
	void plugin.index.ensureBuilt().then(go);
	return sync;
}
