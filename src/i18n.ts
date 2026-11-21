import { de } from "./locales/de";
import { en } from "./locales/en";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { ptBR } from "./locales/pt-BR";

export type Dict = Record<string, string>;

export const LANGUAGES = ["es", "en", "de", "fr", "pt-BR"] as const;
export type Language = (typeof LANGUAGES)[number];
export type LanguagePref = "auto" | Language;

const PREFS = ["auto", ...LANGUAGES] as const;

export const dictionaries: Record<Language, Dict> = { es, en, de, fr, "pt-BR": ptBR };

function isLanguage(value: string): value is Language {
	return (LANGUAGES as readonly string[]).includes(value);
}

/** Saved language, or Auto when the value is missing or no longer supported. */
export function languageSetting(value: unknown): LanguagePref {
	return typeof value === "string" && (PREFS as readonly string[]).includes(value) ? (value as LanguagePref) : "auto";
}

/** `pt` (including Portugal) maps to Brazilian Portuguese, the Portuguese UI we ship. */
export function resolveLanguage(pref: string, navigatorLanguage?: string): Language {
	if (isLanguage(pref)) return pref;
	if (pref !== "auto") return "en";
	const nav = (navigatorLanguage ?? (typeof navigator !== "undefined" ? navigator.language : undefined) ?? "").toLowerCase();
	if (nav.startsWith("es")) return "es";
	if (nav.startsWith("de")) return "de";
	if (nav.startsWith("fr")) return "fr";
	if (nav.startsWith("pt")) return "pt-BR";
	return "en";
}

let current: Dict = es;
let currentLocale: Language = "es";

export function setLanguage(pref: LanguagePref | string): void {
	const lang = resolveLanguage(pref);
	current = dictionaries[lang];
	currentLocale = lang;
}

export const locale = () => currentLocale;

export function t(key: string, ...args: (string | number)[]): string {
	let s = current[key] ?? en[key] ?? key;
	args.forEach((a, i) => (s = s.replace(`{${i}}`, String(a))));
	return s;
}
