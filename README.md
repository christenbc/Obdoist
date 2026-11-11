# Obdoist

Task views for Obsidian, inspired by Todoist (Inbox, Today, Upcoming, projects, labels; list, board and calendar layouts), built on plain Markdown tasks. It reads and writes the Obsidian Tasks emoji format (due, scheduled, start and done dates, priorities, recurrence, dependencies), so your existing tasks work as they are. It also understands the extra conventions used by Abyss Tasks: time (`⏰`), duration (`⏱️`), and descriptions and comments as child lines.

Responsive: the sidebar becomes a drawer on narrow panes and phones.

## Build

```bash
npm install
npm run build   # type-check + bundle to main.js
npm test        # vitest
npm run dev     # watch mode (pair with the Hot Reload plugin)
```

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/obdoist/`.

## Archiving projects

A project is a note in the projects folder. Set `status: done` or `status: archived` in its frontmatter (or use the archive button in the project's header) and it leaves the sidebar, and its tasks stop appearing in Today, Upcoming, labels and filters. Nothing is deleted: the project stays reachable under **Filters & Labels → Archived projects**, from search and from **Completed**. Remove the property (or press **Restore**) to bring it back. Other values such as `wip` or `todo` are ignored.

## Custom filters

Create your own filters from **Filters & Labels → My filters → +**, with a Todoist-like query. Pin a filter to the sidebar to get a live counter. Spanish and English keywords are both accepted.

| Kind | Terms |
| --- | --- |
| Dates | `today`/`hoy`, `tomorrow`/`mañana`, `overdue`/`vencidas`, `no date`/`sin fecha`, `7 days`/`7 días`, `date:`, `before:`, `after:` (ISO or natural language) |
| Priority | `p1` … `p4` |
| Labels / projects | `#label`, `/project`, `/"with spaces"`, trailing `*` as wildcard, `/inbox` |
| State | `blocked`, `recurring`, `subtask`, `time`, `description`, `completed` |
| Text | `"a phrase"`, `search: word` |
| Operators | `&` (and), `\|` (or), `!` (not), parentheses |

Examples: `p1 & (today | overdue)` · `#work & !blocked` · `/"Web launch" & after: friday` · `7 days & p1 | p2` (AND binds tighter than OR).

Filters only return open tasks unless the query contains `completed`. They are stored in the plugin's `data.json`.

## Disclaimer

Obdoist is an independent project. It is inspired by the way Todoist organizes tasks, but it is not affiliated with, endorsed by or sponsored by Doist or Todoist. "Todoist" is a trademark of its respective owner and is mentioned here only to describe the inspiration. This plugin contains no Todoist code, logos or other assets.

## License

[PolyForm Shield 1.0.0](LICENSE). You may use Obdoist, including at work, and you may read it, change it, and propose changes. You may not offer a product that competes with Obdoist, or with a product offered using it, whether paid or free.

Required Notice: Copyright (c) 2026 Christen Blom-Dahl
