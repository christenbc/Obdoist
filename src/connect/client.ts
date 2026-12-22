/** Set when the checked-out branch is `staging`, or by `npm run build:staging`. Undefined on every other branch and in tests. */
declare const __CONNECT_ORIGIN__: string | undefined;

/** The paid server. The plugin does not ask for an address. */
export const CONNECT_ORIGIN = typeof __CONNECT_ORIGIN__ === "string" ? __CONNECT_ORIGIN__ : "https://connect.obdoist.com";

/**
 * Account page in the language Obsidian is using. The slug is that language code.
 * Pass the vault name only while this vault has no token. It rides the sign-in link
 * and the connect banner, so a second open vault does not take the token. A vault
 * that is already connected opens the page without it, so managing the account does not ask to connect again.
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
