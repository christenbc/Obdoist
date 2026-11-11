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
export class Plugin {}
export type App = unknown;
