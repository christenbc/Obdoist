import { App, Events, Plugin, TAbstractFile, TFile, debounce } from "obsidian";
import { parseFileSections, parseFileTasks } from "./codec";
import { linkDependencies } from "./deps";
import type { Section, Task } from "./model";
import type { Settings } from "./settings";

/**
 * Lazy, incremental task index.
 *  - Nothing is scanned until `ensureBuilt()` (first time the view opens).
 *  - Only files that Obsidian's metadata cache already knows contain list
 *    tasks are read.
 *  - Afterwards each changed file is re-parsed from the `changed` event data.
 */
export class TaskIndex extends Events {
	private files = new Map<string, Task[]>();
	private sections = new Map<string, Section[]>();
	all: Task[] = [];
	byId = new Map<string, Task>();
	duplicateIds: string[] = [];
	built = false;
	private building: Promise<void> | null = null;
	private emitChanged = debounce(() => this.trigger("changed"), 60, true);

	constructor(private app: App, private getSettings: () => Settings) {
		super();
	}

	/** Register vault listeners (cheap; handlers are inert until the first build). */
	attach(plugin: Plugin): void {
		const { vault, metadataCache } = this.app;
		plugin.registerEvent(
			metadataCache.on("changed", (file, data) => {
				if (!this.built) return;
				this.applyContent(file, data);
			}),
		);
		plugin.registerEvent(
			vault.on("delete", (f: TAbstractFile) => {
				if (!this.built) return;
				this.sections.delete(f.path);
				if (this.files.delete(f.path)) this.relink();
			}),
		);
		plugin.registerEvent(
			vault.on("rename", async (f: TAbstractFile, oldPath: string) => {
				if (!this.built) return;
				this.sections.delete(oldPath);
				const had = this.files.delete(oldPath);
				if (f instanceof TFile && f.extension === "md" && !this.isExcluded(f.path)) {
					const content = await vault.cachedRead(f);
					this.setFile(f.path, content);
				} else if (!had) return;
				this.relink();
			}),
		);
	}

	isExcluded(path: string): boolean {
		const s = this.getSettings();
		if (!path.endsWith(".md")) return true;
		if (path.startsWith(".obsidian/")) return true;
		if (s.archiveFile && path === s.archiveFile) return true;
		const ex = s.excludeFolders
			.split(",")
			.map((x) => x.trim().replace(/\/$/, ""))
			.filter(Boolean);
		return ex.some((f) => path === f || path.startsWith(f + "/"));
	}

	projectOf = (path: string): string | undefined => {
		const folder = this.getSettings().projectsFolder;
		if (!folder || !path.startsWith(folder + "/")) return undefined;
		return path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
	};

	private setFile(path: string, content: string): void {
		const tasks = parseFileTasks(path, content, { projectOf: this.projectOf });
		if (tasks.length) this.files.set(path, tasks);
		else this.files.delete(path);
		if (this.projectOf(path)) this.sections.set(path, parseFileSections(content));
		else this.sections.delete(path);
	}

	private applyContent(file: TFile, data: string): void {
		if (this.isExcluded(file.path)) return;
		const had = this.files.has(file.path);
		this.setFile(file.path, data);
		if (had || this.files.has(file.path) || this.projectOf(file.path)) this.relink();
	}

	async reindexPath(path: string): Promise<void> {
		const f = this.app.vault.getAbstractFileByPath(path);
		if (!(f instanceof TFile) || this.isExcluded(path)) return;
		this.setFile(path, await this.app.vault.read(f));
		this.relink();
	}

	ensureBuilt(): Promise<void> {
		if (this.built) return Promise.resolve();
		if (!this.building) this.building = this.scan();
		return this.building;
	}

	async rebuild(): Promise<void> {
		if (!this.built && !this.building) return; // nothing to rebuild yet
		this.built = false;
		this.building = this.scan();
		await this.building;
	}

	private async scan(): Promise<void> {
		const { vault, metadataCache } = this.app;
		this.files.clear();
		this.sections.clear();
		const candidates = vault.getMarkdownFiles().filter((f) => {
			if (this.isExcluded(f.path)) return false;
			if (this.projectOf(f.path)) return true; // project notes may hold only sections
			const cache = metadataCache.getFileCache(f);
			return !cache || !!cache.listItems?.some((li) => li.task !== undefined);
		});
		const CHUNK = 24;
		for (let i = 0; i < candidates.length; i += CHUNK) {
			const slice = candidates.slice(i, i + CHUNK);
			const contents = await Promise.all(slice.map((f) => vault.cachedRead(f)));
			slice.forEach((f, k) => this.setFile(f.path, contents[k]));
			// keep the UI responsive on big vaults
			if (i + CHUNK < candidates.length) await new Promise((r) => setTimeout(r, 0));
		}
		this.built = true;
		this.building = null;
		this.relink();
	}

	private relink(): void {
		this.all = [];
		for (const list of this.files.values()) for (const t of list) this.all.push(t);
		const { byId, duplicates } = linkDependencies(this.all);
		this.byId = byId;
		this.duplicateIds = duplicates;
		this.emitChanged();
	}

	/** Sections (headings) of a project note, in file order. */
	sectionsOf(path: string): Section[] {
		return this.sections.get(path) ?? [];
	}

	/** Names of project notes (also the ones without tasks yet). */
	projectNames(): string[] {
		const folder = this.getSettings().projectsFolder;
		const names = new Set<string>();
		if (folder) {
			for (const f of this.app.vault.getMarkdownFiles()) {
				if (f.path.startsWith(folder + "/")) names.add(f.basename);
			}
		}
		for (const t of this.all) if (t.project) names.add(t.project);
		return [...names].sort((a, b) => a.localeCompare(b));
	}

	labelCounts(): Map<string, number> {
		const m = new Map<string, number>();
		for (const t of this.all) {
			if (t.done) continue;
			for (const l of t.labels) m.set(l, (m.get(l) ?? 0) + 1);
		}
		return m;
	}
}
