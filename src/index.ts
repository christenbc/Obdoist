import { parseAreaNote, parseGoalNote, goalKey, type Area, type Goal } from "./goals";
import { parseHabitLog, type HabitLog } from "./habitlog";
import { App, Events, Plugin, TAbstractFile, TFile, debounce } from "obsidian";
import { isArchivedStatus, parseFileSections, parseFileTasks, parseFrontmatterColor, parseFrontmatterParent, parseFrontmatterStatus, parseProjectDescription, type ProjectColor } from "./codec";
import { linkDependencies } from "./deps";
import { filterFromFile, isFilterPath, resolveFilters, type FilterNote } from "./filternotes";
import { memberFromFile, memberKey, type Member } from "./members";
import type { CustomFilter, Section, Task } from "./model";
import { ancestorsOf, buildProjectTree, childrenMap, descendantsOf, type ProjectNode } from "./projects";
import { inObdoistFolder, type Settings } from "./settings";

/**
 * Lazy, incremental task index.
 *  - Nothing is scanned until `ensureBuilt()` (the view, or the reminder watch at startup).
 *  - Only files inside the Obdoist folder are read, and only those the metadata
 *    cache already knows contain list tasks.
 *  - Afterwards each changed file is re-parsed from the `changed` event data.
 */
export class TaskIndex extends Events {
	private files = new Map<string, Task[]>();
	private sections = new Map<string, Section[]>();
	private statuses = new Map<string, string>();
	/** project note path -> `parent:` of its frontmatter */
	private parents = new Map<string, string>();
	/** project note path -> `color:` of its frontmatter (a palette name or `#rrggbb`) */
	private colors = new Map<string, ProjectColor>();
	/** project note path -> description paragraph (plain lines under the level-1 heading) */
	private descriptions = new Map<string, string[]>();
	/** project name -> parent project name (rebuilt on every relink) */
	private parentByName = new Map<string, string>();
	private colorByName = new Map<string, ProjectColor>();
	/** projects whose own frontmatter status is done/archived */
	private ownArchived = new Set<string>();
	/** names of archived projects: those with a done/archived status, and everything under them */
	archived = new Set<string>();
	/** tasks outside archived projects: what Today, Upcoming, filters and counters work on */
	activeTasks: Task[] = [];
	/** notes in the members folder */
	members: Member[] = [];
	/** custom filters: notes in the filters folder, sorted by name */
	filters: CustomFilter[] = [];
	/** filter notes whose `id` another, more recently edited note also has */
	filterConflicts: string[] = [];
	all: Task[] = [];
	byId = new Map<string, Task>();
	duplicateIds: string[] = [];
	/** habit logs by habit id */
	habits = new Map<string, HabitLog>();
	/** goal notes, sorted by note name */
	goals: Goal[] = [];
	/** notes of `type: area` in the goals folder */
	areas: Area[] = [];
	private goalByPath = new Map<string, Goal>();
	private areaByPath = new Map<string, Area>();
	built = false;
	private scannedCount = 0;
	private building: Promise<void> | null = null;
	private emitChanged = debounce(() => this.trigger("changed"), 60, true);

	constructor(private app: App, private getSettings: () => Settings) {
		super();
	}

	/** Register vault listeners (cheap; handlers are inert until the first build). */
	attach(plugin: Plugin): void {
		const { vault, metadataCache, workspace } = this.app;
		// At startup the reminder watch builds the index from `onload`, possibly before the vault has listed
		// all its files. Nothing else refills an index built too early, so once Obsidian is ready, scan again
		// if the vault turned out to hold a different number of notes.
		workspace.onLayoutReady(() => {
			void (async () => {
				await this.building;
				const now = vault.getMarkdownFiles().length;
				if (this.built && now !== this.scannedCount) await this.rebuild();
			})();
		});
		plugin.registerEvent(
			metadataCache.on("changed", (file, data) => {
				if (this.isMember(file.path)) this.refreshMembers();
				if (this.isFilterFile(file.path)) this.refreshFilters();
				if (!this.built) return;
				if (this.isGoalFile(file.path)) this.applyGoal(file.path, data);
				if (this.isHabitLog(file.path)) {
					this.applyHabit(file.path, data);
					return;
				}
				this.applyContent(file, data);
			}),
		);
		plugin.registerEvent(
			vault.on("delete", (f: TAbstractFile) => {
				if (this.isMember(f.path)) this.refreshMembers();
				if (this.isFilterFile(f.path)) this.refreshFilters();
				if (!this.built) return;
				const droppedGoal = this.goalByPath.delete(f.path);
				if (this.areaByPath.delete(f.path) || droppedGoal) this.publishGoals();
				if (this.isHabitLog(f.path)) {
					this.dropHabit(f.path);
					return;
				}
				// a project note with no tasks is absent from `files`, but still listed until we relink
				const wasProject = this.sections.has(f.path) || this.statuses.has(f.path) || this.parents.has(f.path) || this.colors.has(f.path) || this.descriptions.has(f.path);
				this.sections.delete(f.path);
				this.statuses.delete(f.path);
				this.parents.delete(f.path);
				this.colors.delete(f.path);
				this.descriptions.delete(f.path);
				const hadTasks = this.files.delete(f.path);
				if (hadTasks || wasProject) this.relink();
			}),
		);
		plugin.registerEvent(
			vault.on("rename", async (f: TAbstractFile, oldPath: string) => {
				if (this.isMember(f.path) || this.isMember(oldPath)) this.refreshMembers();
				if (this.isFilterFile(f.path) || this.isFilterFile(oldPath)) this.refreshFilters();
				if (!this.built) return;
				const wasGoal = this.goalByPath.delete(oldPath) || this.areaByPath.delete(oldPath);
				if (f instanceof TFile && this.isGoalFile(f.path)) this.applyGoal(f.path, await vault.cachedRead(f));
				else if (wasGoal) this.publishGoals();
				if (this.isHabitLog(oldPath)) this.dropHabit(oldPath);
				if (this.isHabitLog(f.path)) {
					if (f instanceof TFile) this.applyHabit(f.path, await vault.cachedRead(f));
					return;
				}
				this.sections.delete(oldPath);
				this.statuses.delete(oldPath);
				this.parents.delete(oldPath);
				this.colors.delete(oldPath);
				this.descriptions.delete(oldPath);
				const had = this.files.delete(oldPath);
				if (f instanceof TFile && f.extension === "md" && !this.isExcluded(f.path) && !this.isGoalFile(f.path)) {
					const content = await vault.cachedRead(f);
					this.setFile(f.path, content);
				} else if (!had) return;
				this.relink();
			}),
		);
	}

	private isMember(path: string): boolean {
		const folder = this.getSettings().membersFolder;
		return !!folder && path.startsWith(folder + "/") && path.endsWith(".md");
	}

	/** Re-read the member notes (cheap: a folder listing plus cached frontmatter). */
	refreshMembers(): void {
		const folder = this.getSettings().membersFolder;
		const list: Member[] = [];
		if (folder) {
			for (const f of this.app.vault.getMarkdownFiles()) {
				if (!f.path.startsWith(folder + "/")) continue;
				const fm = this.app.metadataCache.getFileCache(f)?.frontmatter as Record<string, unknown> | undefined;
				list.push(memberFromFile(f.path, f.basename, fm, this.getSettings().memberEmailProp));
			}
		}
		list.sort((a, b) => a.name.localeCompare(b.name));
		this.members = list;
		this.emitChanged();
	}

	/** a note in the filters folder: a custom filter, never a source of tasks */
	isFilterFile(path: string): boolean {
		return isFilterPath(path, this.getSettings().filtersFolder);
	}

	/** Re-read the filter notes (cheap: a folder listing plus cached frontmatter). */
	refreshFilters(): void {
		const notes: FilterNote[] = [];
		for (const f of this.app.vault.getMarkdownFiles()) {
			if (!this.isFilterFile(f.path)) continue;
			const fm = this.app.metadataCache.getFileCache(f)?.frontmatter as Record<string, unknown> | undefined;
			const filter = filterFromFile(f.path, f.basename, fm);
			if (filter) notes.push({ filter, mtime: f.stat?.mtime ?? 0 });
		}
		const { filters, conflicts } = resolveFilters(notes);
		this.filters = filters;
		this.filterConflicts = conflicts;
		this.emitChanged();
	}

	/** Show a filter the editor has just written, before the metadata cache has read its note. */
	upsertFilter(filter: CustomFilter): void {
		const rest = this.filters.filter((f) => f.id !== filter.id);
		this.filters = [...rest, filter].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
		this.emitChanged();
	}

	/** Drop a filter the editor has just trashed. */
	dropFilter(id: string): void {
		this.filters = this.filters.filter((f) => f.id !== id);
		this.emitChanged();
	}

	/** The member a name (a task's `👤` or a comment author) refers to, if any. */
	memberByName(name: string | undefined): Member | undefined {
		if (!name) return undefined;
		const k = memberKey(name);
		// by note name (what tasks write), else by display name (the frontmatter `name` can differ from the file)
		return this.members.find((m) => m.key === k) ?? this.members.find((m) => memberKey(m.name) === k);
	}

	private isGoalFile(path: string): boolean {
		const folder = this.getSettings().goalsFolder.replace(/\/+$/, "");
		return !!folder && path.startsWith(folder + "/") && path.endsWith(".md");
	}

	private applyGoal(path: string, content: string): void {
		const note = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
		const goal = parseGoalNote(path, note, content);
		if (goal) this.goalByPath.set(path, goal);
		else this.goalByPath.delete(path);
		const area = goal ? null : parseAreaNote(path, note, content);
		if (area) this.areaByPath.set(path, area);
		else this.areaByPath.delete(path);
		this.publishGoals();
	}

	private publishGoals(): void {
		this.goals = [...this.goalByPath.values()].sort((a, b) => a.note.localeCompare(b.note) || a.path.localeCompare(b.path));
		this.areas = [...this.areaByPath.values()].sort((a, b) => a.name.localeCompare(b.name));
		this.emitChanged();
	}

	/** The goal a task's `🧭 [[Note]]` refers to, matched on the note name. */
	goalByName(name: string | undefined): Goal | undefined {
		if (!name) return undefined;
		const k = goalKey(name);
		return this.goals.find((g) => g.key === k);
	}

	/** Read every goal note again. Notes in the folder that are not goals are skipped. */
	async refreshGoals(): Promise<void> {
		const next = new Map<string, Goal>();
		const nextAreas = new Map<string, Area>();
		const folder = this.getSettings().goalsFolder.replace(/\/+$/, "");
		if (folder) {
			for (const f of this.app.vault.getMarkdownFiles()) {
				if (!f.path.startsWith(folder + "/")) continue;
				const content = await this.app.vault.cachedRead(f);
				const goal = parseGoalNote(f.path, f.basename, content);
				if (goal) next.set(f.path, goal);
				else {
					const area = parseAreaNote(f.path, f.basename, content);
					if (area) nextAreas.set(f.path, area);
				}
			}
		}
		this.goalByPath = next;
		this.areaByPath = nextAreas;
		this.publishGoals();
	}

	/** a note in the habits folder: a log, never a source of tasks */
	isHabitLog(path: string): boolean {
		const folder = this.getSettings().habitsFolder;
		return !!folder && path.startsWith(folder + "/") && path.endsWith(".md");
	}

	private applyHabit(path: string, content: string): void {
		this.dropHabit(path, false);
		const log = parseHabitLog(content, path);
		if (log) this.habits.set(log.id, log);
		this.emitChanged();
	}

	private dropHabit(path: string, emit = true): void {
		for (const [id, h] of this.habits) if (h.path === path) this.habits.delete(id);
		if (emit) this.emitChanged();
	}

	/** Read every habit log again (the folder is small: one note per recurring task). */
	async refreshHabits(): Promise<void> {
		const next = new Map<string, HabitLog>();
		for (const f of this.app.vault.getMarkdownFiles()) {
			if (!this.isHabitLog(f.path)) continue;
			const log = parseHabitLog(await this.app.vault.cachedRead(f), f.path);
			if (log) next.set(log.id, log);
		}
		this.habits = next;
		this.emitChanged();
	}

	isExcluded(path: string): boolean {
		const s = this.getSettings();
		if (!path.endsWith(".md")) return true;
		if (path.startsWith(".obsidian/")) return true;
		if (this.isHabitLog(path)) return true;
		if (this.isGoalFile(path)) return true;
		if (this.isFilterFile(path)) return true;
		if (!inObdoistFolder(path, s)) return true;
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
		if (this.projectOf(path)) {
			this.sections.set(path, parseFileSections(content));
			const status = parseFrontmatterStatus(content);
			if (status) this.statuses.set(path, status);
			else this.statuses.delete(path);
			const parent = parseFrontmatterParent(content);
			if (parent) this.parents.set(path, parent);
			else this.parents.delete(path);
			const color = parseFrontmatterColor(content);
			if (color) this.colors.set(path, color);
			else this.colors.delete(path);
			const description = parseProjectDescription(content);
			if (description.length) this.descriptions.set(path, description);
			else this.descriptions.delete(path);
		} else {
			this.sections.delete(path);
			this.statuses.delete(path);
			this.parents.delete(path);
			this.colors.delete(path);
			this.descriptions.delete(path);
		}
	}

	private applyContent(file: TFile, data: string): void {
		if (this.isExcluded(file.path) || this.isGoalFile(file.path)) return;
		const had = this.files.has(file.path);
		this.setFile(file.path, data);
		if (had || this.files.has(file.path) || this.projectOf(file.path)) this.relink();
	}

	async reindexPath(path: string): Promise<void> {
		const f = this.app.vault.getAbstractFileByPath(path);
		if (!(f instanceof TFile) || this.isExcluded(path) || this.isGoalFile(path)) return;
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
		this.scannedCount = vault.getMarkdownFiles().length;
		this.files.clear();
		this.sections.clear();
		this.statuses.clear();
		this.parents.clear();
		this.colors.clear();
		const candidates = vault.getMarkdownFiles().filter((f) => {
			if (this.isExcluded(f.path) || this.isGoalFile(f.path)) return false;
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
		this.refreshMembers();
		this.refreshFilters();
		await this.refreshHabits();
		await this.refreshGoals();
		this.relink();
	}

	private relink(): void {
		this.all = [];
		for (const list of this.files.values()) for (const t of list) this.all.push(t);
		const { byId, duplicates } = linkDependencies(this.all);
		this.byId = byId;
		this.duplicateIds = duplicates;
		this.parentByName = new Map();
		for (const [path, parent] of this.parents) {
			const name = this.projectOf(path);
			if (name) this.parentByName.set(name, parent);
		}
		this.colorByName = new Map();
		for (const [path, color] of this.colors) {
			const name = this.projectOf(path);
			if (name) this.colorByName.set(name, color);
		}
		this.ownArchived = new Set();
		for (const [path, status] of this.statuses) {
			const name = this.projectOf(path);
			if (name && isArchivedStatus(status)) this.ownArchived.add(name);
		}
		// archiving a project takes its sub-projects with it
		this.archived = new Set(this.ownArchived);
		if (this.ownArchived.size && this.parentByName.size) {
			const names = this.projectNames(true);
			for (const name of this.ownArchived) for (const d of descendantsOf(name, names, this.parentOf)) this.archived.add(d);
		}
		this.activeTasks = this.archived.size ? this.all.filter((x) => !x.project || !this.archived.has(x.project)) : this.all;
		this.emitChanged();
	}

	/** Sections (headings) of a project note, in file order. */
	sectionsOf(path: string): Section[] {
		return this.sections.get(path) ?? [];
	}

	/** Names of project notes (also the ones without tasks yet); archived ones only on request. */
	projectNames(includeArchived = false): string[] {
		const folder = this.getSettings().projectsFolder;
		const names = new Set<string>();
		if (folder) {
			for (const f of this.app.vault.getMarkdownFiles()) {
				if (f.path.startsWith(folder + "/")) names.add(f.basename);
			}
		}
		for (const t of this.all) if (t.project) names.add(t.project);
		return [...names].filter((n) => includeArchived || !this.archived.has(n)).sort((a, b) => a.localeCompare(b));
	}

	/** Colour of a project's `#` in the sidebar (`color:` in its note), if it has one. */
	projectColor(name: string): ProjectColor | undefined {
		return this.colorByName.get(name);
	}

	/** Description of a project: the plain paragraph under its level-1 heading. Empty when it has none. */
	projectDescription(name: string): string[] {
		for (const [path, lines] of this.descriptions) if (this.projectOf(path) === name) return lines;
		return [];
	}

	/** Parent project of `name`, if its note says `parent:` and that project exists. */
	parentOf = (name: string): string | undefined => {
		const p = this.parentByName.get(name);
		return p && p !== name ? p : undefined;
	};

	/** Active projects as a tree (alphabetical, children under their parent). */
	projectTree(): ProjectNode[] {
		return buildProjectTree(this.projectNames(), this.parentOf, this.getSettings().projectOrder ?? []);
	}

	/** Direct sub-projects of `name`, archived ones included. */
	childrenOf(name: string): string[] {
		return childrenMap(this.projectNames(true), this.parentOf).get(name) ?? [];
	}

	/** Every project below `name`, archived ones included. */
	descendantsOf(name: string): string[] {
		return descendantsOf(name, this.projectNames(true), this.parentOf);
	}

	/** Ancestors of `name`, nearest first. */
	ancestorsOf(name: string): string[] {
		return ancestorsOf(name, this.projectNames(true), this.parentOf);
	}

	/** The archived project responsible for `name` being archived: itself, or its nearest archived ancestor. */
	archivedBy(name: string): string | undefined {
		if (this.ownArchived.has(name)) return name;
		return this.ancestorsOf(name).find((a) => this.ownArchived.has(a));
	}

	archivedProjectNames(): string[] {
		return this.projectNames(true).filter((n) => this.archived.has(n));
	}

	labelCounts(): Map<string, number> {
		const m = new Map<string, number>();
		for (const t of this.activeTasks) {
			if (t.done) continue;
			for (const l of t.labels) m.set(l, (m.get(l) ?? 0) + 1);
		}
		return m;
	}
}
