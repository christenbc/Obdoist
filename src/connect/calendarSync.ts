import type { LinePatch } from "../codec";
import { t } from "../i18n";
import type { Task } from "../model";
import {
	buildItems,
	calendarRef,
	coveredIdentities,
	incomingPatch,
	needsId,
	selectForCalendar,
	seriesRef,
	skipKey,
	type CalendarChange,
	type CalendarOptions,
	type CalendarProviderId,
} from "./calendarPlan";
import { errorCode, errorOf, UploadGate, type Outcome } from "./uploadPolicy";

const PULL_EVERY_MS = 60_000;
const REPUSH_MS = 10 * 60_000;
const LINKS_EVERY_MS = 5 * 60_000;
const LINKS_MIN_MS = 30_000;

/** A connection as the server reports it. Never a token. */
export interface CalendarLink {
	provider: CalendarProviderId;
	status: "ok" | "reauth";
	calendarName: string;
	email: string;
	lastSyncAt: string | null;
}

/** What the sync keeps in the plugin's settings. */
export interface CalendarState {
	calendarSync: boolean;
	calendarFilter: string;
	calendarTitle: "task" | "generic";
	calendarDuration: number;
	calendarReminders: "both" | "calendar" | "obdoist";
	calendarLinks: CalendarLink[];
	calendarOffered: CalendarProviderId[];
	/** The server may hold events from this vault. Turning the sync off sends an empty list once to remove them. */
	calendarUploaded: boolean;
	/** Events deleted on a calendar, so they are not put back. See `Skipped` in calendarPlan. */
	calendarSkipped: Record<string, string>;
	calendarLastOk: string;
	calendarLastError: string;
}

export interface HttpResult {
	status: number;
	json: unknown;
	/** Seconds from the `Retry-After` header, when the server sent one. */
	retryAfter?: number;
}

export interface CalendarEdit {
	task: Task;
	patch: LinePatch;
	done?: boolean;
}

/** Everything the sync needs from the plugin. Tests supply a fake. */
export interface CalendarHost {
	state: CalendarState;
	accountToken(): string;
	vaultKey(): string;
	refSalt(): string;
	genericTitle(): string;
	timezone(): string;
	todayS(): string;
	now(): number;
	/** The index is built and its tasks can be trusted. */
	ready(): boolean;
	tasks(): Task[];
	/** The saved filter chosen in the settings, as a test. `() => true` for "every task". */
	matcher(): (task: Task) => boolean;
	/** Write a `🆔` on each task. Not an undoable action: nobody asked for it. */
	assignIds(tasks: Task[]): Promise<void>;
	/** Apply every edit as one undo step; `done` finishes or reopens the task as a click would. Throws when a task has changed under us. */
	applyPatches(list: CalendarEdit[]): Promise<void>;
	/** Read these notes again, so the next step sees what was just written. */
	reindex(paths: string[]): Promise<void>;
	http(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<HttpResult>;
	save(): Promise<void>;
	notify(message: string): void;
}

const sameLinks = (a: CalendarLink[], b: CalendarLink[]): boolean => JSON.stringify(a.map((l) => [l.provider, l.status])) === JSON.stringify(b.map((l) => [l.provider, l.status]));

function parseLinks(value: unknown): CalendarLink[] | null {
	if (!Array.isArray(value)) return null;
	const out: CalendarLink[] = [];
	for (const raw of value) {
		const l = raw as Partial<CalendarLink> | null;
		if (!l || (l.provider !== "google" && l.provider !== "microsoft") || (l.status !== "ok" && l.status !== "reauth")) continue;
		out.push({ provider: l.provider, status: l.status, calendarName: String(l.calendarName ?? ""), email: String(l.email ?? ""), lastSyncAt: typeof l.lastSyncAt === "string" ? l.lastSyncAt : null });
	}
	return out;
}

function parseChanges(value: unknown): CalendarChange[] {
	if (!Array.isArray(value)) return [];
	const out: CalendarChange[] = [];
	for (const raw of value) {
		const c = raw as Partial<CalendarChange> | null;
		if (!c || typeof c.id !== "string" || typeof c.ref !== "string" || typeof c.baseHash !== "string") continue;
		if (c.provider !== "google" && c.provider !== "microsoft") continue;
		if (c.kind !== "move" && c.kind !== "delete") continue;
		out.push({
			id: c.id,
			ref: c.ref,
			provider: c.provider,
			kind: c.kind,
			start: typeof c.start === "string" ? c.start : null,
			durationMin: typeof c.durationMin === "number" ? c.durationMin : null,
			reminders: Array.isArray(c.reminders) ? c.reminders.filter((m): m is number => typeof m === "number") : null,
			allDay: typeof c.allDay === "boolean" ? c.allDay : null,
			title: typeof c.title === "string" ? c.title : null,
			done: typeof c.done === "boolean" ? c.done : null,
			baseHash: c.baseHash,
		});
	}
	return out;
}

/**
 * One loop for both directions. The calendar's changes come in first, so a move made there is a task edit
 * before the upload reads the tasks. Then the full list of tasks that belong on the calendar goes up; the server
 * compares it with what it holds and writes only the difference.
 */
export class CalendarSync {
	private busy = false;
	private again = false;
	private lastJson = "";
	private lastPush = 0;
	private lastPull = 0;
	private lastLinks = 0;
	private lastLinkSig: CalendarLink[] = [];
	private readonly gate: UploadGate;

	constructor(private host: CalendarHost) {
		this.gate = new UploadGate(() => host.now());
	}

	private get s(): CalendarState {
		return this.host.state;
	}

	private options(): CalendarOptions {
		return { titleMode: this.s.calendarTitle, genericTitle: this.host.genericTitle(), defaultDuration: this.s.calendarDuration, reminderMode: this.s.calendarReminders };
	}

	/** The token the server called a guest: invited to someone's vault, with no subscription and so no calendars. */
	private guestToken = "";

	get guest(): boolean {
		return !!this.guestToken && this.guestToken === this.host.accountToken();
	}

	/**
	 * Was this refusal for a guest? The calendar state is in `data.json`, which a shared vault syncs, so a guest's device
	 * must leave it as the owner's device wrote it.
	 */
	private async refusedAsGuest(res: HttpResult): Promise<boolean> {
		if (res.status !== 402) return false;
		const account = await this.host.http("GET", "/v1/account");
		if (account.status !== 200 || (account.json as { guest?: unknown } | null)?.guest !== true) return false;
		this.guestToken = this.host.accountToken();
		return true;
	}

	/** Is this calendar sync live, with at least one working connection? */
	get active(): boolean {
		return this.s.calendarSync && !!this.host.accountToken() && !this.guest && this.s.calendarLinks.some((l) => l.status === "ok");
	}

	/**
	 * Identities of tasks whose reminders the calendar carries and Obdoist should leave alone.
	 * Empty unless the reminders are set to "calendar only" and the sync is working.
	 */
	covered(): Set<string> {
		if (!this.active || this.s.calendarReminders !== "calendar" || !this.host.ready()) return new Set();
		const salt = this.host.refSalt();
		return coveredIdentities(this.host.tasks(), this.host.todayS(), this.host.matcher(), (task) => this.s.calendarSkipped[calendarRef(salt, task)] === skipKey(task, false));
	}

	/** A pass now, or right after the one running. */
	async run(force = false): Promise<void> {
		if (this.busy) {
			this.again = true;
			return;
		}
		this.busy = true;
		try {
			do {
				this.again = false;
				await this.once(force);
				force = false;
			} while (this.again);
		} catch (error) {
			console.error("[obdoist] calendar", error);
			this.s.calendarLastError = "error";
			await this.host.save();
		} finally {
			this.busy = false;
		}
	}

	private async once(force: boolean): Promise<void> {
		const host = this.host;
		if (!host.accountToken() || !host.ready()) return;
		// after a refusal the server's wait comes first; "Sync now" and a new sign-in lift a block
		if (!this.gate.allowed(host.accountToken(), force)) return;
		// "Sync now" asks again: a guest may have subscribed
		if (this.guest && !force) return;
		if (!this.s.calendarSync) {
			if (this.s.calendarUploaded) await this.clear();
			return;
		}
		if (!this.s.calendarLinks.length && host.now() - this.lastLinks >= LINKS_EVERY_MS) await this.loadLinks();
		if (!this.s.calendarLinks.length) return;
		let applied = 0;
		if (force || host.now() - this.lastPull >= PULL_EVERY_MS) {
			const pulled = await this.pull();
			// what the calendars changed could not be read or written: sending the old tasks now would undo it
			if (pulled === null) return;
			applied = pulled;
		}
		await this.push(force || applied > 0);
	}

	/** Ask the server which calendars are connected and offered. */
	async loadLinks(): Promise<void> {
		// opening the settings tab asks too: not more than once in half a minute
		if (this.host.now() - this.lastLinks < LINKS_MIN_MS) return;
		this.lastLinks = this.host.now();
		const res = await this.host.http("GET", "/v1/account");
		if (res.status !== 200 || !res.json || typeof res.json !== "object") return;
		const body = res.json as { calendars?: unknown; offered?: unknown; guest?: unknown };
		this.guestToken = body.guest === true ? this.host.accountToken() : "";
		if (this.guestToken) return;
		const links = parseLinks(body.calendars);
		if (links) this.setLinks(links);
		if (Array.isArray(body.offered)) this.s.calendarOffered = body.offered.filter((p): p is CalendarProviderId => p === "google" || p === "microsoft");
		await this.host.save();
	}

	private setLinks(links: CalendarLink[]): void {
		if (!sameLinks(this.s.calendarLinks, links)) this.lastJson = "";
		this.s.calendarLinks = links;
	}

	/** Take what changed on the calendars. Returns how many tasks were edited, or null when that could not be done. */
	private async pull(): Promise<number | null> {
		const host = this.host;
		this.lastPull = host.now();
		const res = await host.http("GET", `/v1/calendar/changes?v=2&vaultKey=${encodeURIComponent(host.vaultKey())}`);
		this.note(res);
		if (res.status !== 200 || !res.json || typeof res.json !== "object") {
			if (!(await this.refusedAsGuest(res))) this.fail(res);
			return null;
		}
		const body = res.json as { changes?: unknown; links?: unknown };
		const links = parseLinks(body.links);
		if (links) this.setLinks(links);
		const changes = parseChanges(body.changes);
		if (!changes.length) return 0;

		const opts = this.options();
		const salt = host.refSalt();
		const byRef = new Map<string, { task: Task; series: boolean }>();
		for (const task of host.tasks()) {
			if (task.cancelled) continue;
			byRef.set(calendarRef(salt, task), { task, series: false });
			if (task.recurrence && !task.done) byRef.set(seriesRef(salt, task), { task, series: true });
		}
		const edits: CalendarEdit[] = [];
		const skipped: Record<string, string> = {};
		const touched = new Set<Task>();
		for (const change of changes) {
			const hit = byRef.get(change.ref);
			const task = hit?.task;
			// a task that is gone or already edited by an earlier change: the next upload settles it
			if (!task || touched.has(task)) continue;
			const result = incomingPatch(task, change, opts, hit.series);
			if ("patch" in result) {
				touched.add(task);
				edits.push({ task, patch: result.patch, ...(result.done === undefined ? {} : { done: result.done }) });
			} else if (result.skip === "unlink") skipped[change.ref] = skipKey(task, hit.series);
		}
		if (edits.length) {
			try {
				await host.applyPatches(edits);
			} catch (error) {
				// nothing is confirmed: the same changes come again, and by then the task is judged again
				console.error("[obdoist] calendar apply", error);
				this.s.calendarLastError = "apply";
				await host.save();
				return null;
			}
			await host.reindex([...new Set(edits.map((e) => e.task.path))]);
			host.notify(t("cal.sync.applied", edits.length));
		}
		if (Object.keys(skipped).length) {
			// saved before the server hears of it: an event the user deleted must not come back
			this.s.calendarSkipped = { ...this.s.calendarSkipped, ...skipped };
			await host.save();
		}
		const ids = changes.map((c) => c.id);
		for (let i = 0; i < ids.length; i += 100) {
			await host.http("POST", "/v1/calendar/ack", { vaultKey: host.vaultKey(), ids: ids.slice(i, i + 100) });
		}
		return edits.length;
	}

	/** Tell the gate what the server answered. */
	private note(res: HttpResult): ReturnType<UploadGate["record"]> {
		return this.gate.record(this.outcome(res));
	}

	private outcome(res: HttpResult): Outcome {
		return { status: res.status, error: res.status === 422 ? errorOf(res.json) : undefined, retryAfterSec: res.retryAfter };
	}

	private fail(res: HttpResult): void {
		this.s.calendarLastError = errorCode(this.outcome(res));
		void this.host.save();
	}

	/** Send the tasks that belong on the calendar, when something changed or it has been a while. */
	private async push(force: boolean): Promise<void> {
		const host = this.host;
		const todayS = host.todayS();
		const match = host.matcher();
		let chosen = selectForCalendar(host.tasks(), todayS, match);
		const unnamed = chosen.filter(needsId);
		if (unnamed.length) {
			// a stable id lets the event follow the task through a rename or a move to another note
			await host.assignIds(unnamed);
			await host.reindex([...new Set(unnamed.map((x) => x.path))]);
			chosen = selectForCalendar(host.tasks(), todayS, match);
		}
		this.forgetSkipped(chosen);
		const payload = { v: 2, vaultKey: host.vaultKey(), timezone: host.timezone(), items: buildItems(chosen, host.refSalt(), this.options(), todayS, this.s.calendarSkipped) };
		const json = JSON.stringify(payload);
		if (!force && json === this.lastJson && host.now() - this.lastPush < REPUSH_MS) return;
		const res = await host.http("PUT", "/v1/calendar/tasks", payload);
		const verdict = this.note(res);
		if (verdict !== "ok") {
			if (!(await this.refusedAsGuest(res))) this.fail(res);
			return;
		}
		this.lastJson = json;
		this.lastPush = host.now();
		const links = parseLinks((res.json as { links?: unknown } | null)?.links);
		if (links) this.setLinks(links);
		this.s.calendarUploaded = true;
		this.s.calendarLastError = "";
		this.s.calendarLastOk = new Date(host.now()).toISOString();
		await host.save();
	}

	/** A deleted event is remembered only while its task says what it said then. */
	private forgetSkipped(chosen: Task[]): void {
		if (!Object.keys(this.s.calendarSkipped).length) return;
		const salt = this.host.refSalt();
		const kept: Record<string, string> = {};
		for (const task of chosen) {
			for (const series of [false, true]) {
				const ref = series ? seriesRef(salt, task) : calendarRef(salt, task);
				if (this.s.calendarSkipped[ref] === skipKey(task, series)) kept[ref] = this.s.calendarSkipped[ref];
			}
		}
		this.s.calendarSkipped = kept;
	}

	/** The sync was turned off: send an empty list once so the server removes the events. */
	private async clear(): Promise<void> {
		const host = this.host;
		const res = await host.http("PUT", "/v1/calendar/tasks", { v: 2, vaultKey: host.vaultKey(), timezone: host.timezone(), items: [] });
		this.note(res);
		if (res.status >= 200 && res.status < 300) {
			this.s.calendarUploaded = false;
			this.s.calendarSkipped = {};
			this.lastJson = "";
			this.s.calendarLastError = "";
			await host.save();
		} else if ((res.status === 402 && !(await this.refusedAsGuest(res))) || res.status === 401) {
			// no account that could hold events
			this.s.calendarUploaded = false;
			await host.save();
		}
	}
}
