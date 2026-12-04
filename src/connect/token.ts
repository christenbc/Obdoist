/**
 * The Connect device token belongs to one person on one device, so it lives in Obsidian's secret storage and never in
 * `data.json`: a shared vault syncs that file, and the other person would act as this account.
 */
export interface SecretStore {
	getSecret(id: string): string | null;
	setSecret(id: string, secret: string): void;
}

const secretId = (vaultKey: string): string => `obdoist-connect-${vaultKey.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;

export function readConnectToken(store: SecretStore | undefined, vaultKey: string): string {
	return store?.getSecret(secretId(vaultKey)) ?? "";
}

/** Writes only a change, so saving settings does not touch the secret storage every time. */
export function storeConnectToken(store: SecretStore | undefined, vaultKey: string, token: string): void {
	if (store && readConnectToken(store, vaultKey) !== token) store.setSecret(secretId(vaultKey), token);
}

/** How long a click on Sign in may be answered by `obsidian://obdoist-connect`. */
export const CONNECT_ARM_MS = 20 * 60 * 1000;

/**
 * The device token from a connect link, or null when this vault did not just ask for one.
 * A link opened in a vault that did not start the sign-in does not replace the account stored here.
 */
export function connectHandoff(params: { token?: string; vault?: string }, armed: boolean, vaultName: string): string | null {
	if (!armed) return null;
	const token = params.token ?? "";
	if (token.length < 20) return null;
	if (params.vault && params.vault !== vaultName) return null;
	return token;
}

/** What `data.json` holds: everything but the token. */
export function withoutToken<T extends { accountToken: string }>(settings: T): Omit<T, "accountToken"> {
	const { accountToken: _kept, ...rest } = settings;
	return rest;
}
