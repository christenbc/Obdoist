import { Notice } from "obsidian";
import { taskDate } from "./taskdates";
import type ObdoistPlugin from "./main";
import type { ReminderOffset, Task } from "./model";
import { dueReminders, pruneReminded, reminderLabel, taskReminderIdentity } from "./reminders";
import { TaskDetailModal } from "./views/TaskDetail";

const MINUTE = 60_000;

/**
 * While Obsidian is open, announce reminders that are due.
 * One Notice and, when the platform allows it, one system notification per occurrence.
 * This stays free and never calls the Connect server. A closed app is the paid path.
 */
export function startReminderWatch(plugin: ObdoistPlugin): void {
	let busy = false;
	let again = false;
	const run = () => {
		if (busy) {
			again = true;
			return;
		}
		busy = true;
		void (async () => {
			try {
				do {
					again = false;
					await pass(plugin);
				} while (again);
			} finally {
				busy = false;
				if (again) run();
			}
		})();
	};
	plugin.registerInterval(window.setInterval(run, MINUTE));
	plugin.registerEvent(plugin.index.on("changed", run));
	void plugin.index.ensureBuilt().then(run);
}

async function pass(plugin: ObdoistPlugin): Promise<void> {
	if (!plugin.settings.remindersOn || !plugin.index.built) return;
	const now = new Date();
	const kept = pruneReminded(plugin.settings.reminded, now);
	const ledger = new Set(kept);
	let changed = kept.length !== plugin.settings.reminded.length;
	// "calendar only": the calendar carries these reminders, so Obdoist stays quiet about them
	const covered = plugin.calendarSync?.covered() ?? new Set<string>();
	for (const task of plugin.index.activeTasks) {
		if (covered.size && covered.has(taskReminderIdentity(task))) continue;
		for (const hit of dueReminders(task, taskDate(task), now, plugin.settings.reminderTime, ledger)) {
			ledger.add(hit.key);
			changed = true;
			announce(plugin, task, hit.offset);
		}
	}
	if (!changed) return;
	plugin.settings.reminded = [...ledger];
	await plugin.saveSettings();
}

function announce(plugin: ObdoistPlugin, task: Task, offset: ReminderOffset): void {
	const when = reminderLabel(offset);
	const body = task.project ? `${when} · ${task.project}` : when;
	const frag = document.createDocumentFragment();
	const title = document.createElement("div");
	title.textContent = task.title || task.titleRaw || "—";
	const sub = document.createElement("div");
	sub.textContent = body;
	frag.append(title, sub);
	new Notice(frag, 12000);
	systemNotify(task.title || task.titleRaw || "—", body, () => openTask(plugin, task));
}

function openTask(plugin: ObdoistPlugin, task: Task): void {
	const identity = taskReminderIdentity(task);
	const live =
		plugin.index.all.find((t) => taskReminderIdentity(t) === identity && !t.done && !t.cancelled) ??
		plugin.index.all.find((t) => t.key === task.key) ??
		task;
	new TaskDetailModal(plugin.app, plugin, live).open();
}

function systemNotify(title: string, body: string, onClick: () => void): void {
	const Ctor = window.Notification;
	if (typeof Ctor !== "function") return;
	const show = () => {
		const n = new Ctor(title, { body });
		n.onclick = () => {
			window.focus();
			onClick();
			n.close();
		};
	};
	if (Ctor.permission === "granted") show();
	else if (Ctor.permission === "default") void Ctor.requestPermission().then((p) => { if (p === "granted") show(); });
}
