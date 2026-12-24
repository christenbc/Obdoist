<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.png">
    <img alt="Obdoist" width="290" src="docs/brand/lockup-light.png">
  </picture>
</p>

[English](README.md) · [Español](README.es.md) · [Français](README.fr.md) · [Português (Brasil)](README.pt-BR.md)

# Obdoist

**Aufgabenverwaltung im Stil von Todoist für Obsidian, auf einfachem Markdown.** Eingang, Heute, Demnächst, Projekte, Etiketten, Gewohnheiten und Ziele, als Liste, Board, Kalender und Gantt. Jede Aufgabe bleibt eine Zeile in deinen Notizen.

![Der Posteingang in Obdoist, mit Seitenleiste, angehefteten Filtern und Projekten](docs/screenshots/hero-inbox.webp)

## Warum Obdoist

- **Deine Aufgaben bleiben in deinen Notizen.** Jede ist eine Markdown-Zeile in deinem Vault. Nutzt du das Plugin nicht mehr, sind sie weiterhin da und lesbar.
- **Es spricht das Format von Obsidian Tasks.** Daten, Prioritäten, Wiederholung und Abhängigkeiten nutzen dieselben Emojis, deine vorhandenen Zeilen funktionieren also so, wie sie sind.
- **Aufgaben, Gewohnheiten und Ziele an einem Ort.** Was du heute tust, was du wiederholst und wofür das alles ist, miteinander verknüpft.
- **Auf dem Desktop und auf dem Mobilgerät.** Das Layout passt sich dem Smartphone an, mit Touch-Gesten.
- **Lokal und ohne Konto.** Nichts verlässt dein Gerät, solange du es nicht einrichtest.

## Was du tun kannst

### Eine Aufgabe eingeben, wie du sie sagen würdest

Tippe `Ana anrufen morgen 17:00 p1 #arbeit @web`, und Obdoist erkennt Datum, Uhrzeit, Priorität, Etikett und Projekt. In der Notiz steht eine gewöhnliche Zeile:

```markdown
- [ ] Ana anrufen #arbeit ⏰ 17:00 🔺 ➕ 2026-11-10 ⏳ 2026-11-11
```

![Schnelleingabe, die Datum, Priorität, Etikett, Projekt und Unteraufgabe aus dem getippten Text liest](docs/screenshots/add-task.webp)

### Dieselbe Arbeit auf vier Arten sehen

Gruppiere, sortiere und filtere jede Ansicht, und ziehe Aufgaben, um sie zu verschieben oder umzuordnen.

| Liste | Board |
| --- | --- |
| ![Ein Projekt in der Listenansicht, nach Abschnitten gruppiert](docs/screenshots/layout-list.webp) | ![Ein Projekt in der Boardansicht, eine Spalte pro Abschnitt](docs/screenshots/layout-board.webp) |
| **Kalender** | **Gantt** |
| ![Ein Projekt im Wochenkalender, mit Aufgaben mit Uhrzeit](docs/screenshots/layout-calendar-week.webp) | ![Ein Projekt in der Gantt-Ansicht, mit Abhängigkeitspfeilen](docs/screenshots/layout-gantt.webp) |

### An Gewohnheiten dranbleiben

Jede wiederkehrende Aufgabe ist eine Gewohnheit, mit Serie, Erfüllungsquote und 12-Monats-Heatmap. Sie kann auch flexibel sein: dreimal pro Woche, an den Tagen, die dir passen.

![Die Seite Gewohnheiten, mit den letzten Tagen jeder Gewohnheit](docs/screenshots/habits.webp)

### Auf Ziele hinarbeiten

Gib einem Ziel seine Schlüsselergebnisse, verknüpfe Aufgaben und Gewohnheiten damit und sieh, ob du dem Kalender voraus bist oder hinterherhinkst.

![Die Seite eines Ziels mit Titelbild, Schlüsselergebnissen und verknüpften Aufgaben](docs/screenshots/goal-detail.webp)

### Und außerdem

- **Übersicht**: was überfällig ist, welche Projekte gefährdet sind und ob die Woche passt.
- **Benutzerdefinierte Filter** mit Abfragen wie in Todoist, zum Beispiel `p1 & (today | overdue)`, an die Seitenleiste angeheftet.
- **Unteraufgaben, Abhängigkeiten, Abschnitte und Unterprojekte** für Arbeit, die Struktur braucht.
- **Mitglieder**: Aufgaben zuweisen und Kommentare signieren in einem geteilten Vault.
- **Erinnerungen**, solange Obsidian offen ist.
- **Deine anderen Kalender** (Google, Outlook, Apple oder jeder ICS-Link) neben deinen Aufgaben, schreibgeschützt.
- **Notizen und Dateien** an einer Aufgabe, wenn eine Zeile nicht reicht.
- **Mehrere Aufgaben auf einmal bearbeiten**, und **Rückgängig** für jede Änderung über das Plugin.
- **KI-Zugang** (nur auf dem Desktop, standardmäßig aus): ein lokaler Server lässt Claude, Cursor oder einen anderen MCP-Client deine Aufgaben abfragen und ändern.
- Auf Deutsch, Englisch, Spanisch, Französisch und brasilianischem Portugiesisch.

## Loslegen

Du brauchst Obsidian 1.11.4 oder neuer.

1. Suche unter **Einstellungen → Externe Erweiterungen** nach **Tasks by Obdoist**, installiere und aktiviere es.
2. Führe den Befehl **Aufgaben öffnen** aus, oder klicke auf das Obdoist-Symbol in der Symbolleiste von Obsidian.
3. Füge deine erste Aufgabe hinzu.

Obdoist liest nur Aufgaben aus seinem eigenen Ordner (`Obdoist`, wenn du ihn nicht änderst), Kästchen im übrigen Vault bleiben also außen vor. Um eine Notiz mit Aufgaben zu übernehmen, verschiebe sie nach `Obdoist/projects`, und sie wird zu einem Projekt.

## Dokumentation

Die **[Obdoist-Anleitung](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md)** erklärt alles im Detail. Gute Einstiege:

- [Wo die Aufgaben liegen](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#wo-die-aufgaben-liegen) und die [Aufgabensyntax](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#aufgabensyntax)
- [Ansichten](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#ansichten) und [benutzerdefinierte Filter](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#benutzerdefinierte-filter)
- [Gewohnheiten](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#gewohnheiten) und [Ziele](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#ziele)
- [Einen KI-Client verbinden](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#ki-clients)
- [Das Plugin bauen](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#entwicklung)

## Netz, Privatsphäre und Zahlungen

Obdoist kontaktiert das Internet in zwei Fällen, beide optional und aus, bis du sie einrichtest:

- **Abonnierte Kalender.** Die ICS-Links, die du hinzufügst, werden direkt von ihrer Adresse geladen.
- **Obdoist Pro (demnächst verfügbar).** Ein optionales Konto, kostenpflichtig über Paddle, für Erinnerungen per E-Mail bei geschlossenem Obsidian und Synchronisation in beide Richtungen mit Google Calendar oder Outlook. Sobald du dich anmeldest, erhält `https://connect.obdoist.com` Titel, Uhrzeiten und Projekte der Erinnerungen der nächsten 48 Stunden, die Namen und die `email` deiner Mitgliedsnotizen und, wenn du die Kalendersynchronisation einschaltest, Titel, Beginn, Länge, Erinnerungen, Priorität und Wiederholung der synchronisierten Aufgaben und ob sie erledigt sind. Dateipfade, Notiztext und Kommentare bleiben in deinem Vault.

Die Einzelheiten stehen in der [Anleitung](https://github.com/christenbc/Obdoist/blob/main/docs/guide.de.md#netz-und-privatsphäre).

## Obdoist unterstützen

Wenn Obdoist dir hilft, kannst du die Entwicklung unterstützen:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-If%20it%20changed%20your%20days-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/christen.bc) [![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/christenbc)

Das Plugin zeigt diese Bitte einmal in der Ansicht, nach einer Gewohnheitsserie von 7 Tagen oder 50 erledigten Aufgaben, und immer unten in seinen Einstellungen.

## Hinweis

Obdoist ist ein unabhängiges Projekt. Es ist von der Art inspiriert, wie Todoist Aufgaben ordnet, ist aber nicht mit Doist oder Todoist verbunden, von ihnen unterstützt oder gesponsert. „Todoist“ ist eine Marke ihres Inhabers und wird hier nur genannt, um die Inspiration zu beschreiben. Dieses Plugin enthält keinen Code, keine Logos und keine anderen Bestände von Todoist.

## Lizenz

Das mitgelieferte `main.js` enthält [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0), das die ICS-Dateien liest; sein Quelltext liegt unter dieser Adresse.

[PolyForm Shield 1.0.0](LICENSE). Du darfst Obdoist nutzen, auch bei der Arbeit, und du darfst es lesen, ändern und Änderungen vorschlagen. Du darfst kein Produkt anbieten, das mit Obdoist konkurriert, oder mit einem Produkt, das damit angeboten wird, ob bezahlt oder kostenlos.

Erforderlicher Hinweis: Copyright (c) 2026 Christen Blom-Dahl
