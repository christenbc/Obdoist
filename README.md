# Obdoist

Task views for Obsidian, inspired by Todoist (Inbox, Today, Upcoming, projects, labels; list, board and calendar layouts), built on plain Markdown emoji tasks. Compatible with the task syntax used by Obsidian Tasks and Abyss Tasks (due/scheduled dates, priorities, recurrence, dependencies, descriptions and comments as child lines).

Responsive: the sidebar becomes a drawer on narrow panes and phones.

## Build

```bash
npm install
npm run build   # type-check + bundle to main.js
npm test        # vitest
npm run dev     # watch mode (pair with the Hot Reload plugin)
```

Copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/obdoist/`.

## Disclaimer

Obdoist is an independent project. It is inspired by the way Todoist organizes tasks, but it is not affiliated with, endorsed by or sponsored by Doist or Todoist. "Todoist" is a trademark of its respective owner and is mentioned here only to describe the inspiration. This plugin contains no Todoist code, logos or other assets.

## License

[PolyForm Shield 1.0.0](LICENSE). You may use Obdoist, including at work, and you may read it, change it, and propose changes. You may not offer a product that competes with Obdoist, or with a product offered using it, whether paid or free.

Required Notice: Copyright (c) 2026 Christen Blom-Dahl
