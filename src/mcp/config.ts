/** Port choice and the block the user pastes into an AI client. No I/O. */

export const PORT_BASE = 38100;
export const PORT_SPAN = 2000;
export const PORT_TRIES = 20;

/** A saved port wins. Otherwise the vault path picks a stable port in the range. */
export function preferredPort(saved: number, vaultKey: string): number {
	if (Number.isInteger(saved) && saved >= 1024 && saved <= 65535) return saved;
	let h = 2166136261;
	for (let i = 0; i < vaultKey.length; i++) {
		h ^= vaultKey.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return PORT_BASE + (h >>> 0) % PORT_SPAN;
}

export function serverName(vault: string): string {
	return `Obdoist — ${vault}`;
}

/** JSON the user pastes once into Cursor or Claude. One entry per vault. */
export function clientConfig(vault: string, port: number, token: string): string {
	const slug = vault.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/gu, "") || "vault";
	return JSON.stringify(
		{
			mcpServers: {
				[`obdoist-${slug}`]: {
					url: `http://127.0.0.1:${port}/mcp`,
					headers: { Authorization: `Bearer ${token}` },
				},
			},
		},
		null,
		2,
	);
}
