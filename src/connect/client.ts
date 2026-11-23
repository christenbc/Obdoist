/** The paid server. The plugin does not ask for an address. */
export const CONNECT_ORIGIN = "https://connect.obdoist.com";

/**
 * Account page in the language Obsidian is using. The slug is that language code.
 * The vault name makes the sign-in link end in this vault, so a second open vault does not take the token.
 */
export function connectAccountUrl(lang: string, vaultName?: string): string {
	return `${CONNECT_ORIGIN}/${lang}/account${vaultName ? `?vault=${encodeURIComponent(vaultName)}` : ""}`;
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

declare const require: ((id: string) => { shell: { openExternal: (url: string) => void } }) | undefined;
