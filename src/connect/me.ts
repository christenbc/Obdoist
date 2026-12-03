/**
 * With Obdoist Connect signed in on this device, "Me" is the member note that carries the account's email. The saved "Me"
 * is in `data.json`, which a shared vault syncs, so it can name the other person.
 */
export type MeSource =
	/** the saved choice, which the person can change */
	| "manual"
	/** the member note with the account's email */
	| "account"
	/** no note has the account's email and the saved choice has another address, so it is someone else */
	| "unmatched";

export function resolveMe(saved: string, accountEmail: string, members: readonly { key: string; email?: string }[]): { me: string; source: MeSource } {
	const account = accountEmail.trim().toLowerCase();
	if (!account) return { me: saved, source: "manual" };
	const addressOf = (member: { email?: string }) => member.email?.trim().toLowerCase() ?? "";
	const matches = members.filter((member) => addressOf(member) === account);
	if (matches.length) return { me: (matches.find((member) => member.key === saved) ?? matches[0]).key, source: "account" };
	const chosen = members.find((member) => member.key === saved);
	// a note without an address says nothing about who it is: the choice stands, as before Connect
	return chosen && addressOf(chosen) ? { me: "", source: "unmatched" } : { me: saved, source: "manual" };
}
