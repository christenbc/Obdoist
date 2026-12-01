/**
 * When the plugin may talk to Obdoist Connect again after a refusal. Pure, so the schedule upload and the calendar sync
 * share it and a test can drive it with a clock.
 *
 * - 2xx: all is well, the count of failures starts over.
 * - 429, 5xx, 400, 413 and a dropped connection: wait and try again. The wait doubles from 30 seconds up to 15 minutes,
 *   and never less than the server's `Retry-After`.
 * - 401, 402 and a full vault limit (422 `vaultLimit`): asking again changes nothing until the person signs in again,
 *   fixes the subscription or removes a vault, so no request goes out until a sign-in or a forced run.
 */

export const BACKOFF_FIRST_MS = 30_000;
export const BACKOFF_MAX_MS = 15 * 60_000;
/** A `Retry-After` longer than this is cut: the plugin should look again within the hour. */
const RETRY_AFTER_MAX_MS = 60 * 60_000;

export type Verdict = "ok" | "retry" | "blocked";

export interface Outcome {
	/** 0 when no answer came. */
	status: number;
	/** The `error` of a JSON body, when the server sent one. */
	error?: string;
	/** Seconds from the `Retry-After` header. */
	retryAfterSec?: number;
}

export function verdictFor(outcome: Outcome): Verdict {
	const { status } = outcome;
	if (status >= 200 && status < 300) return "ok";
	if (status === 401 || status === 402) return "blocked";
	if (status === 422 && outcome.error === "vaultLimit") return "blocked";
	return "retry";
}

/** What the settings keep as the last error: the reason for a limit, otherwise the status. */
export function errorCode(outcome: Outcome): string {
	return outcome.status === 422 && outcome.error === "vaultLimit" ? "vaultLimit" : String(outcome.status);
}

/** Milliseconds to wait after the `failures`-th failure in a row (1 is the first). */
export function backoffMs(failures: number, retryAfterSec?: number): number {
	const doubled = Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** Math.max(0, failures - 1));
	const asked = retryAfterSec !== undefined && Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? Math.min(RETRY_AFTER_MAX_MS, retryAfterSec * 1000) : 0;
	return Math.max(doubled, asked);
}

/** Whole seconds only: that is all the server sends. */
export function parseRetryAfter(value: string | undefined): number | undefined {
	if (value === undefined || !/^\d{1,6}$/.test(value.trim())) return undefined;
	return Number(value.trim());
}

/** A header by name, whatever its case. */
export function headerOf(headers: Record<string, string> | undefined, name: string): string | undefined {
	if (!headers) return undefined;
	const want = name.toLowerCase();
	for (const key of Object.keys(headers)) if (key.toLowerCase() === want) return headers[key];
	return undefined;
}

/** The `error` field of a JSON answer, if it has one. */
export function errorOf(json: unknown): string | undefined {
	if (!json || typeof json !== "object") return undefined;
	const value = (json as { error?: unknown }).error;
	return typeof value === "string" ? value : undefined;
}

export class UploadGate {
	private failures = 0;
	private blocked = false;
	private notBefore = 0;
	private token = "";

	constructor(private readonly now: () => number = Date.now) {}

	/**
	 * May a request go out now? A forced call, or one under a different account token, clears the block and the wait first:
	 * signing in again is the way out of a block.
	 */
	allowed(token: string, force = false): boolean {
		if (force || token !== this.token) {
			this.token = token;
			this.failures = 0;
			this.blocked = false;
			this.notBefore = 0;
		}
		return !this.blocked && this.now() >= this.notBefore;
	}

	/** Blocked until the person acts: nothing should be scheduled. */
	isBlocked(token: string): boolean {
		return token === this.token && this.blocked;
	}

	/** Milliseconds until a request may go out. */
	waitMs(): number {
		return Math.max(0, this.notBefore - this.now());
	}

	/** Note what the server answered, and say what to do next. */
	record(outcome: Outcome): Verdict {
		const verdict = verdictFor(outcome);
		if (verdict === "ok") {
			this.failures = 0;
			this.blocked = false;
			this.notBefore = 0;
		} else if (verdict === "blocked") {
			this.blocked = true;
		} else {
			this.failures += 1;
			this.notBefore = this.now() + backoffMs(this.failures, outcome.retryAfterSec);
		}
		return verdict;
	}
}
