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

/** What `data.json` holds: everything but the token. */
export function withoutToken<T extends { accountToken: string }>(settings: T): Omit<T, "accountToken"> {
	const { accountToken: _kept, ...rest } = settings;
	return rest;
}
