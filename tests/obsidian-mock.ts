export class TFile {
	path = "";
	basename = "";
	extension = "md";
}
export class Events {
	trigger() {}
	on() {
		return {};
	}
	offref() {}
}
export class Notice {}
export const normalizePath = (p: string) => p;
export const debounce = (fn: () => void) => fn;
export class PluginSettingTab {}
export class Setting {}
export class SettingGroup {}
export class Plugin {}
export class Modal {}
export class ColorComponent {}
export class Menu {}
export class Component {}
export class SuggestModal extends Modal {}
export class FuzzySuggestModal<T = unknown> extends Modal {
	setPlaceholder(_text: string) {}
	declare getItems: () => T[];
}
export const setIcon = () => {};
export const Platform = { isMobile: false };
export class AbstractInputSuggest<T = unknown> {
	limit = 0;
	constructor(_app?: unknown, _el?: unknown) {}
	open() {}
	close() {}
	getSuggestions(_query?: string): T[] {
		return [];
	}
}
export function prepareFuzzySearch(query: string): (text: string) => { score: number } | null {
	const q = query.toLowerCase();
	return (text: string) => (text.toLowerCase().includes(q) ? { score: 0 } : null);
}
export type App = unknown;
