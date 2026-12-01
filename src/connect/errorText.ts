import { t } from "../i18n";

/** The line the settings show for the last error code stored by the schedule upload or the calendar sync. */
export function uploadErrorText(code: string, failedKey: "connect.failed" | "cal.sync.failed"): string {
	if (code === "vaultLimit") return t("connect.vaultLimit");
	if (code === "401" || code === "402") return t("connect.blocked", code);
	if (code === "429") return t("connect.rateLimited", code);
	return t(failedKey, code);
}
