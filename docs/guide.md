[Español](guide.es.md) · [Deutsch](guide.de.md) · [Français](guide.fr.md) · [Português (Brasil)](guide.pt-BR.md)

# Obdoist guide

How every part of Obdoist works, in detail. For what it is and how to install it, see the [README](../README.md).

## Contents

- [Requirements](#requirements)
- [Where tasks live](#where-tasks-live)
- [Sidebar](#sidebar)
- [Layouts](#layouts)
- [Calendar sync (Obdoist Pro)](#calendar-sync-obdoist-pro)
- [Task syntax](#task-syntax)
- [Adding a task](#adding-a-task)
- [When a task outgrows the line](#when-a-task-outgrows-the-line)
- [Members and assignees](#members-and-assignees)
- [Editing several tasks at once](#editing-several-tasks-at-once)
- [Undo](#undo)
- [Habits](#habits)
- [Goals](#goals)
- [Archiving projects](#archiving-projects)
- [Reordering the sidebar](#reordering-the-sidebar)
- [Project colours](#project-colours)
- [Sub-projects](#sub-projects)
- [Sections](#sections)
- [Labels](#labels)
- [Custom filters](#custom-filters)
- [AI clients](#ai-clients)
- [Network and privacy](#network-and-privacy)
- [Funding note](#funding-note)
- [Development](#development)

## Requirements

Obsidian 1.11.4 or later, on desktop and on mobile. The layout adapts to narrow panes and phones, with touch gestures, and every feature works the same on both except AI access, which is desktop only. **Settings → Language** follows the system language, or you can choose one.

Commands: **Open tasks**, **Open tasks: Inbox**, **Open tasks: Today**, **Open tasks: Upcoming**, **Open tasks: Overview**, **Open tasks: Goals**, **Open tasks: Habits**, **Open tasks: Filters & Labels**, **Open tasks: Members**, **Open tasks: Completed**, **Quick add task**, **Undo the last change**. In a note, with the cursor on a task (or on a line under it): **Complete or reopen the task at the cursor**, **Schedule the task at the cursor for today**, **Schedule the task at the cursor for tomorrow**, **Open the task at the cursor**, **Skip this occurrence of the task at the cursor**. AI access, described below, is part of the desktop app.

## Where tasks live

Obdoist reads one folder: the shared parent of the inbox file and the projects, members, habits and notes folders. With the defaults that folder is `Obdoist`.

```text
Obdoist/
  inbox.md
  projects/
  members/
  habits/
  notes/
    files/
  goals/
```

`inbox.md` is where new tasks go (**Settings → Inbox file**). Each note in `projects` is a project, each note in `members` is a person, each note in `habits` is the log of one recurring task, `notes` is where a task's own note is created, and `goals` holds the objective notes. Attached files go in `notes/files`.

The inbox file is read even when it sits outside that folder. If the configured paths do not share a parent, only the inbox file and those folders are read. **Settings → Excluded folders** is a comma-separated list of paths to skip.

## Sidebar

**Search**, **Inbox**, **Today**, **Upcoming**, **Overview**, **Goals**, **Habits**, **Filters & Labels**, **Members** and **Completed**, then **My Projects**. Pin a filter or a label and it appears under **Pinned**, with a count of open tasks.

**Search** opens a window over whatever you are doing (also the **Search tasks** command, to which you can give a hotkey) and matches a task's title, labels, description, project and goal, open tasks first. Several words find the tasks that have all of them, wherever each one is, and `#name` finds a label. Arrows move, Enter opens the task and Cmd/Ctrl+Enter opens its note. Each task view has a field of its own, and so do **Habits**, **Filters & Labels**, **Members** and **Goals**, to narrow what they list. **Completed** lists finished tasks. Archived projects stay under **Filters & Labels**.

**Overview** opens with **What to do now**: up to five tasks, each with its reason (a deadline missed or due today, blocking a near deadline, overdue, priority 1, planned for today). Complete them there, or **Reschedule** what is overdue. Below, it draws open work as overdue, today, the rest of the next 7 days, later and no date, with the share that is priority 1. Alerts call out an inbox that has been sitting, tasks that should have started, and tasks blocking a deadline that is close. **Project health** lists each project, and its sections, by risk. The **graph** draws projects, goals, people and open tasks, with labels as a toggle: click a node to open it, drag to move, Ctrl + wheel to zoom, and the frame can go full screen. **Team load** is the week's work per person. **Does the week fit** is each day's load, with your subscribed calendars in grey, times that overlap, and deadlines that fall this week. Set **Settings → Hours a day for tasks** to draw your limit and see by how much a day goes past it; tasks with no `⏱️` are counted apart. Click a day, or any figure, to see its tasks. **Pace, 30 days** is a sparkline of completions, the current streak, what was added against what was finished, this week against the previous one, and how often work was finished on time. **Housekeeping** appears when too many open tasks are priority 1, some sit outside projects and the inbox, a parent is half done, a label has overdue tasks, or a repeating task is overdue. **This week's goals** shows which active goals the dated work points at, how far along each one is and whether it is on pace. The button at the top of the page chooses which blocks to show.

Responsive: the sidebar becomes a drawer on narrow panes and phones. On a phone, swiping right over the content opens that drawer instead of Obsidian's side panel (swiping left closes it; turn it off in **Settings → Swipe to open the menu**). **Settings → Sidebar color** tints that sidebar with the accent, or matches the content background, or Obsidian's own sidebar. **Settings → Checkbox shape** draws the complete button as a circle or a rounded square. Drag the edge of the sidebar to change its width, and double-click that edge to reset it; the width is kept on each device.

## Layouts

List, Board, Calendar and **Gantt**, from the **Layout** menu. **Group** by date, project, priority, label, assignee or goal, and **sort** by priority, date, creation date (`➕`), name or **Manual**. Tasks that tie on the main key are ordered by date, time and then creation date. The same menu can narrow the view to one priority, one label or one assignee (**Me**, **Me and unassigned**, **Unassigned**, or one member). **Hide blocked** leaves out tasks waiting on a dependency. In the list, each group heading (with the section description, if any) stays pinned at the top while its tasks scroll.

![A project in list layout, grouped by section](screenshots/layout-list.webp)

**Reordering (list):** drag a task onto the middle of another to make it a sub-task, or onto its top/bottom edge to place it before/after (same note; it takes that row's level). On touch, long-press a row to pick it up. Reordering switches **Layout → Sort** to **Manual**, which shows the tasks in the order of the lines in the notes.

**Board.** Columns follow the grouping. In a project that has sections and no grouping of its own, the columns are the sections. With the mouse, drag a card onto a column to give it that date, priority, project, assignee or section. A label column adds that label. Each column's title and description stay pinned while its cards scroll.

![A project in board layout, one column per section](screenshots/layout-board.webp)

**Calendar.** Year, month, week, 3 days or day. The year shows twelve small months, each day shaded by how much is on it, and a click opens that day in the month view. In the week, 3-day and day views, a task with `⏰` sits at that time, and one without is all day. Those timed views shade **Settings → Rest hours** (the window can cross midnight; **Shade rest hours** turns the shading off). All-day tasks fold after **Settings → All-day tasks**, and the rest open with +N, unless **Expanded by default** is on. In those timed views, a horizontal two-finger swipe (or a sideways wheel) slides through the days as you drag, one day at a time, like the Calendar app on macOS, and lands on a whole day when you let go; the arrows still move by a whole week or 3 days. On a touch screen a finger does the same, and a flick carries on to the next day; a grid wider than the pane (a week on a phone) first scrolls sideways under the finger, and once it reaches its edge the swipe goes on through the days.

![A project in the month calendar](screenshots/layout-calendar.webp)

![A project in the week calendar, with timed tasks](screenshots/layout-calendar-week.webp)

**Moving to a project:** drag a task (or a selection) from the list, board or calendar onto a project or **Inbox** in the sidebar. On a phone the sidebar is hidden while you drag, so use the task menu.

**Overdue tasks.** The **Overdue** group has a **Reschedule** button that gives all of its tasks a new date in one undo step. In the calendar they sit in a tray above the days: drag one onto a day, or onto an hour to timebox it (long-press on touch).

**Subscribed calendars (read only).** **Settings → Calendars** takes the ICS link of a Google, Outlook, Apple or any other calendar. Each calendar has a colour from the same palette, or a custom one. Its events appear in the Calendar view under your tasks: translucent blocks in the week, 3-day and day views, muted chips in the month, and a list in the agenda of the selected day. Click one for its detail. Nothing is written back and nothing goes through a server: Obdoist downloads the link directly, at most every 15 minutes while Obsidian is open, and keeps the last copy if the link goes down. Recurring events, exceptions, deleted occurrences and time zones are expanded for the days on screen. The link is a secret, since anyone who has it can read that calendar. It is kept in Obsidian's secret storage on this device when Obsidian offers one (1.11.4 and later), and in this plugin's `data.json` otherwise; a vault synced to another device asks for the link again. The downloaded copy is stored in `ics-cache.json` in the plugin folder. In Google Calendar the link is **Settings → your calendar → Secret address in iCal format**; in Outlook, **Settings → Calendar → Shared calendars → Publish a calendar** (some work accounts block publishing); in Apple Calendar, share the calendar publicly and copy the `webcal` link.

**Gantt:** one row per task. The bar runs from the earliest of `🛫` start / `⏳` date to the latest of `⏳` date / `📅` deadline, so a task with only a date is a one-day bar and one with a date and a deadline spans between them, with a target at the deadline end and a diamond on the date. Drag a bar to move all its dates, drag its left edge to set `🛫` or its right edge to set `📅`, click it to open the task. A repeating task has no deadline, so its bar does not run out to `📅` and it has no right edge. Dependencies (`⛔` / `🆔`) are drawn as arrows from the blocking task to the blocked one. Tasks without dates are listed at the bottom: click their row to give them a date. Zoom by days, weeks or months.

![A project in the Gantt layout, with dependency arrows](screenshots/layout-gantt.webp)

## Calendar sync (Obdoist Pro)

> Obdoist Pro is not open yet. Until it is, **Settings → Obdoist Connect** shows “Coming soon”.

Connect Google Calendar or Outlook on your account page at `connect.obdoist.com`, then turn on **Settings → Calendar sync**. Tasks that have a date and pass the filter you choose (or every one) appear as events in a calendar that the server creates in your account for each vault, named like **Obdoist · Work**. With a time (`⏰`) the event is at that time; without one it takes the whole day. Obdoist reads and changes only those calendars, never the others. The events cover a week back to 90 days ahead, at most 300.

- **Out.** Each synced task gets a `🆔` (the only new write in your notes), so its event follows it through a rename or a move to another note. The event takes the task's title, or a generic block if you prefer; the length is `⏱️`, or the default you set; `🔔` reminders become the event's reminders (Google keeps five per event and Outlook one, the nearest; the rest stay with Obdoist, and so do all those of a task with no time). The event has the colour of the task's priority and a link that opens the task in Obsidian. A done task stays, with ☑️ before its title; a cancelled one leaves. Turning the switch off removes the events.
- **Repeating tasks.** The date the task is on is an event of its own, and the dates after it are a repeating event. Complete the task and both move on. A task that repeats `when done` has no repeating event, because its next date is not known yet.
- **Back.** Move, resize or rename an event, change its reminders, or make it all-day, in the calendar app and the task follows (`⏳`/`📅`, `⏰`, `⏱️`, `🔔`, title) the next time Obsidian is open, as one **Undo** step, with a notice that says how many tasks changed. If you changed the same task in the vault meanwhile, the vault wins and the next upload puts the event back. To complete a task, put ☑️ (or ✅) before the event's title; take it off to reopen it. A completed date of a repeating task cannot be reopened from the calendar. Delete the event and the task does not change: it stays off the calendar until you change its date or time. Events you create by hand in an Obdoist calendar are ignored.
- **Several devices.** You can have the vault open on a computer and a phone at once. Each calendar change goes to one of them, and after opening, Obdoist waits for Obsidian Sync to finish (ten minutes at most) before it sends anything. Turn on syncing of community plugin settings in Obsidian Sync: without it each device counts as another vault and you get two calendars. With another sync tool Obdoist cannot tell when it has finished and only waits 20 seconds.
- **Limits of a repeating event.** Change the hour or the title of the whole event and the task follows. In Google, ☑️ on a single date that is due completes the task; in Outlook, mark the event of the current date. Any other edit of a single date, of “this and following”, or of the repeat itself does not reach the task.
- **Reminders.** A task with `🔔` can alert you from the calendar, from Obdoist, or both. **Reminders of synced tasks** chooses: calendar and Obdoist, calendar only (Obdoist and the email stay quiet about those tasks while the connection works), or Obdoist only (the event carries none).
- **Privacy.** For synced tasks the server holds the title you chose until it is written to the calendar, a title you change on the calendar until the plugin takes it, and the start, length, reminders, priority, repeat and whether it is done, plus an encrypted token to reach the calendars. The link in the event carries the vault's name and a code for the task, not its title. Outlook also asks for permission to change mailbox settings: Obdoist uses it only to give its three priority categories a colour. If you connected Outlook before, reconnect it to see the colours. Disconnecting revokes it. See the Connect README.
- **Sharing a vault.** The sign-in token is kept in Obsidian's secret storage on each device, never in `data.json`, so each person signs in with their own account. Someone you invite needs no subscription (one covers up to 10 people): they receive assignment notices and can send them to you and to the other members who accepted. Give your own member note the address of your account as its `email`: that is how members reach you and how the plugin knows who "Me" is on your device.

## Task syntax

| Token                                                | Meaning                                                                            | Defined by                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `⏳`                                                 | **date**: when you plan to do the task (what Today, Upcoming and the calendar use) | Tasks (scheduled)                                                    |
| `📅`                                                 | **deadline**: the date it must be done by, shown as a separate chip                | Tasks (due)                                                          |
| `🛫` `✅` `❌` `➕`                                  | start, done, cancelled, created date                                               | Tasks                                                                |
| `🔺` `⏫` `🔼` `🔽` `⏬`                             | priority (P1, P2, P3, P4, P4)                                                      | Tasks                                                                |
| `🔁`                                                 | recurrence (`every day`, `every 2 weeks`, `every monday`…)                         | Tasks                                                                |
| `🆔` `⛔`                                            | task id, blocked by                                                                | Tasks                                                                |
| `🏁`                                                 | on completion                                                                      | Tasks (preserved, not interpreted)                                   |
| `⏰ 19:20`                                           | time of day                                                                        | Obdoist (not in Tasks)                                           |
| `⏱️ 1h30m`                                           | planned duration                                                                   | Obdoist (not in Tasks)                                           |
| `🔔 1d,30m`                                          | reminders: how long before the task's date and time to notify (`0m` is at that time) | Obdoist (not in Tasks)                                            |
| `👤 [[Ana López]]`                                   | assignee: a member note                                                            | Obdoist (not in Tasks)                                               |
| `🧭 [[OBJ-03 - Health routine]]`                     | the goal this task or habit is aligned to (one per line) | Obdoist (not in Tasks)                                               |
| `🎯 3`                                               | times per week or month, with `🔁 every week` / `🔁 every month` (a flexible habit) | Obdoist (not in Tasks)                                               |
| `^hb-3f9a2c`                                         | block id that ties a recurring task to its habit log                               | Obdoist (an ordinary Obsidian block id)                              |
| `- > text`                                           | description, as an indented child line                                             | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: text`                  | comment, as an indented child line                                                 | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: 👤 [[Ana López]] text` | comment signed by a member                                                         | Obdoist |

`🔽` and `⏬` are both P4, which is also the priority of a task with no priority mark. Filters call it `p4`.

A task that has been started is written `- [/] …` (the "In progress" status of Tasks). Mark it from a task's **⋯** menu (**Start** / **Stop**, also in the bulk bar) and its circle shows half filled; completing it works as usual. A parent is shown the same way as soon as any sub-task under it is completed (and so is every task above that one); the line stays `- [ ]` until you start or complete it. To see only started tasks, turn on **In progress only** in a view's **Layout** menu, or use `in progress` in a custom filter (for example `in progress & p1`).

**Cancel** (the same menu, and the bulk bar) writes `- [-] … ❌` with today's date. The task leaves the open list, and **Show cancelled (n)** under it brings those tasks back, the same way **Show completed** does for finished ones. In **Today** that link shows the ones cancelled today. **Restore**, or the circle, brings one back to `- [ ]`. Cancelling does not move a recurring task to its next date (use **Skip this time** for that), and its sub-tasks stay as they are.

Obdoist follows Todoist here: the **date** is `⏳` and the **deadline** is `📅`. A task that only has `📅` (older notes, other tools) still works: that date is used as its date until you edit it, and then it is moved to `⏳`. A repeating task has a date and no deadline. Choosing a repeat hides the deadline and, the next time the line is written, drops `📅` when a `⏳` date is already there. A repeating task that only has `📅` still uses that as its date.

`⏰`, `⏱️`, `👤` and `🔔` are not Tasks fields. The Tasks plugin reads fields from the end of the line and stops at text it does not know, so Obdoist always writes them right after the title and the standard fields after them: `- [ ] Call Ana ⏰ 12:30 ⏱️ 30m 🔔 30m ⏫ ➕ 2026-11-10 📅 2026-11-11`. Unknown tokens are never removed. A piece inside `🔔` that is not a relative offset (a future absolute time) is kept when the reminders are edited.

**Settings → Reminders on new tasks** writes the chosen offsets on every task Obdoist creates that has a date; a task with no date gets none. Quick add shows them on the chip, so that one task can drop them. Empty adds nothing. With no time on the task, a reminder uses **Reminder time** (09:00 unless you change it). While Obsidian is open, a due reminder shows a notice and a system notification, including ones missed in the last 12 hours.

## Adding a task

![Quick add reading the date, priority, label, project and sub-task out of the typed text](screenshots/add-task.webp)

Quick add reads these tokens out of what you type:

| Typed                                | Sets                                                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `p1` … `p4`                          | priority. `p4` is the lowest, the same as no priority mark                                                     |
| `#work`                              | a label. It stays in the title                                                                                  |
| `@project`                           | the project                                                                                                     |
| `+ana`                               | the assignee. A name that is not a member stays in the title                                                    |
| `~goal`                              | the goal. `~salud` matches a goal note by a word or a prefix; an unknown name stays in the title               |
| `/parent`                            | a sub-task of that task. The last `/` wins. With `@project` on the line, only a task in that project matches    |
| `tomorrow 5pm`, `next tuesday 11:30`, `every monday` | the date, the time and the recurrence. Those words leave the name                                      |

A project, a member and a parent match by prefix (`@web` finds Web launch, `+ana` finds Ana López). Quote a name that contains spaces: `@"Web launch"`, `/"Design the API"`. `+` is a single word. `@5pm` and `@17:00` stay times unless a project is called exactly that.

**Keep in the name**, under the field, puts the date phrase back; the date and the time stay. Editing a task keeps every word. Rewriting the name reads it again, and the date, time and repeat chips follow what it says. A chip you change by hand holds until the next rewrite.

**Sub-tasks and dependencies, before you add it.** Next to the chips, quick add has **Sub-task**, **Blocked by** and **Blocks**. Type a sub-task and press Enter to add it (Enter again for the next one; Ctrl/Cmd+Enter adds the task). **Blocked by** picks open tasks that must be completed first; **Blocks** picks open tasks that must wait for the new one. Nothing is written until **Add task**: the sub-tasks go under the new task, and Obdoist gives the tasks involved a `🆔` when they have none and writes the `⛔` links. A pair that would wait on each other, directly or through other tasks, is refused.

## When a task outgrows the line

A task is a line. A paragraph of context fits under it as a description (`- >`) or a comment. Some tasks outgrow that: a brief, a spec, a page of notes you want to link, embed and find on their own. That content is a note. Keep the dates, the priority and the assignee on the line, and point the title at the note:

```markdown
- [ ] [[Design meeting notes]] ⏫ ➕ 2026-11-10 ⏳ 2026-11-12
```

The wikilink is an ordinary Obsidian link. Click it to open the note, hover it to preview it. In a task row the title also renders a markdown link, inline code, **bold**, *italic*, ==highlight== and ~~strike~~. They nest, so `==**bold**==`, `~~*italic*~~` and `==🔴***text***==` keep every style. The task dialog shows that same formatting on the title; click the title to edit the markers. A colored highlight keeps its color: `==🔴urgent==` is red, and the same for orange, yellow, green, blue and purple, circle or square. The emoji is not shown. The task dialog shows **Open note** whenever the title contains a wikilink, whether the link is the whole title or sits next to other words (`Review the brief [[Design meeting notes]]`). Checking the box completes the task; the note stays where it is.

![The task dialog, with sub-tasks and comments](screenshots/task-detail.webp)

From the task dialog or quick add, **Attach** queues files. **Create note**, the switch beside it, makes a note even when there are none. The switch stays hidden when the title already links a note. On save, Obdoist creates the note in the notes folder (`Obdoist/notes` by default; **Settings → Notes folder**) when the title is not already a wikilink, turns the title into that link, and appends the files at the end. The files live in `files` inside that folder (`![[Obdoist/notes/files/photo.png]]`). If the title already links a note, the files are added to that note wherever it is. Cancelling the dialog writes nothing. Deleting a task asks whether to trash its note too. When the deletion covers several different notes, each one can be kept or trashed on its own. A file is removed only when no other note links it.

## Members and assignees

A **member** is a note in the members folder (default `Obdoist/members`; the note name is the name; optional frontmatter `email`, `color`, `avatar`; **Settings → Member email property** names another property if you keep the address elsewhere). Assign a task with `👤 [[Member]]`, from the task dialog, the row menu, or quick add. Tasks show the member's avatar, comments can be signed by a member, and **Layout** can filter and group by assignee.

`avatar` is a wikilink or vault path to an image (`[[avatars/ana.jpg]]`), or an `https://` URL. Without one, the avatar is the member's initials on their colour. A missing image falls back to the initials.

The **Members** page in the sidebar manages them without opening the notes. **+** creates a member; click one to edit its **name**, **colour** and **avatar** (upload one from your device, paste an image, pick one from the vault, or paste an `https://` URL), with a live preview. The colour picker is the shared palette; **Automatic** keeps a colour derived from the name. An uploaded or pasted image is copied to `files` inside the members folder.

Changing the name **renames the note** too, so with Obsidian's "Automatically update internal links" on, every `👤 [[Name]]` follows. If that option is off, Obdoist warns you first. Other frontmatter (`email`, `role`...) and the note's text are never touched. "Me", any saved Layout assignee filter and the `assigned: "Name"` in custom filters follow a rename, in the same undo step. A part of a name (`assigned: ana`) follows only when it picked that member alone and would stop matching; with other members it also took, it stays as you wrote it.

The **⋯** menu sets or clears **Me**, opens the note, and deletes the member. The note goes to the trash, and the confirmation says how many tasks and comments mention them. Those keep the name, without a link.

In **Settings → Me** type your name: if no member has it, Obdoist creates your member note. "Me" signs your comments by default and powers **Assigned to me**, the Layout option **Me** and the query `assigned: me`. Signed in to Obdoist Connect, "Me" is instead the member note whose email is your account's, on that device only, so two people on a shared vault are each their own "Me".

## Editing several tasks at once

Hold **Cmd/Ctrl** and click a task to select it, or **Shift**-click to select the range from the last one you clicked. On touch (or with the mouse) use the **Select** button in the header, or **Select** in a task's **⋯** menu: the circles turn into selection boxes and a bar appears at the bottom with **Select all**, **Complete / Reopen**, **Date**, **Priority**, **Labels**, **Assignee**, **Project** and **Delete**. Right-clicking a selected task opens the same actions as a menu. **Esc** (or ✕) leaves the selection.

Completing skips tasks blocked by an unfinished dependency, and says how many it skipped. Labels show a box per label: checked when every selected task has it, a dash when only some do. Moving or deleting a task takes its sub-tasks along, so a sub-task selected together with its parent is not touched twice. Works in the list, board and calendar agenda; changes are written one task after another and the whole batch is one step for **Undo**.

## Undo

Every change made through the plugin (completing, editing, moving or deleting a task, bulk edits, adding a task, projects, sections, members) shows a toast with an **Undo** button for a few seconds. The command **Undo the last change** goes back further, one action at a time (the last 30 are kept while Obsidian is open). Undo puts the affected notes back as they were, but only if none of them has changed since the action: if you or a sync edited one in the meantime, nothing is touched and you are told why. Edits you make directly in the notes are not part of this history.

## Habits

Every recurring task (`🔁`) is a habit. The first time you complete one, Obdoist gives the line a block id (`^hb-3f9a2c`, copied to every occurrence) and starts a log note for it in the habits folder (`Obdoist/habits` by default; see **Settings → Habits folder**, leave it empty to switch the log off). The task stays a line; the log holds one line per day:

```markdown
---
obdoist: habit
title: "Meditar"
schedule:
  - "2026-11-10 every day"
---
- 2026-11-14 ✅
- 2026-11-13 ⏭
```

`✅` is done and `⏭` is skipped on purpose; a day the schedule asked for with no line is a miss. Completing a task adds today, reopening it takes that day back, and **Skip this time** (task menu) moves a recurring task to its next date and logs the skipped day. The schedule is kept with the day it started to apply, so changing `every day` to `every weekday` does not rewrite the past. The first log also counts the earlier completions of the same recurring task in the same note. Renaming the task does not split its history: the block id is the identity. Logs are plain notes, so you can edit them by hand or query them from other tools. Undo covers the task and its log in one step. **Open habit** (task menu, the **⋯** menu of the detail window, or the command **Open the habit of the task at the cursor**) jumps from a recurring task to its habit page. A task never completed or skipped gets its habit then: the `^hb-` id and an empty log. Deleting a recurring task asks whether to delete its habit too (checked by default, kept if another open occurrence still uses it). If you delete the task by hand, or remove its `🔁`, the habit stays with its history and its page shows a notice with a **Delete habit** button.

**Flexible habits.** `🔁 every week` plus `🎯 3` (open **Flexible goal** in the repeat menu, or **Custom…**, and set the count — or type `3`) means "three times per week" (or per month, from 1 up to one check a day). Each check logs today and the row shows `2/3`; when the target is met the task completes and moves to the start of the next week or month. Checking again the same day takes it back. Weeks start on the day set in **Settings**.

The **Habits** page starts with **Today**: the habits due today or before, how many are done, and a circle on each that does the same as completing its task (press it again to take it back). The other habits follow, then the ones that ended or have no task. Each row shows its rule, a count such as `2/3 this week` for a flexible habit, the streak, the 30-day completion rate and the recent weeks. Open a habit for its 12-month history, completion over 30 days (compared with the 30 before), 90 days and 12 months, a pattern by day of the week and a trend by week, or by month for a habit counted by the month. Choose a day in the history to mark it **Done**, **Skipped** or **Empty**, which is how you fill in a day you forgot; the arrows in that menu, or on the keyboard, move between days. A day before today changes only the log.

A day counts as met when the habit is done before the next time it is asked for: a Monday habit done on Tuesday is met, and Monday is drawn as *done on another day*. Done again before the next time, it meets that one early. `when done` counts from the last time it was done. A streak counts days, times, or the weeks or months of a flexible habit, and starts again when a habit changes from one to another; skipped days do not break it, skips lower what a flexible week or month asks for, and one that was only partly covered by the habit is not a miss. A habit that points at a goal shows that goal on the row; completing it does not change the goal's progress.

![The Habits page, with the recent days of each habit](screenshots/habits.webp)

![A habit with its 12-month heatmap, completion rates and weekly trend](screenshots/habit-detail.webp)

## Goals

A goal is a note, not a project. The project is where the line lives; the goal is what it is for. One task has at most one goal, and having none is fine.

Goal notes live in `Obdoist/goals` (**Settings → Goals folder** can point somewhere else). Obdoist reads that folder recursively and keeps the notes whose frontmatter says `type: goal`, or that carry the `goal` tag. It reads `status` (`active`, `paused`, `completed`, `abandoned`), `area`, `why`, `assignee`, `horizon`, `start`, `end` and `focus` (`true`). Checkboxes inside a goal note stay in the note; they are not tasks.

The link is written on the line, the same way an assignee is, and it can sit next to a flexible-habit count:

```markdown
- [ ] [[Kettlebell]] #health 🧭 [[OBJ-03 - Health routine]] 🎯 3 🔁 every week
```

The line is the source of truth. A habit log copies `goal:` into its frontmatter the way it copies `project:`.

**+** on the Goals page creates a goal in that folder. The dialog edits the name, status, assignee, area, why, horizon, dates, focus and cover. **Area** suggests the areas other goals and area notes already use as you type (or all of them when the field is empty); a name that is not on the list is created as you wrote it. **Horizon** is a list (month, quarter, half year, year): picking one fills **End** from **Start** (a quarter from 1 Sept ends on 30 Nov) when End is empty or was filled that way, and a date you typed is left alone. A new goal has no horizon and no dates until you set them, and picking **No horizon** takes back the dates a horizon filled in. **Assignee** is one member, as on a task: it is saved as `assignee: "[[Ana López]]"` and shows as an avatar on the card, the goal page and the Gantt. Layout can group goals by horizon. The cover is the frontmatter key `cover`: a wikilink to a vault image, or an `https://` URL. It shows on the card and on the goal page. Drag the cover preview in the dialog to choose which part of the image shows; the choice is saved as `cover-position` (for example `"30% 70%"`) and used on the card and the goal page, and a different image starts centred again. The long text lives in the markdown note. Renaming a goal rewrites `🧭 [[…]]` on task lines and `goal:` on habit logs. An uploaded or pasted cover is copied to `files` inside the goals folder.

**Goals** in the sidebar shows the **In focus** goals first (up to three, flagged `focus: true`; with a focus set, the other active goals step back), then the rest grouped by area. Paused ones are dimmed. Completed and abandoned ones stay in a closed block. Open a goal for its tasks, with **Add task** at the end of the list (it creates the line in the project you pick, already linked) and **Link existing** beside it. That search lists tasks that are not already on this goal, open ones with no goal first; click one to write `🧭` on its line, and the popover stays open so several can be linked. Its habits follow, with the streak and the 30-day rate. The two icons at the top right of a goal's page open the note in Obsidian (the markdown) and edit the goal.

![The Goals page: goals in focus, with progress bars, and paused goals](screenshots/goals.webp)

The Goals page shows its cards in a grid: one column on a portrait phone, two or three in landscape or in a wide pane. The **Layout** button (top right, as in the task views) groups them by area, status, horizon or assignee, or not at all, sorts by name, end date, start date or progress in either direction (or **Manual**: each card then has a grip to drag it next to another card of the same section, and the order is remembered, also in the Gantt), sets the number of columns (or leaves it automatic), and filters to one area or one assignee (**Me** and **Unassigned** included). The choice is remembered. The first button of the menu switches **Cards** to **Gantt**: each goal becomes a bar from its `start` to its `end` (a goal with one date is a one-day bar, one with none is listed under *No date*), the filled part of the bar is its progress, and a bar past its end that is not done turns red. The timeline takes the same group, sort and filters, has day, week and month scales and a **Today** button, and you can drag a bar to move the goal or drag an edge to change `start` or `end` in the note. Click a bar or a name to open the goal. Grouped by status, every goal is listed under Active, Paused, Completed or Abandoned; otherwise the goals are the active ones. Paused, completed and abandoned goals are hidden; **Show paused (N)**, **Show completed (N)** and **Show abandoned (N)** under the goals (in the cards and in the Gantt) list them, each in its own section, and **Hide** puts them away again. The choice is remembered.

**Key results** are listed on the goal's page: tick one, click it to reword it, drag its checkbox to change the order, remove it, or press **Add key result** at the bottom and type a new one. They are kept as checkboxes under a `## Key results` heading in the note, so you can also edit them there. The **ⓘ** button next to the title of the Goals and Habits pages, and next to *Key results* on a goal's page, opens a short explanation of how key results, tasks and habits differ.

![A goal page with its cover, key results and linked tasks](screenshots/goal-detail.webp)

The key results are the headline of the goal (the thickest bar, with a bolder percentage beside it). Under it, as two thin bars, each goal shows two more measures when it has something to count: **Tasks** (done out of all the goal's tasks, leaving out habits and cancelled ones) and **Habits** (the average 30-day completion rate of its habits). A third, **Time**, shows how much of the time between `start` and `end` has gone by and how much is left (active goals with both dates). Under a month it counts days; from a month on it says months and days (`3 months and 12 days left`), and from a year years and months. When the card is too narrow for that, it falls back to the number of days. A small tick on the key results bar marks the same point, so a fill that stops short of the tick is behind the calendar. The fill takes the colour of that gap: green within 10 points of the calendar or ahead, orange up to 25 points behind, and red beyond that or once the end date has passed unfinished. Tasks and habits use the same colours against the same point, and so does the Gantt fill; the time bar stays grey. Only the key results are *progress* as the Layout sorts it and as the Gantt fills its bars.

**Progress** is the share of key results done: the checkboxes under that heading (`[x]` done, `[-]` dropped and not counted). An open one that ends in `(3/5)` counts as three fifths. Tasks never move it. A goal with no key results shows no percentage, and its habits' 30-day rate stands in.

**Decisions.** An active goal that ends within 30 days (or already has) shows when. If it is also under 60% done, or past its end, the card says so and offers **Pause** and **Let go**. A goal is *quiet* when it has no task dated within 21 days, none finished in that time and no entry in its `## Review log` (`- **2026-11-12:** …`) in the last 45 days; it gets the same two buttons.

**Areas.** A note in the goals folder with `type: area` and a `direction:` line shows that line under the area's name. The note's name is the area unless it sets `area:`.

The same chip is on the row, in the task dialog, in quick add (`~`) and in the bulk bar. **Group** by goal, and filter with `goal`, `!goal`, or `goal:`. **Overview** adds a strip for the current week: each active goal, the dated tasks and habits that point at it, then the dated tasks that point at none. An active goal with nothing this week is the hint. Checking a habit does not move `progreso`.

## Archiving projects

A project is a note in the projects folder (create one with the **+** next to **My Projects**, or just add a note there). Set `status: done` or `status: archived` in its frontmatter (or use the archive button in the project's header) and it leaves the sidebar, and its tasks stop appearing in Today, Upcoming, labels and filters. Nothing is deleted: the project stays reachable under **Filters & Labels → Archived projects**, from search and from **Completed**. Remove the property (or press **Restore**) to bring it back. Other values such as `wip` or `todo` are ignored.

## Reordering the sidebar

Projects, and the filters and labels pinned to the sidebar, start in alphabetical order. Drag a row with the mouse to put it before or after another one, or open its **⋯** menu (a long press on touch) and choose **Move up** / **Move down**. Projects only move among their siblings: to change a project's parent use **Move to…**. Saved filters can also be moved from **Filters & Labels → Custom filters**. The order is remembered on each device; anything you have not moved yet follows alphabetically.

## Project colours

Open a project's **⋯** menu in the sidebar and choose **Edit**. The dialog changes the name and the description, and under those **Color** uses the same picker as a custom filter: the accent, red, orange, blue and gray, plus berry, yellow, olive, green, mint, teal, sky, blue, violet, grape, pink and taupe. **Custom color** picks any colour. A custom colour is saved and shown as **My colors** in every colour picker (projects, labels, filters, members and calendars); right-click one to remove it, or manage them under **Settings → Saved colors**. The colour is stored in the project's note (`color: berry`, or `color: "#e5527a"`), so it travels with the vault. Names already in use (`accent`, `p1`, `p2`, `p3`, `gray`) stay as they are. **Default** removes it. The colour is written when you save the dialog.

The name is the project. Sub-projects stay under it (`parent:` follows), habit logs keep the project, and the saved layout, the sidebar order and filter queries that name it follow too. The tasks are lines in the note, so they move with it. A name another project already has is refused. `\ / : * ? " < > | # ^ [ ]` cannot be part of a name.

A project description is the plain paragraph under `# Tasks`, the same kind of paragraph a section keeps under its heading. It shows under the project title; click it to edit. A new project can start with one.

## Sub-projects

A project can sit inside another one. Open a project's **⋯** menu in the sidebar and choose **New sub-project…**, or **Move to…** to put an existing project under another one (or back to **Top level**). The hierarchy lives in the project's note, as a link in its frontmatter:

```yaml
---
parent: "[[Web launch]]"
---
```

You can also write that property by hand. Nesting is only organisational: sub-projects are indented under their parent in the sidebar, which has a chevron to fold them and a counter that adds up the open tasks of everything below. A sub-project shows a breadcrumb above its title. Opening a parent shows **only its own tasks**, never those of its sub-projects.

- **Archiving** a project archives the sub-projects under it too. The banner of a sub-project archived this way offers to restore the project above it.
- **Deleting** a project moves its sub-projects up to its parent (or to the top level); only its own note and tasks go to the trash.
- A project cannot be placed under itself or under one of its own sub-projects. If a note points to a parent that does not exist, the project is shown at the top level.

## Sections

Sections are headings from level 2 down (`##`, `###`, …). A level-1 heading does not group tasks; a new project note starts with `# Tasks`, and the paragraph under that heading is the project's description. Tasks under a heading belong to that section until the next heading. From the section header you can add one, rename it, and edit its description, which is the plain paragraph under the heading. Move it up or down among sections of the same level (on the board, left or right), or drag the header. Deleting a section removes the heading. The tasks stay in the project.

With no other grouping, the board uses those sections as its columns.

## Labels

A label is a `#name` on the task line. **Filters & Labels** lists them. Pin one to the sidebar for a count of open tasks, and tint it from the same palette as a project, or with a custom colour.

**Rename** rewrites the label on every task. If the new name already exists, the tasks join that label. The pin, saved filters and the colour follow the new name. A colour the destination already has is kept.

## Custom filters

Create your own filters from **Filters & Labels → Custom filters → +**, with a Todoist-like query. Pin a filter to the sidebar to get a live counter. The query keywords are always English; the suggestion chips under the field are shown in your language and insert the English term when you click them.

![The new filter dialog, with the query, suggestion chips and colour](screenshots/filters.webp)

A filter is a note in the filters folder (**Settings → Filters folder**, `Obdoist/filters` by default), one note per filter:

```yaml
---
type: filter
id: k7m2pqa1
query: "p1 & (today | overdue)"
color: p1
---
Optional description for the team.
```

The note's name is the filter's name (a `name` property is added only when the name holds a character a file name cannot). `id` is stable: rename the note and the pin, order and layout that go by the `id` stay. You can create or edit a filter from the dialog or by hand in the note; a note without `type: filter`, an `id` and a `query` (one Sync has not finished delivering) is ignored. Renaming a project, a label or a member rewrites the queries that name it, in the same undo step.

Because filters are notes, a vault shared with Obsidian Sync shares them, and two people who edit different filters never overwrite each other (Sync merges notes, but replaces a settings file as a whole). If two notes end up with the same `id` (Sync keeps both when two devices change the same file), Obdoist uses the one edited last and says which it ignored. What is personal stays in the plugin's `data.json` on each device: whether a filter is pinned to the sidebar (a filter someone else made starts unpinned), the sidebar order, a filter's layout, and the filter that picks tasks for calendar sync.

Filters saved by an older version in `data.json` become notes the first time this version starts. A filter that already has a note with its `id` is not written again, and `data.json` drops them only when every note is in place.

| Kind              | Terms                                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Date (`⏳`)       | `today`, `tomorrow`, `overdue`, `no date`, `7 days` (or `next 7 days`), `date:`, `before:`, `after:` (ISO or natural language) |
| Deadline (`📅`)   | `deadline` (or `with deadline`), `no deadline`, `overdue deadline`, `deadline:`, `deadline-before:`, `deadline-after:`         |
| Priority          | `p1` … `p4`                                                                                                                    |
| Labels / projects | `#label`, `/project`, `/"with spaces"`, trailing `*` as wildcard, `/inbox`                                                     |
| People            | `assigned`, `unassigned`, `assigned: ana` (a word of the name; quote names with spaces), `assigned: me`                        |
| Goals             | `goal` (has one), `!goal` (none), `goal: name` (a word of the note)                                                           |
| State             | `in progress`, `blocked`, `recurring`, `subtask`, `time` (has a time), `description`, `completed`, `cancelled`                 |
| Text              | `"a phrase"`, `search: word`                                                                                                   |
| Operators         | `&` / `and`, `\|` / `or`, `!` / `not`, parentheses                                                                             |

Examples: `p1 & (today | overdue)` · `#work & !blocked` · `/"Web launch" & after: friday` · `deadline & overdue deadline` · `7 days & p1 | p2` (AND binds tighter than OR).

Filters only return open tasks unless the query contains `completed` or `cancelled`.

## AI clients

Obdoist can answer an AI client (Cursor, Claude, and anything else that speaks MCP) with the same task operations as the app: today, overdue, complete, skip a habit, add a comment. It does not hand the model the note to rewrite.

It stays off until **Settings → AI access** is on. That setting is on the desktop app. Obdoist then listens only on this computer, with a token. **Copy configuration** puts the address and the token on the clipboard; paste that once into the AI client's MCP settings. The app has to be open. Quit Obsidian and the client has no one to call.

The server name includes the vault name, and each vault keeps its own port. Open two vaults and add one MCP entry per vault, using the block copied from that vault. They do not edit each other's notes. If both entries are enabled in the same chat, pick the server whose name matches the vault you mean.

## Network and privacy

**Network.** Obdoist contacts the internet in two cases, both optional and off until you set them up: the ICS links you add under **Settings → Calendars**, which are downloaded from the address you gave, and `https://connect.obdoist.com` once you sign in to an Obdoist Pro account (the reminder schedule and, if you turn it on, the [calendar sync](#calendar-sync-obdoist-pro) described above). Nothing else leaves the device.

Reminders while Obsidian is open stay on the device. Obdoist Pro, paid through Paddle, is optional: with a signed-in account the plugin can upload a 48-hour schedule of titles, times, and projects so a separate server can email them when the app is closed. File paths, note text, and comments stay in the vault. The names of your member notes and their `email` property also go up, so the Vaults page of your account can list your members and fill the address in when you invite them; nobody is emailed until you press Invite. One account can be connected from several vaults: each vault keeps a random id in its own settings and the server replaces only that vault's reminders, so opening a second vault does not erase the first.

## Funding note

After a habit reaches a streak of 7 expected days, or after 50 tasks are completed, Obdoist shows one funding note inside the view, with links to [GitHub Sponsors](https://github.com/sponsors/christenbc) and [Buy Me a Coffee](https://buymeacoffee.com/christen.bc). Closing it, or following either link, removes the note and it does not come back. Settings always shows the same note at the bottom.

## Development

```bash
npm install
npm run build   # type-check + bundle to main.js
npm test        # vitest
npm run dev     # watch mode (pair with the Hot Reload plugin)
```

`npm run build` and `npm run dev` follow the checked-out branch. On `staging` they talk to `https://connect-staging.obdoist.com`. On `main`, and on any other branch, they talk to production. A release is built from a tag, so the published plugin talks to production too. Restart `npm run dev` after switching branches.

To install a staging copy in a separate test vault from any branch:

```bash
npm run build:staging -- "/path/to/test vault"
```

It points that copy at `https://connect-staging.obdoist.com` and does not change this folder's `main.js`. Start the test vault empty: do not copy `data.json` into it.

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/obdoist/`.
