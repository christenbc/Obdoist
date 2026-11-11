# Obdoist

Todoist-style task views for Obsidian (Inbox, Today, Upcoming, projects, labels; list, board and calendar layouts), built on plain Markdown emoji tasks. Compatible with the task syntax used by Obsidian Tasks and Abyss Tasks (due/scheduled dates, priorities, recurrence, dependencies, descriptions and comments as child lines).

Responsive: the sidebar becomes a drawer on narrow panes and phones.

## Build

```bash
npm install
npm run build   # type-check + bundle to main.js
npm test        # vitest
npm run dev     # watch mode (pair with the Hot Reload plugin)
```

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/obdoist/`.
