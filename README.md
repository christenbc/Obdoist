<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.png">
    <img alt="Obdoist" width="290" src="docs/brand/lockup-light.png">
  </picture>
</p>

[Español](README.es.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Português (Brasil)](README.pt-BR.md)

# Obdoist

**Todoist-style task management for Obsidian, built on plain Markdown.** Inbox, Today, Upcoming, projects, labels, habits and goals, in list, board, calendar and Gantt. Every task is still a line in your notes.

![The Inbox in Obdoist, with the sidebar, pinned filters and projects](docs/screenshots/hero-inbox.webp)

## Why Obdoist

- **Your tasks stay in your notes.** Each one is a line of Markdown in your vault. Stop using the plugin and they are still there, readable.
- **It speaks the Obsidian Tasks format.** Dates, priorities, recurrence and dependencies use the same emojis, so the lines you already have work as they are.
- **Tasks, habits and goals in one place.** What you do today, what you repeat and what it is all for, linked to each other.
- **Desktop and mobile.** The layout adapts to phones, with touch gestures.
- **Local, with no account.** Nothing leaves your device unless you set it up.

## What you can do

### Add a task as you would say it

Type `Call Ana tomorrow 17:00 p1 #work @web` and Obdoist picks out the date, time, priority, label and project. The note gets an ordinary line:

```markdown
- [ ] Call Ana #work ⏰ 17:00 🔺 ➕ 2026-11-10 ⏳ 2026-11-11
```

![Quick add reading the date, priority, label, project and sub-task out of the typed text](docs/screenshots/add-task.webp)

### See the same work four ways

Group, sort and filter any view, and drag tasks to reschedule or reorder them.

| List | Board |
| --- | --- |
| ![A project in list layout, grouped by section](docs/screenshots/layout-list.webp) | ![A project in board layout, one column per section](docs/screenshots/layout-board.webp) |
| **Calendar** | **Gantt** |
| ![A project in the week calendar, with timed tasks](docs/screenshots/layout-calendar-week.webp) | ![A project in the Gantt layout, with dependency arrows](docs/screenshots/layout-gantt.webp) |

### Keep your habits going

Every recurring task is a habit, with its streak, completion rate and 12-month heatmap. It can be flexible too: three times a week, on whichever days suit you.

![The Habits page, with the recent days of each habit](docs/screenshots/habits.webp)

### Work towards goals

Give a goal its key results, link tasks and habits to it, and see whether you are ahead of the calendar or behind it.

![A goal page with its cover, key results and linked tasks](docs/screenshots/goal-detail.webp)

### And also

- **Overview**: what is overdue, which projects are at risk and whether the week fits.
- **Custom filters** with a Todoist-like query, such as `p1 & (today | overdue)`, pinned to the sidebar.
- **Sub-tasks, dependencies, sections and sub-projects** for work that needs structure.
- **Members**: assign tasks and sign comments in a shared vault.
- **Reminders** while Obsidian is open.
- **Your other calendars** (Google, Outlook, Apple or any ICS link) shown next to your tasks, read only.
- **Notes and files** attached to a task when one line is not enough.
- **Bulk editing**, and **Undo** for every change made through the plugin.
- **AI access** (desktop only, off by default): a local server lets Claude, Cursor or another MCP client query and edit your tasks.
- In English, Spanish, German, French and Brazilian Portuguese.

## Get started

You need Obsidian 1.11.4 or later.

1. In **Settings → Community plugins**, search for **Tasks by Obdoist**, install it and enable it.
2. Run the command **Open tasks**, or click the Obdoist icon in the ribbon.
3. Add your first task.

Obdoist only reads tasks from its own folder (`Obdoist` unless you change it), so checkboxes in the rest of your vault stay out of the way. To bring in a note with tasks, move it to `Obdoist/projects` and it becomes a project.

## Documentation

The **[Obdoist guide](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md)** explains everything in detail. Some places to start:

- [Where tasks live](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#where-tasks-live) and the [task syntax](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#task-syntax)
- [Layouts](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#layouts) and [custom filters](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#custom-filters)
- [Habits](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#habits) and [goals](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#goals)
- [Connecting an AI client](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#ai-clients)
- [Building the plugin](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#development)

## Network, privacy and payments

Obdoist contacts the internet in two cases, both optional and off until you set them up:

- **Subscribed calendars.** The ICS links you add are downloaded directly from their address.
- **Obdoist Pro (coming soon).** An optional account, 36 € a year through Paddle, for reminders by email with Obsidian closed and two-way sync with Google Calendar or Outlook. Once you sign in, `https://connect.obdoist.com` receives the titles, times and projects of the next 48 hours of reminders, the names and `email` of your member notes and, if you turn on calendar sync, the title, start, length, reminders, priority and repeat of the synced tasks and whether they are done. File paths, note text and comments stay in your vault.

The [guide](https://github.com/christenbc/Obdoist/blob/main/docs/guide.md#network-and-privacy) has the details.

## Support Obdoist

If Obdoist helps you, you can support its development:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-If%20it%20changed%20your%20days-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/christen.bc) [![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/christenbc)

The plugin shows this request once inside the view, after a 7-day habit streak or 50 completed tasks, and always at the bottom of its settings.

## Disclaimer

Obdoist is an independent project. It is inspired by the way Todoist organizes tasks, but it is not affiliated with, endorsed by or sponsored by Doist or Todoist. "Todoist" is a trademark of its respective owner and is mentioned here only to describe the inspiration. This plugin contains no Todoist code, logos or other assets.

## License

The bundled `main.js` includes [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0), which reads the ICS files; its source is available at that address.

[PolyForm Shield 1.0.0](LICENSE). You may use Obdoist, including at work, and you may read it, change it, and propose changes. You may not offer a product that competes with Obdoist, or with a product offered using it, whether paid or free.

Required Notice: Copyright (c) 2026 Christen Blom-Dahl
