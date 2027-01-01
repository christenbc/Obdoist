import { Notice, setIcon, type App } from "obsidian";
import { connectAccountUrl, openExternal } from "../connect/client";
import { addDays, nextWeekday, parseYmd, today } from "../dates";
import { locale, t } from "../i18n";
import type ObdoistPlugin from "../main";
import type { Priority, ReminderOffset } from "../model";
import { remindersText } from "../reminders";
import { renderReminderEditor } from "./ReminderEditor";
import { parseFlexible, flexibleRule, clampFlexCount } from "../habitlog";
import { repeatSuggestions } from "../recurrence";
import { avatarCircle } from "./Avatar";
import { openPopover, popItem } from "./Popover";
import { mountFlexibleEditor, openRepeatDialog, type FlexDraft } from "./RepeatPicker";
import { attachTagSuggest } from "./TagSuggest";
import { dateClass, dateLabel } from "./TaskRow";
import { titleNoteLink } from "../inline";
import { filesFromPlan, isPreviewableImage, planPaste, stagePastedFiles } from "../pastefiles";
import { flattenProjectTree } from "../projects";

/** Fields shown as chips. Shared by the task dialog and quick add. */
export interface PropDraft {
	date: string;
	deadline: string;
	time: string;
	priority: Priority;
	assignee: string;
	project: string;
	/** goal note name; "" is no goal */
	goal: string;
	recurrence: string;
	/** space-separated `#tag` tokens, as edited in the labels picker */
	labels: string;
	/** relative reminders. Replaced as a whole when the picker changes. */
	reminders: ReminderOffset[];
	/** plain title of the parent task. `""` is the empty chip; omit it to hide the chip. */
	parent?: string;
}

export const parseLabels = (s: string) =>
	s
		.split(/[\s,]+/)
		.map((x) => x.replace(/^#/, ""))
		.filter(Boolean);

export interface PropHost {
	draft: PropDraft;
	plugin: ObdoistPlugin;
	app: App;
	/** A picker wrote into `draft`. */
	onChange(): void;
	/** Quick add: the Parent chip. Absent in the task dialog. */
	onPickParent?: (anchor: HTMLElement) => void;
	/** Attachments and "create note". Absent when the caller has nowhere to keep them. */
	note?: NoteAttach;
}

/** Files queued until save, and whether the task should become a note. The same object outlives chip redraws. */
export interface NoteAttach {
	files: File[];
	makeNote: boolean;
	title(): string;
	add(files: File[]): void;
	remove(index: number): void;
	toggleNote(): void;
}

function shortDate(s: string): string {
	return new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric", month: "short" }).format(parseYmd(s));
}

function quickDates(weekStart: number, includeWeek: boolean, todayS: string): { icon: string; label: string; value: string }[] {
	const out = [
		{ icon: "calendar", label: t("today"), value: todayS },
		{ icon: "sunrise", label: t("tomorrow"), value: addDays(todayS, 1) },
	];
	if (includeWeek) out.push({ icon: "sofa", label: t("thisWeekend"), value: nextWeekday(todayS, 6) });
	out.push({ icon: "calendar-plus", label: t("nextWeek"), value: nextWeekday(todayS, weekStart) });
	return out;
}

/** A repeat replaces a deadline: the two do not belong on the same task. */
function setRecurrence(host: PropHost, rule: string): void {
	host.draft.recurrence = rule;
	if (rule.trim()) host.draft.deadline = "";
	host.onChange();
}

/** Date, time and repeat behind one button; repeat opens its own view. */
function openDatePicker(host: PropHost, anchor: HTMLElement): void {
	const d = host.draft;
	const todayS = today();
	openPopover(anchor, (ctx) => {
		const pop = ctx.pop;
		const setDate = (v: string) => {
			d.date = v;
			if (!v) d.time = "";
			host.onChange();
		};
		const main = () => {
			pop.empty();
			const list = pop.createDiv({ cls: "tdt-pop-list" });
			for (const q of quickDates(host.plugin.settings.weekStart, true, todayS)) {
				popItem(list, {
					icon: q.icon,
					label: q.label,
					detail: shortDate(q.value),
					checked: d.date === q.value,
					onClick: () => {
						setDate(q.value);
						ctx.close();
					},
				});
			}
			if (d.date) {
				popItem(list, {
					icon: "calendar-x",
					label: t("noDate"),
					onClick: () => {
						setDate("");
						ctx.close();
					},
				});
			}
			const pick = pop.createDiv({ cls: "tdt-pop-field" });
			const date = pick.createEl("input", { type: "date", value: d.date, attr: { "aria-label": t("detail.pickDate") } });
			date.addEventListener("change", () => {
				setDate(date.value);
				main();
			});

			const timeRow = pop.createDiv({ cls: "tdt-pop-field" });
			const box = timeRow.createDiv({ cls: `tdt-pop-time${d.time ? " has-clear" : ""}` });
			const time = box.createEl("input", { type: "time", cls: d.time ? "" : "is-empty", value: d.time, attr: { "aria-label": t("task.time") } });
			const clear = box.createEl("button", { cls: "tdt-time-clear clickable-icon", type: "button", attr: { "aria-label": t("detail.clear") } });
			setIcon(clear, "x");
			const syncTime = () => {
				const on = !!time.value;
				clear.toggleAttribute("hidden", !on);
				box.toggleClass("has-clear", on);
				time.toggleClass("is-empty", !on);
			};
			syncTime();
			time.addEventListener("input", () => {
				d.time = time.value;
				syncTime();
				host.onChange();
			});
			if (!host.plugin.settings.accountToken) {
				const offer = timeRow.createEl("button", { text: t("connect.offer"), cls: "tdt-connect-offer", type: "button" });
				offer.addEventListener("click", () => openExternal(connectAccountUrl(locale(), host.plugin.app.vault.getName())));
			}
			clear.addEventListener("click", () => {
				time.value = "";
				d.time = "";
				syncTime();
				host.onChange();
			});

			const rep = pop.createDiv({ cls: "tdt-pop-list is-separated" });
			popItem(rep, { icon: "repeat", label: t("task.recurrence"), detail: d.recurrence.trim() || undefined, chevron: true, onClick: repeatView });
			ctx.place();
		};
		const repeatView = () => {
			pop.empty();
			const back = pop.createEl("button", { cls: "tdt-pop-back", type: "button" });
			setIcon(back.createSpan({ cls: "tdt-ico" }), "chevron-left");
			back.createSpan({ text: t("task.recurrence") });
			back.addEventListener("click", main);
			const list = pop.createDiv({ cls: "tdt-pop-list" });
			const cur = d.recurrence.trim();
			const goal = parseFlexible(cur);
			const options = repeatSuggestions(d.date || todayS);
			const choose = (rule: string) => {
				setRecurrence(host, rule);
				ctx.close();
			};
			if (cur && !goal && !options.some((o) => o.rule.toLowerCase() === cur.toLowerCase())) {
				popItem(list, { icon: "repeat", label: cur, checked: true, onClick: () => ctx.close() });
			}
			for (const o of options) {
				popItem(list, {
					icon: "repeat",
					label: o.label,
					detail: o.detail,
					checked: o.rule.toLowerCase() === cur.toLowerCase(),
					onClick: () => choose(o.rule),
				});
			}
			popItem(list, {
				icon: "target",
				label: goal ? t(goal.unit === "month" ? "repeat.timesMonth" : "repeat.timesWeek", goal.count) : t("repeat.flexible"),
				checked: !!goal,
				chevron: true,
				onClick: flexibleView,
			});
			popItem(list, {
				icon: "settings-2",
				label: t("repeat.custom"),
				onClick: () => {
					ctx.close();
					openRepeatDialog(host.app, d.recurrence, d.date || todayS, (text) => {
						setRecurrence(host, text);
					});
				},
			});
			if (cur) popItem(list, { icon: "x", label: t("repeat.none"), onClick: () => choose("") });
			ctx.place();
		};
		const flexibleView = () => {
			pop.empty();
			const back = pop.createEl("button", { cls: "tdt-pop-back", type: "button" });
			setIcon(back.createSpan({ cls: "tdt-ico" }), "chevron-left");
			back.createSpan({ text: t("repeat.flexible") });
			back.addEventListener("click", repeatView);
			const goal = parseFlexible(d.recurrence.trim());
			const draft: FlexDraft = {
				unit: goal?.unit ?? "week",
				count: goal ? clampFlexCount(goal.unit, goal.count) : 3,
			};
			const apply = () => {
				setRecurrence(host, flexibleRule(draft.unit, draft.count));
				ctx.close();
			};
			mountFlexibleEditor(pop.createDiv(), draft, () => {}, apply);
			const actions = pop.createDiv({ cls: "tdt-flex-actions" });
			actions.createEl("button", { cls: "mod-cta", text: t("task.save"), type: "button" }).addEventListener("click", apply);
			ctx.place();
		};
		main();
	});
}

function openDeadlinePicker(host: PropHost, anchor: HTMLElement): void {
	const d = host.draft;
	const todayS = today();
	openPopover(anchor, (ctx) => {
		const pop = ctx.pop;
		const set = (v: string) => {
			d.deadline = v;
			host.onChange();
		};
		const list = pop.createDiv({ cls: "tdt-pop-list" });
		for (const q of quickDates(host.plugin.settings.weekStart, false, todayS)) {
			popItem(list, {
				icon: q.icon,
				label: q.label,
				detail: shortDate(q.value),
				checked: d.deadline === q.value,
				onClick: () => {
					set(q.value);
					ctx.close();
				},
			});
		}
		if (d.deadline) {
			popItem(list, {
				icon: "calendar-x",
				label: t("task.noDeadline"),
				onClick: () => {
					set("");
					ctx.close();
				},
			});
		}
		const pick = pop.createDiv({ cls: "tdt-pop-field" });
		const date = pick.createEl("input", { type: "date", value: d.deadline, attr: { "aria-label": t("detail.pickDate") } });
		date.addEventListener("change", () => {
			set(date.value);
			ctx.close();
		});
	});
}

function openReminderPicker(host: PropHost, anchor: HTMLElement): void {
	const d = host.draft;
	openPopover(
		anchor,
		(ctx) => {
			const render = () => {
				ctx.pop.empty();
				const body = ctx.pop.createDiv({ cls: "tdt-rem-pop" });
				renderReminderEditor(body, d.reminders, (next) => {
					d.reminders = next;
					host.onChange();
					render();
				});
				const hint = !d.date ? t("reminder.noDate") : !d.time ? t("reminder.noTime", host.plugin.settings.reminderTime) : "";
				if (hint) ctx.pop.createDiv({ cls: "tdt-pop-hint", text: hint });
				ctx.place();
			};
			render();
		},
		{ width: 320 },
	);
}

function openPriorityPicker(host: PropHost, anchor: HTMLElement): void {
	const d = host.draft;
	openPopover(
		anchor,
		(ctx) => {
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
			for (const p of [1, 2, 3, 4] as const) {
				popItem(list, {
					icon: "flag",
					iconCls: `tdt-prio-ico p${p}`,
					label: t(`p${p}`),
					checked: d.priority === p,
					onClick: () => {
						d.priority = p;
						host.onChange();
						ctx.close();
					},
				});
			}
		},
		{ width: 220 },
	);
}

/** Pick the member a task or a goal is assigned to. `current` is a note name, "" when there is none. */
export function openAssigneePicker(plugin: ObdoistPlugin, anchor: HTMLElement, current: string, onPick: (note: string) => void): void {
	openPopover(anchor, (ctx) => {
		const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
		const choose = (v: string) => {
			onPick(v);
			ctx.close();
		};
		popItem(list, { icon: "user-x", label: t("assignee.none"), checked: !current, onClick: () => choose("") });
		const known = plugin.index.memberByName(current);
		for (const m of plugin.index.members) {
			popItem(list, {
				lead: (el) => void avatarCircle(el, plugin, m.name, { small: true }),
				label: m.name,
				checked: known?.key === m.key,
				onClick: () => choose(m.note),
			});
		}
		if (current && !known) {
			popItem(list, { lead: (el) => void avatarCircle(el, plugin, current, { small: true }), label: current, checked: true, onClick: () => ctx.close() });
		}
	});
}

function openGoalPicker(host: PropHost, anchor: HTMLElement): void {
	const d = host.draft;
	openPopover(anchor, (ctx) => {
		const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
		const choose = (v: string) => {
			d.goal = v;
			host.onChange();
			ctx.close();
		};
		const rank: Record<string, number> = { active: 0, paused: 1, completed: 2, abandoned: 3 };
		const goals = [...host.plugin.index.goals].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.note.localeCompare(b.note));
		popItem(list, { icon: "compass", label: t("goal.none"), checked: !d.goal, onClick: () => choose("") });
		if (d.goal && !goals.some((g) => g.note === d.goal)) {
			popItem(list, { icon: "compass", label: d.goal, checked: true, onClick: () => ctx.close() });
		}
		for (const g of goals) popItem(list, { icon: "compass", label: g.note, detail: g.area || undefined, checked: d.goal === g.note, onClick: () => choose(g.note) });
	});
}

function openProjectPicker(host: PropHost, anchor: HTMLElement): void {
	const d = host.draft;
	openPopover(anchor, (ctx) => {
		const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
		const choose = (v: string) => {
			d.project = v;
			host.onChange();
			ctx.close();
		};
		popItem(list, { icon: "inbox", label: t("task.inbox"), checked: !d.project, onClick: () => choose("") });
		const rows = flattenProjectTree(host.plugin.index.projectTree());
		if (d.project && !rows.some((r) => r.name === d.project)) rows.push({ name: d.project, depth: 0 });
		for (const r of rows) popItem(list, { icon: "folder", label: r.name, depth: r.depth, checked: d.project === r.name, onClick: () => choose(r.name) });
	});
}

function openLabelsPicker(host: PropHost, anchor: HTMLElement): void {
	const d = host.draft;
	openPopover(anchor, (ctx) => {
		const field = ctx.pop.createDiv({ cls: "tdt-pop-field" });
		const input = field.createEl("input", { type: "text", value: d.labels, attr: { placeholder: "#label", "aria-label": t("task.labels") } });
		const tags = attachTagSuggest(host.plugin, input, false);
		input.addEventListener("input", () => {
			d.labels = input.value;
			host.onChange();
		});
		input.addEventListener("keydown", (e) => {
			if (e.key === "Enter" && !e.isComposing && !tags.busy()) {
				e.preventDefault();
				ctx.close();
			}
		});
		// Synchronous: a deferred focus is outside the tap gesture, so iOS never opens the keyboard.
		input.focus({ preventScroll: true });
		const end = input.value.length;
		input.setSelectionRange(end, end);
	});
}

/**
 * A paste of images, PDFs, or other files fills the attachment and turns on Create note.
 * Text pastes are left for the field that has focus. Call the returned function on close.
 */
export function watchFilePaste(host: HTMLElement, note: NoteAttach): () => void {
	let alive = true;
	const onPaste = (e: ClipboardEvent) => {
		const plan = planPaste(e.clipboardData);
		if (!plan) return;
		e.preventDefault();
		e.stopPropagation();
		if (plan.files?.length) {
			stagePastedFiles(note, plan.files);
			return;
		}
		void filesFromPlan(plan).then((files) => {
			if (!alive) return;
			if (!files.length) {
				new Notice(t("note.pasteFailed"));
				return;
			}
			stagePastedFiles(note, files);
		});
	};
	host.addEventListener("paste", onPaste, true);
	return () => {
		alive = false;
		host.removeEventListener("paste", onPaste, true);
	};
}

/** One hidden input, reused, so cancelling the dialog does not leave a trail of elements. */
function pickFiles(doc: Document, onAdd: (files: File[]) => void): void {
	let input = doc.body.querySelector<HTMLInputElement>("input.tdt-file-pick");
	if (!input) {
		input = doc.createElement("input");
		input.type = "file";
		input.multiple = true;
		input.className = "tdt-file-pick";
		doc.body.append(input);
	}
	input.value = "";
	input.onchange = () => {
		const list: File[] = [];
		const picked = input.files;
		if (picked) for (let i = 0; i < picked.length; i++) list.push(picked[i]);
		input.value = "";
		if (list.length) onAdd(list);
	};
	input.click();
}

function openAttachments(anchor: HTMLElement, note: NoteAttach): void {
	const urls: string[] = [];
	const revoke = () => {
		for (const url of urls) URL.revokeObjectURL(url);
		urls.length = 0;
	};
	openPopover(anchor, (ctx) => {
		const render = () => {
			ctx.pop.empty();
			revoke();
			const list = ctx.pop.createDiv({ cls: "tdt-pop-list" });
			popItem(list, {
				icon: "paperclip",
				label: t("note.addFiles"),
				onClick: () => pickFiles(anchor.ownerDocument, (files) => {
					note.add(files);
					render();
				}),
			});
			note.files.forEach((f, i) => {
				const shot = isPreviewableImage(f);
				const row = popItem(list, {
					icon: shot ? undefined : "file",
					label: f.name,
					endIcon: "x",
					lead: shot
						? (el) => {
								el.addClass("is-thumb");
								const url = URL.createObjectURL(f);
								urls.push(url);
								const img = el.createEl("img", { attr: { src: url, alt: "" } });
								img.addEventListener("load", () => ctx.place());
							}
						: undefined,
					onClick: () => {
						note.remove(i);
						render();
					},
				});
				if (shot) row.addClass("is-shot");
				row.setAttr("aria-label", `${f.name}. ${t("note.remove")}`);
				row.querySelector("img")?.addEventListener("error", () => {
					row.removeClass("is-shot");
					const lead = row.querySelector<HTMLElement>(".tdt-pop-item-ico");
					if (!lead) return;
					lead.removeClass("is-thumb");
					lead.empty();
					setIcon(lead, "file");
				});
			});
			const link = titleNoteLink(note.title());
			if (link) ctx.pop.createDiv({ cls: "tdt-pop-hint", text: t("note.append", link) });
			ctx.place();
		};
		render();
	}, { width: 280, onClose: revoke });
}

/** One chip per property. Each picker opens on click; the note switch toggles in place. Does not empty `box` first. */
export function drawTaskProps(box: HTMLElement, host: PropHost): void {
	const d = host.draft;
	const todayS = today();
	const chip = (opts: { icon?: string; lead?: (el: HTMLElement) => void; text: string; empty?: boolean; cls?: string; open: (anchor: HTMLElement) => void; extra?: (el: HTMLElement) => void }) => {
		const b = box.createEl("button", { cls: `tdt-prop${opts.empty ? " is-empty" : ""}${opts.cls ? ` ${opts.cls}` : ""}`, type: "button" });
		const ico = b.createSpan({ cls: "tdt-ico" });
		if (opts.lead) opts.lead(ico);
		else if (opts.icon) setIcon(ico, opts.icon);
		b.createSpan({ cls: "tdt-prop-text", text: opts.text });
		opts.extra?.(b);
		b.addEventListener("click", () => opts.open(b));
	};

	const dateText = d.date ? `${dateLabel(d.date, todayS)}${d.time ? ` · ${d.time}` : ""}` : t("task.date");
	chip({
		icon: "calendar",
		text: dateText,
		empty: !d.date,
		cls: d.date ? `tdt-date ${dateClass(d.date, todayS)}` : "",
		open: (a) => openDatePicker(host, a),
		extra: (b) => {
			if (d.recurrence.trim()) setIcon(b.createSpan({ cls: "tdt-ico tdt-prop-repeat", attr: { title: d.recurrence } }), "repeat");
		},
	});
	if (!d.recurrence.trim()) {
		chip({
			icon: "target",
			text: d.deadline ? dateLabel(d.deadline, todayS) : t("task.deadline"),
			empty: !d.deadline,
			cls: d.deadline ? `tdt-date ${dateClass(d.deadline, todayS)}` : "",
			open: (a) => openDeadlinePicker(host, a),
		});
	}
	const reminderText = d.reminders.length ? remindersText(d.reminders) : t("task.reminders");
	chip({
		icon: "bell",
		text: reminderText,
		empty: !d.reminders.length,
		open: (a) => openReminderPicker(host, a),
	});
	chip({
		icon: "flag",
		text: d.priority === 4 ? t("task.priority") : `P${d.priority}`,
		empty: d.priority === 4,
		cls: `tdt-prop-flag p${d.priority}`,
		open: (a) => openPriorityPicker(host, a),
	});
	const members = host.plugin.index.members;
	if (members.length || d.assignee) {
		const member = d.assignee ? host.plugin.index.memberByName(d.assignee) : undefined;
		chip({
			icon: "user",
			lead: d.assignee ? (el) => void avatarCircle(el, host.plugin, d.assignee, { small: true }) : undefined,
			text: d.assignee ? (member?.name ?? d.assignee) : t("layout.assignee"),
			empty: !d.assignee,
			open: (a) =>
				openAssigneePicker(host.plugin, a, d.assignee, (v) => {
					d.assignee = v;
					host.onChange();
				}),
		});
	}
	chip({
		icon: d.project ? "folder" : "inbox",
		text: d.project || t("task.inbox"),
		open: (a) => openProjectPicker(host, a),
	});
	const goals = host.plugin.index.goals;
	if (goals.length || d.goal) {
		chip({
			icon: "compass",
			text: d.goal || t("task.goal"),
			empty: !d.goal,
			open: (a) => openGoalPicker(host, a),
		});
	}
	if (d.parent !== undefined && host.onPickParent) {
		chip({
			icon: "corner-down-right",
			text: d.parent || t("task.parent"),
			empty: !d.parent,
			open: host.onPickParent,
		});
	}
	const labels = parseLabels(d.labels);
	chip({
		icon: "tag",
		text: labels.length ? labels.map((l) => `#${l}`).join(" ") : t("task.labels"),
		empty: !labels.length,
		open: (a) => openLabelsPicker(host, a),
	});
	if (host.note) {
		const note = host.note;
		const count = note.files.length;
		const linked = !!titleNoteLink(note.title());
		const text = count > 1 ? t("note.files", count) : count === 1 ? t("note.file") : t("note.attach");
		chip({
			icon: "paperclip",
			text,
			empty: count === 0,
			open: (a) => openAttachments(a, note),
		});
		// A linked title already has its note; files are appended there. The switch is only for a new note.
		if (!linked) {
			chip({
				icon: "file-text",
				text: t("note.create"),
				cls: `tdt-note-switch${note.makeNote ? " is-on" : ""}`,
				open: () => note.toggleNote(),
				extra: (b) => {
					b.setAttr("role", "switch");
					b.setAttr("aria-checked", String(note.makeNote));
					b.createSpan({ cls: "tdt-switch", attr: { "aria-hidden": "true" } });
				},
			});
		}
	}
}
