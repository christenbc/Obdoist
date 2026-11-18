import { afterEach, describe, expect, it } from "vitest";
import { dictionaries, resolveLanguage, setLanguage, t, type Language } from "../src/i18n";

afterEach(() => setLanguage("es"));

const placeholders = (s: string) => [...s.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort();

describe("locales", () => {
	const english = dictionaries.en;
	const keys = Object.keys(english).sort();

	for (const lang of Object.keys(dictionaries) as Language[]) {
		it(`${lang} has the English keys and the same placeholders`, () => {
			const dict = dictionaries[lang];
			expect(Object.keys(dict).sort()).toEqual(keys);
			for (const key of keys) {
				expect(dict[key].length, key).toBeGreaterThan(0);
				expect(placeholders(dict[key]), key).toEqual(placeholders(english[key]));
			}
		});
	}

	it("translates the chosen language and falls back to English", () => {
		setLanguage("de");
		expect(t("nav.today")).toBe("Heute");
		expect(t("missing.key")).toBe("missing.key");
		setLanguage("fr");
		expect(t("nav.today")).toBe("Aujourd'hui");
		setLanguage("pt-BR");
		expect(t("nav.inbox")).toBe("Caixa de entrada");
		setLanguage("es");
		expect(t("nav.today")).toBe("Hoy");
	});

	it("follows the system language, with Portuguese mapped to Brazil", () => {
		expect(resolveLanguage("auto", "de-AT")).toBe("de");
		expect(resolveLanguage("auto", "fr-CA")).toBe("fr");
		expect(resolveLanguage("auto", "pt-BR")).toBe("pt-BR");
		expect(resolveLanguage("auto", "pt-PT")).toBe("pt-BR");
		expect(resolveLanguage("auto", "es-MX")).toBe("es");
		expect(resolveLanguage("auto", "en-GB")).toBe("en");
		expect(resolveLanguage("auto", "ja")).toBe("en");
		expect(resolveLanguage("de", "es")).toBe("de");
		expect(resolveLanguage("nope", "de")).toBe("en");
	});
});
