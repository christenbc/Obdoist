/**
 * Undo for everything the plugin writes to the vault.
 *
 * Every write is recorded as a change to a whole note (what it held before and after),
 * and the changes of one user action are grouped in one entry. Undoing puts the notes
 * back, but only while each of them is still exactly as the action left it: if the note
 * changed since (the user typed in it, a sync brought a new version) nothing is touched,
 * so an undo can never wipe somebody else's edit.
 */
export type FileChange =
	| { kind: "edit"; path: string; before: string; after: string }
	/** a note the action created (undo removes it) */
	| { kind: "create"; path: string; content: string }
	/** a note the action trashed (undo brings it back with this content) */
	| { kind: "remove"; path: string; content: string }
	| { kind: "rename"; from: string; to: string }
	/** a binary the action created (undo deletes it; the bytes are not kept) */
	| { kind: "createBinary"; path: string }
	/** a binary the action trashed (undo writes the bytes back) */
	| { kind: "removeBinary"; path: string; data: ArrayBuffer };

export interface UndoEntry {
	label: string;
	changes: FileChange[];
}

/** The few vault operations an undo needs (the editor implements them on Obsidian's vault). */
export interface UndoFS {
	exists(path: string): boolean;
	read(path: string): Promise<string>;
	write(path: string, content: string): Promise<void>;
	create(path: string, content: string): Promise<void>;
	remove(path: string): Promise<void>;
	rename(from: string, to: string): Promise<void>;
	createBinary(path: string, data: ArrayBuffer): Promise<void>;
}

export type UndoResult = "ok" | "conflict" | "empty";

/** Add `change` to a group, folding it into an earlier change of the same note when it can. */
export function addChange(changes: FileChange[], change: FileChange): void {
	if (change.kind === "edit") {
		if (change.before === change.after) return; // nothing was written
		for (let i = changes.length - 1; i >= 0; i--) {
			const c = changes[i];
			if (c.kind === "edit" && c.path === change.path) {
				c.after = change.after;
				if (c.before === c.after) changes.splice(i, 1);
				return;
			}
			if (c.kind === "create" && c.path === change.path) {
				c.content = change.after;
				return;
			}
			// anything else that touched this note (trash, rename) ends the merging
			if ((c.kind === "remove" && c.path === change.path) || (c.kind === "rename" && (c.from === change.path || c.to === change.path))) break;
		}
	}
	changes.push(change);
}

export class UndoStack {
	private stack: UndoEntry[] = [];

	constructor(private limit = 30) {}

	get size(): number {
		return this.stack.length;
	}

	peek(): UndoEntry | undefined {
		return this.stack[this.stack.length - 1];
	}

	push(entry: UndoEntry): void {
		if (!entry.changes.length) return;
		this.stack.push(entry);
		if (this.stack.length > this.limit) this.stack.shift();
	}

	clear(): void {
		this.stack = [];
	}

	/** Undo the last action. A conflicting entry is dropped (it can never apply again). */
	async undo(fs: UndoFS): Promise<UndoResult> {
		const entry = this.stack.pop();
		if (!entry) return "empty";
		// 1. every note must still be as the action left it
		for (const c of entry.changes) {
			let ok: boolean;
			switch (c.kind) {
				case "edit":
					ok = fs.exists(c.path) && (await fs.read(c.path)) === c.after;
					break;
				case "create":
					ok = fs.exists(c.path) && (await fs.read(c.path)) === c.content;
					break;
				case "remove":
					ok = !fs.exists(c.path);
					break;
				case "rename":
					ok = fs.exists(c.to) && !fs.exists(c.from);
					break;
				case "createBinary":
					ok = fs.exists(c.path);
					break;
				case "removeBinary":
					ok = !fs.exists(c.path);
					break;
			}
			if (!ok) return "conflict";
		}
		// 2. put everything back, last change first
		for (const c of [...entry.changes].reverse()) {
			switch (c.kind) {
				case "edit":
					await fs.write(c.path, c.before);
					break;
				case "create":
					await fs.remove(c.path);
					break;
				case "remove":
					await fs.create(c.path, c.content);
					break;
				case "rename":
					await fs.rename(c.to, c.from);
					break;
				case "createBinary":
					await fs.remove(c.path);
					break;
				case "removeBinary":
					await fs.createBinary(c.path, c.data);
					break;
			}
		}
		return "ok";
	}
}
