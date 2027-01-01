[English](guide.md) · [Español](guide.es.md) · [Français](guide.fr.md) · [Português (Brasil)](guide.pt-BR.md)

# Obdoist-Anleitung

Wie jeder Teil von Obdoist im Detail funktioniert. Was es ist und wie du es installierst, steht im [README](../README.de.md).

## Inhalt

- [Voraussetzungen](#voraussetzungen)
- [Wo die Aufgaben liegen](#wo-die-aufgaben-liegen)
- [Seitenleiste](#seitenleiste)
- [Ansichten](#ansichten)
- [Kalendersynchronisation (Obdoist Pro)](#kalendersynchronisation-obdoist-pro)
- [Aufgabensyntax](#aufgabensyntax)
- [Eine Aufgabe hinzufügen](#eine-aufgabe-hinzufügen)
- [Wenn eine Aufgabe die Zeile sprengt](#wenn-eine-aufgabe-die-zeile-sprengt)
- [Mitglieder und Zugewiesene](#mitglieder-und-zugewiesene)
- [Mehrere Aufgaben auf einmal bearbeiten](#mehrere-aufgaben-auf-einmal-bearbeiten)
- [Rückgängig](#rückgängig)
- [Gewohnheiten](#gewohnheiten)
- [Ziele](#ziele)
- [Projekte archivieren](#projekte-archivieren)
- [Die Seitenleiste umordnen](#die-seitenleiste-umordnen)
- [Projektfarben](#projektfarben)
- [Unterprojekte](#unterprojekte)
- [Abschnitte](#abschnitte)
- [Etiketten](#etiketten)
- [Benutzerdefinierte Filter](#benutzerdefinierte-filter)
- [KI-Clients](#ki-clients)
- [Netz und Privatsphäre](#netz-und-privatsphäre)
- [Hinweis zur Unterstützung](#hinweis-zur-unterstützung)
- [Entwicklung](#entwicklung)

## Voraussetzungen

Obsidian 1.11.4 oder neuer, auf dem Desktop und auf dem Mobilgerät. Das Layout passt sich schmalen Bereichen und Smartphones an, mit Touch-Gesten, und alle Funktionen sind auf beiden gleich, außer dem KI-Zugriff, der nur auf dem Desktop läuft. **Einstellungen → Sprache** folgt der Systemsprache, oder du wählst eine.

Befehle: **Aufgaben öffnen**, **Aufgaben öffnen: Eingang**, **Aufgaben öffnen: Heute**, **Aufgaben öffnen: Demnächst**, **Aufgaben öffnen: Übersicht**, **Aufgaben öffnen: Ziele**, **Aufgaben öffnen: Gewohnheiten**, **Aufgaben öffnen: Filter und Etiketten**, **Aufgaben öffnen: Mitglieder**, **Aufgaben öffnen: Erledigt**, **Schnell Aufgabe hinzufügen**, **Letzte Änderung rückgängig machen**. In einer Notiz, mit dem Cursor auf einer Aufgabe (oder auf einer Zeile darunter): **Aufgabe unter dem Cursor erledigen oder wieder öffnen**, **Aufgabe unter dem Cursor auf heute legen**, **Aufgabe unter dem Cursor auf morgen legen**, **Aufgabe unter dem Cursor öffnen**, **Dieses Vorkommen der Aufgabe unter dem Cursor überspringen**. Der KI-Zugang, unten beschrieben, gehört zur Desktop-App.

## Wo die Aufgaben liegen

Obdoist liest einen Ordner: den gemeinsamen Elternordner der Eingangsdatei und der Ordner für Projekte, Mitglieder, Gewohnheiten und Notizen. Mit den Vorgaben ist das `Obdoist`.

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

`inbox.md` ist der Ort für neue Aufgaben (**Einstellungen → Eingangsdatei**). Jede Notiz in `projects` ist ein Projekt, jede Notiz in `members` eine Person, jede Notiz in `habits` das Protokoll einer wiederkehrenden Aufgabe, `notes` ist der Ort, an dem die eigene Notiz einer Aufgabe entsteht, und `goals` enthält die Zielnotizen. Angehängte Dateien liegen in `notes/files`.

Die Eingangsdatei wird auch gelesen, wenn sie außerhalb dieses Ordners liegt. Teilen die eingestellten Pfade keinen Elternordner, werden nur die Eingangsdatei und diese Ordner gelesen. **Einstellungen → Ausgeschlossene Ordner** ist eine durch Kommas getrennte Liste von Pfaden, die übersprungen werden.

## Seitenleiste

**Suchen**, **Eingang**, **Heute**, **Demnächst**, **Übersicht**, **Ziele**, **Gewohnheiten**, **Filter und Etiketten**, **Mitglieder** und **Erledigt**, danach **Meine Projekte**. Heftest du einen Filter oder ein Etikett an, erscheint es unter **Angeheftet**, mit der Zahl offener Aufgaben.

**Suchen** öffnet ein Fenster über dem, was du gerade tust (auch als Befehl **Aufgaben suchen**, dem du ein Tastenkürzel geben kannst), und trifft Titel, Etiketten, Beschreibung, Projekt und Ziel einer Aufgabe, offene zuerst. Mehrere Wörter finden die Aufgaben, die alle enthalten, egal wo jedes steht, und `#name` findet ein Etikett. Die Pfeiltasten bewegen, Enter öffnet die Aufgabe und Cmd/Strg+Enter ihre Notiz. Jede Aufgabenansicht hat ein eigenes Feld, ebenso **Gewohnheiten**, **Filter und Etiketten**, **Mitglieder** und **Ziele**, um deren Listen einzugrenzen. **Erledigt** listet abgeschlossene Aufgaben. Archivierte Projekte bleiben unter **Filter und Etiketten**.

**Übersicht** beginnt mit **Was jetzt ansteht**: bis zu fünf Aufgaben, jede mit ihrem Grund (Frist verpasst oder heute, blockiert eine nahe Frist, überfällig, Priorität 1, für heute geplant). Erledige sie gleich dort oder plane Überfälliges mit der Schaltfläche daneben neu. Darunter zeichnet sie offene Arbeit als überfällig, heute, den Rest der nächsten 7 Tage, später und ohne Datum, mit dem Anteil Priorität 1. Hinweise zeigen einen Eingang, der liegen bleibt, Aufgaben, die hätten beginnen sollen, und Aufgaben, die eine nahe Frist blockieren. **Zustand der Projekte** listet jedes Projekt und seine Abschnitte nach Risiko. Der **Graph** zeichnet Projekte, Ziele, Personen und offene Aufgaben, Etiketten als Schalter: klicke einen Knoten, um ihn zu öffnen, ziehe, um ihn zu verschieben, Strg + Rad zum Zoomen, und der Rahmen kann in den Vollbildmodus. **Last des Teams** ist die Wochenarbeit pro Person. **Passt die Woche** ist die Last jedes Tages, mit abonnierten Kalendern in Grau, überlappenden Zeiten und Fristen, die in diese Woche fallen. Mit **Einstellungen → Stunden pro Tag für Aufgaben** erscheint dein Limit und um wie viel ein Tag darüber liegt; Aufgaben ohne `⏱️` werden getrennt gezählt. Klicke einen Tag oder eine Zahl an, um die Aufgaben zu sehen. **Tempo, 30 Tage** ist eine Sparkline der Erledigungen, die aktuelle Serie, was hinzukam gegen das, was fertig wurde, diese Woche gegen die vorige, und wie oft Arbeit pünktlich fertig wurde. **Pflege** erscheint, wenn zu viele offene Aufgaben Priorität 1 sind, einige außerhalb der Projekte und des Eingangs liegen, eine übergeordnete Aufgabe halb erledigt ist, ein Etikett überfällige Aufgaben hat oder eine wiederkehrende Aufgabe überfällig ist. **Ziele dieser Woche** zeigt, auf welche aktiven Ziele die datierte Arbeit zeigt, wie weit jedes ist und ob es im Plan liegt. Die Schaltfläche oben wählt, welche Blöcke zu sehen sind.

Anpassungsfähig: die Seitenleiste wird in schmalen Bereichen und auf dem Telefon zu einer Schublade. Auf dem Telefon öffnet ein Wisch nach rechts über den Inhalt diese Schublade statt Obsidians Seitenleiste (ein Wisch nach links schließt sie; aus in **Einstellungen → Wischen, um das Menü zu öffnen**). **Einstellungen → Farbe der Seitenleiste** tönt diese Leiste mit dem Akzent, oder gleicht sie dem Inhaltshintergrund an, oder Obsidians eigener Seitenleiste. **Einstellungen → Form der Kästchen** zeichnet die Erledigen-Schaltfläche als Kreis oder als abgerundetes Quadrat. Ziehe den Rand der Seitenleiste, um ihre Breite zu ändern; ein Doppelklick darauf setzt sie zurück. Die Breite wird pro Gerät gespeichert.

## Ansichten

Liste, Board, Kalender und **Gantt**, aus dem Menü **Ansicht**. **Gruppierung** nach Datum, Projekt, Priorität, Etikett, Zugewiesen an oder Ziel, und **Sortierung** nach Priorität, Datum, Erstellungsdatum (`➕`), Name oder **Manuell**. Aufgaben, die beim Hauptschlüssel gleichstehen, werden nach Datum, Uhrzeit und dann Erstellungsdatum geordnet. Dasselbe Menü kann die Ansicht auf eine Priorität, ein Etikett oder eine zugewiesene Person eingrenzen (**Ich**, **Ich und nicht zugewiesen**, **Nicht zugewiesen** oder ein Mitglied). **Blockierte ausblenden** lässt Aufgaben weg, die auf eine Abhängigkeit warten. In der Liste bleibt jede Gruppenüberschrift (mit der Abschnittsbeschreibung, falls vorhanden) oben stehen, während ihre Aufgaben scrollen.

![Ein Projekt in der Listenansicht, nach Abschnitten gruppiert](screenshots/layout-list.webp)

**Umordnen (Liste):** ziehe eine Aufgabe auf die Mitte einer anderen, um sie zur Unteraufgabe zu machen, oder auf ihren oberen oder unteren Rand, um sie davor oder danach zu setzen (dieselbe Notiz; sie übernimmt die Ebene dieser Zeile). Auf dem Touchscreen lange auf eine Zeile drücken, um sie aufzunehmen. Umordnen stellt **Ansicht → Sortierung** auf **Manuell**, das die Aufgaben in der Reihenfolge der Zeilen in den Notizen zeigt.

**Board.** Die Spalten folgen der Gruppierung. In einem Projekt mit Abschnitten und ohne eigene Gruppierung sind die Spalten die Abschnitte. Mit der Maus ziehst du eine Karte auf eine Spalte, um ihr dieses Datum, diese Priorität, dieses Projekt, diese zugewiesene Person oder diesen Abschnitt zu geben. Eine Etikettenspalte fügt dieses Etikett hinzu. Titel und Beschreibung jeder Spalte bleiben stehen, während ihre Karten scrollen.

![Ein Projekt in der Boardansicht, eine Spalte pro Abschnitt](screenshots/layout-board.webp)

**Kalender.** Jahr, Monat, Woche, 3 Tage oder Tag. Das Jahr zeigt zwölf kleine Monate, jeder Tag nach der Menge darauf schattiert, und ein Klick öffnet diesen Tag in der Monatsansicht. In Woche, 3 Tagen und Tag sitzt eine Aufgabe mit `⏰` zu dieser Uhrzeit, eine ohne ist ganztägig. Diese Ansichten mit Uhrzeit schattieren **Einstellungen → Ruhezeiten** (das Fenster kann über Mitternacht gehen; **Ruhezeiten schattieren** schaltet die Schattierung aus). Ganztägige Aufgaben falten sich ab **Einstellungen → Ganztägige Aufgaben**, der Rest öffnet sich mit +N, außer **Standardmäßig ausgeklappt** ist an. In diesen Ansichten mit Uhrzeit schiebt ein waagerechter Zwei-Finger-Wisch (oder ein seitliches Rad) die Tage, während du ziehst, einen Tag nach dem anderen, wie die Kalender-App auf macOS, und landet auf einem ganzen Tag, wenn du loslässt; die Pfeile bewegen weiter um eine ganze Woche oder 3 Tage. Auf einem Touchscreen macht ein Finger dasselbe, und ein Schnipsen trägt zum nächsten Tag; ein Raster, das breiter ist als der Bereich (eine Woche auf dem Telefon), scrollt zuerst seitlich unter dem Finger, und am Rand geht der Wisch durch die Tage weiter.

![Ein Projekt im Monatskalender](screenshots/layout-calendar.webp)

![Ein Projekt im Wochenkalender, mit Aufgaben mit Uhrzeit](screenshots/layout-calendar-week.webp)

**In ein Projekt verschieben:** ziehe eine Aufgabe (oder eine Auswahl) aus Liste, Board oder Kalender auf ein Projekt oder auf **Eingang** in der Seitenleiste. Auf dem Telefon ist die Seitenleiste beim Ziehen verborgen: nutze dort das Aufgabenmenü.

**Überfällige Aufgaben.** Die Gruppe **Überfällig** hat eine Schaltfläche **Neu planen**, die allen ihren Aufgaben in einem Rückgängig-Schritt ein neues Datum gibt. Im Kalender liegen sie in einer Ablage über den Tagen: ziehe eine auf einen Tag oder auf eine Uhrzeit (auf dem Touchscreen lange drücken).

**Abonnierte Kalender (nur lesen).** **Einstellungen → Kalender** nimmt den ICS-Link eines Google-, Outlook-, Apple- oder jedes anderen Kalenders. Jeder Kalender hat eine Farbe aus derselben Palette oder eine eigene. Seine Termine erscheinen in der Kalenderansicht unter deinen Aufgaben: durchscheinende Blöcke in Woche, 3 Tagen und Tag, gedämpfte Chips im Monat und eine Liste in der Agenda des gewählten Tages. Klicke einen für die Einzelheiten. Es wird nichts zurückgeschrieben und nichts geht über einen Server: Obdoist lädt den Link direkt, höchstens alle 15 Minuten, solange Obsidian offen ist, und behält die letzte Kopie, wenn der Link ausfällt. Wiederkehrende Termine, Ausnahmen, gelöschte Vorkommen und Zeitzonen werden für die Tage auf dem Bildschirm aufgelöst. Der Link ist ein Geheimnis, denn wer ihn hat, kann diesen Kalender lesen. Er liegt im geheimen Speicher von Obsidian auf diesem Gerät, wenn Obsidian einen anbietet (1.11.4 und später), sonst in der `data.json` dieses Plugins; ein Vault, der auf ein anderes Gerät synchronisiert wird, fragt den Link erneut. Die geladene Kopie liegt in `ics-cache.json` im Plugin-Ordner. In Google Calendar ist der Link **Einstellungen → dein Kalender → Geheime Adresse im iCal-Format**; in Outlook **Einstellungen → Kalender → Freigegebene Kalender → Einen Kalender veröffentlichen** (manche Arbeitskonten sperren das Veröffentlichen); in Apple Kalender den Kalender öffentlich teilen und den `webcal`-Link kopieren.

**Gantt:** eine Zeile pro Aufgabe. Der Balken läuft vom frühesten aus Beginn `🛫` / Datum `⏳` bis zum spätesten aus Datum `⏳` / Frist `📅`, eine Aufgabe mit nur einem Datum ist also ein Balken von einem Tag, und eine mit Datum und Frist spannt dazwischen, mit einer Marke am Fristende und einer Raute auf dem Datum. Ziehe einen Balken, um alle seine Daten zu verschieben, ziehe den linken Rand für `🛫` oder den rechten für `📅`, klicke ihn, um die Aufgabe zu öffnen. Eine wiederkehrende Aufgabe hat keine Frist, ihr Balken läuft also nicht bis `📅` und hat keinen rechten Rand. Abhängigkeiten (`⛔` / `🆔`) werden als Pfeile von der blockierenden Aufgabe zur blockierten gezeichnet. Aufgaben ohne Datum stehen unten: klicke ihre Zeile, um ihnen ein Datum zu geben. Zoom nach Tagen, Wochen oder Monaten.

![Ein Projekt in der Gantt-Ansicht, mit Abhängigkeitspfeilen](screenshots/layout-gantt.webp)

## Kalendersynchronisation (Obdoist Pro)

> Obdoist Pro ist noch nicht verfügbar. Bis dahin zeigt **Einstellungen → Obdoist Connect** „Demnächst verfügbar“.

Verbinde Google Calendar oder Outlook auf deiner Kontoseite unter `connect.obdoist.com`, und schalte dann **Einstellungen → Aufgaben mit dem Kalender synchronisieren** ein. Aufgaben mit Datum, die den Filter erfüllen, den du wählst (oder alle), erscheinen als Termine in einem Kalender, den der Server in deinem Konto für jeden Vault anlegt, mit einem Namen wie **Obdoist · Arbeit**. Mit Uhrzeit (`⏰`) liegt der Termin zu dieser Zeit, ohne sie ist er ganztägig. Obdoist liest und ändert nur diese Kalender, nie die anderen. Die Termine reichen von einer Woche zurück bis 90 Tage voraus, höchstens 300.

- **Hin.** Jede synchronisierte Aufgabe bekommt eine `🆔` (die einzige neue Schreibung in deinen Notizen), damit ihr Termin ihr durch eine Umbenennung oder einen Umzug in eine andere Notiz folgt. Der Termin nimmt den Aufgabentitel, oder einen allgemeinen Block, wenn du das vorziehst; die Länge ist `⏱️` oder die Vorgabe, die du setzt; `🔔`-Erinnerungen werden die Erinnerungen des Termins (Google behält fünf pro Termin, Outlook eine, die nächste; der Rest bleibt bei Obdoist, ebenso alle einer Aufgabe ohne Uhrzeit). Der Termin hat die Farbe der Priorität und einen Link, der die Aufgabe in Obsidian öffnet. Eine erledigte Aufgabe bleibt, mit ☑️ vor dem Titel; eine abgebrochene verlässt den Kalender. Den Schalter auszuschalten entfernt die Termine.
- **Wiederkehrende Aufgaben.** Das Datum, auf dem die Aufgabe steht, ist ein eigener Termin, die Daten danach sind ein Serientermin. Erledigst du die Aufgabe, rücken beide weiter. Eine Aufgabe, die sich `when done` wiederholt, hat keinen Serientermin, weil ihr nächstes Datum noch nicht feststeht.
- **Zurück.** Verschiebst du einen Termin in der Kalender-App, änderst du seine Länge, seinen Titel oder seine Erinnerungen, oder machst du ihn ganztägig, folgt die Aufgabe (`⏳`/`📅`, `⏰`, `⏱️`, `🔔`, Titel), sobald Obsidian das nächste Mal offen ist, als ein Schritt **Rückgängig**, mit einem Hinweis, wie viele Aufgaben sich geändert haben. Hast du dieselbe Aufgabe inzwischen im Vault geändert, gewinnt der Vault, und der nächste Upload setzt den Termin zurück. Um eine Aufgabe zu erledigen, setze ☑️ (oder ✅) vor den Titel des Termins; entferne es, um sie wieder zu öffnen. Ein erledigtes Datum einer wiederkehrenden Aufgabe lässt sich vom Kalender aus nicht wieder öffnen. Löschst du den Termin, ändert sich die Aufgabe nicht: Sie bleibt dem Kalender fern, bis du ihr Datum oder ihre Uhrzeit änderst. Termine, die du von Hand in einem Obdoist-Kalender anlegst, werden ignoriert.
- **Mehrere Geräte.** Du kannst den Vault gleichzeitig am Computer und am Handy offen haben. Jede Kalenderänderung geht an nur eines davon, und nach dem Öffnen wartet Obdoist, bis Obsidian Sync fertig ist (höchstens zehn Minuten), bevor es etwas sendet. Schalte in Obsidian Sync die Synchronisierung der Einstellungen von Community-Plugins ein: Ohne sie zählt jedes Gerät als eigener Vault, und du bekommst zwei Kalender. Bei einem anderen Sync-Werkzeug kann Obdoist nicht erkennen, wann es fertig ist, und wartet nur 20 Sekunden.
- **Grenzen eines Serientermins.** Änderst du Uhrzeit oder Titel der ganzen Serie, folgt die Aufgabe. In Google erledigt ☑️ auf einem einzelnen fälligen Datum die Aufgabe; in Outlook markiere den Termin des aktuellen Datums. Jede andere Änderung an einem einzelnen Datum, an „diesem und allen folgenden“ oder an der Wiederholung selbst erreicht die Aufgabe nicht.
- **Erinnerungen.** Eine Aufgabe mit `🔔` kann dich aus dem Kalender, aus Obdoist oder aus beiden erinnern. **Erinnerungen synchronisierter Aufgaben** wählt: Kalender und Obdoist, nur der Kalender (Obdoist und die E-Mail bleiben still über diese Aufgaben, solange die Verbindung funktioniert) oder nur Obdoist (der Termin trägt keine).
- **Privatsphäre.** Für synchronisierte Aufgaben hält der Server den Titel, den du gewählt hast, bis er in den Kalender geschrieben ist, einen im Kalender geänderten Titel, bis das Plugin ihn übernimmt, sowie Beginn, Länge, Erinnerungen, Priorität, Wiederholung und ob sie erledigt ist, plus ein verschlüsseltes Token für die Kalender. Der Link im Termin enthält den Namen des Vaults und einen Code für die Aufgabe, nicht ihren Titel. Outlook fragt außerdem nach der Berechtigung, Postfacheinstellungen zu ändern: Obdoist nutzt sie nur, um seinen drei Prioritätskategorien eine Farbe zu geben. Hast du Outlook schon früher verbunden, verbinde es neu, um die Farben zu sehen. Trennen widerruft es. Siehe das README von Connect.

## Aufgabensyntax

| Zeichen                                              | Bedeutung                                                                          | Definiert von                                                        |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `⏳`                                                 | **Datum**: wann du die Aufgabe vorhast (das nutzen Heute, Demnächst und der Kalender) | Tasks (scheduled)                                                 |
| `📅`                                                 | **Frist**: das Datum, bis zu dem sie erledigt sein muss, als eigener Chip          | Tasks (due)                                                          |
| `🛫` `✅` `❌` `➕`                                  | Beginn, erledigt, abgebrochen, Erstellungsdatum                                   | Tasks                                                                |
| `🔺` `⏫` `🔼` `🔽` `⏬`                             | Priorität (P1, P2, P3, P4, P4)                                                     | Tasks                                                                |
| `🔁`                                                 | Wiederholung (`every day`, `every 2 weeks`, `every monday`…)                       | Tasks                                                                |
| `🆔` `⛔`                                            | Aufgaben-Id, blockiert von                                                         | Tasks                                                                |
| `🏁`                                                 | bei Erledigung                                                                     | Tasks (bleibt stehen, wird nicht gedeutet)                           |
| `⏰ 19:20`                                           | Uhrzeit                                                                            | Obdoist (nicht in Tasks)                                         |
| `⏱️ 1h30m`                                           | geplante Dauer                                                                     | Obdoist (nicht in Tasks)                                         |
| `🔔 1d,30m`                                          | Erinnerungen: wie lange vor Datum und Uhrzeit der Aufgabe (`0m` ist zu dieser Zeit) | Obdoist (nicht in Tasks)                                          |
| `👤 [[Ana López]]`                                   | zugewiesen: eine Mitgliedsnotiz                                                    | Obdoist (nicht in Tasks)                                             |
| `🧭 [[OBJ-03 - Health routine]]`                     | das Ziel, auf das diese Aufgabe oder Gewohnheit ausgerichtet ist (eins pro Zeile) | Obdoist (nicht in Tasks)                                             |
| `🎯 3`                                               | Male pro Woche oder Monat, mit `🔁 every week` / `🔁 every month` (eine flexible Gewohnheit) | Obdoist (nicht in Tasks)                                  |
| `^hb-3f9a2c`                                         | Block-Id, die eine wiederkehrende Aufgabe an ihr Gewohnheitsprotokoll bindet      | Obdoist (eine gewöhnliche Obsidian-Block-Id)                         |
| `- > Text`                                           | Beschreibung, als eingerückte untergeordnete Zeile                                 | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: Text`                  | Kommentar, als eingerückte untergeordnete Zeile                                    | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: 👤 [[Ana López]] Text` | Kommentar, von einem Mitglied signiert                                            | Obdoist          |

`🔽` und `⏬` sind beide P4, das ist auch die Priorität einer Aufgabe ohne Prioritätszeichen. Filter nennen das `p4`.

Eine begonnene Aufgabe wird `- [/] …` geschrieben (der Status „In Arbeit“ von Tasks). Markiere sie aus dem Menü **⋯** einer Aufgabe (**Starten** / **Stoppen**, auch in der Auswahlleiste), und ihr Kreis ist halb gefüllt; erledigen funktioniert wie sonst. Eine übergeordnete Aufgabe wird genauso gezeigt, sobald irgendeine Unteraufgabe darunter erledigt ist (und jede Aufgabe darüber); die Zeile bleibt `- [ ]`, bis du sie startest oder erledigst. Um nur begonnene Aufgaben zu sehen, schalte **Nur in Arbeit** im Menü **Ansicht** einer Ansicht ein, oder nutze `in progress` in einem benutzerdefinierten Filter (zum Beispiel `in progress & p1`).

**Abbrechen** (dasselbe Menü und die Auswahlleiste) schreibt `- [-] … ❌` mit dem heutigen Datum. Die Aufgabe verlässt die offene Liste, und **Abgebrochene anzeigen (n)** darunter holt diese Aufgaben zurück, so wie **Erledigte anzeigen** das mit fertigen tut. In **Heute** zeigt dieser Link die heute abgebrochenen. **Wiederherstellen**, oder der Kreis, bringt eine zurück zu `- [ ]`. Abbrechen schiebt eine wiederkehrende Aufgabe nicht auf ihr nächstes Datum (dafür **Diesmal überspringen**), und ihre Unteraufgaben bleiben, wie sie sind.

Obdoist folgt hier Todoist: das **Datum** ist `⏳` und die **Frist** ist `📅`. Eine Aufgabe, die nur `📅` hat (ältere Notizen, andere Werkzeuge), funktioniert weiter: dieses Datum gilt als ihr Datum, bis du sie bearbeitest, und wandert dann nach `⏳`. Eine wiederkehrende Aufgabe hat ein Datum und keine Frist. Eine Wiederholung zu wählen blendet die Frist aus und lässt beim nächsten Schreiben der Zeile `📅` weg, wenn schon ein Datum `⏳` da ist. Eine wiederkehrende Aufgabe, die nur `📅` hat, nutzt das weiter als ihr Datum.

`⏰`, `⏱️`, `👤` und `🔔` sind keine Tasks-Felder. Das Plugin Tasks liest Felder vom Ende der Zeile und stoppt bei Text, den es nicht kennt, deshalb schreibt Obdoist sie immer direkt nach dem Titel und die Standardfelder danach: `- [ ] Ana anrufen ⏰ 12:30 ⏱️ 30m 🔔 30m ⏫ ➕ 2026-11-10 📅 2026-11-11`. Unbekannte Zeichen werden nie entfernt. Ein Stück in `🔔`, das kein relativer Abstand ist (eine absolute Zeit in der Zukunft), bleibt stehen, wenn die Erinnerungen bearbeitet werden.

**Einstellungen → Erinnerungen bei neuen Aufgaben** schreibt die gewählten Abstände auf jede Aufgabe, die Obdoist anlegt und die ein Datum hat; eine Aufgabe ohne Datum bekommt keine. Schnell hinzufügen zeigt sie auf dem Chip, diese eine Aufgabe kann sie also ablegen. Leer fügt nichts hinzu. Ohne Uhrzeit an der Aufgabe nutzt eine Erinnerung **Uhrzeit der Erinnerungen** (09:00, wenn du sie nicht änderst). Solange Obsidian offen ist, zeigt eine fällige Erinnerung einen Hinweis und eine Systembenachrichtigung, auch die der letzten 12 Stunden, die verpasst wurden.

## Eine Aufgabe hinzufügen

![Schnelleingabe, die Datum, Priorität, Etikett, Projekt und Unteraufgabe aus dem getippten Text liest](screenshots/add-task.webp)

Schnell hinzufügen liest diese Zeichen aus dem, was du tippst:

| Getippt                              | Setzt                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `p1` … `p4`                          | Priorität. `p4` ist die niedrigste, wie kein Prioritätszeichen                                                |
| `#arbeit`                            | ein Etikett. Es bleibt im Titel                                                                                |
| `@projekt`                           | das Projekt                                                                                                    |
| `+ana`                               | die zugewiesene Person. Ein Name, der kein Mitglied ist, bleibt im Titel                                      |
| `~ziel`                              | das Ziel. `~gesundheit` trifft eine Zielnotiz über ein Wort oder ein Präfix; ein unbekannter Name bleibt im Titel |
| `/eltern`                            | eine Unteraufgabe dieser Aufgabe. Das letzte `/` gewinnt. Mit `@projekt` in der Zeile passt nur eine Aufgabe dieses Projekts |
| `tomorrow 5pm`, `next tuesday 11:30`, `every monday` | Datum, Uhrzeit und Wiederholung. Diese Wörter verlassen den Namen                                  |

Ein Projekt, ein Mitglied und eine übergeordnete Aufgabe passen über ein Präfix (`@web` findet Web launch, `+ana` findet Ana López). Setze einen Namen mit Leerzeichen in Anführungszeichen: `@"Web launch"`, `/"Die API entwerfen"`. `+` ist ein einzelnes Wort. `@5pm` und `@17:00` bleiben Uhrzeiten, außer ein Projekt heißt genau so.

**Im Namen behalten**, unter dem Feld, setzt die Datumsphrase zurück; Datum und Uhrzeit bleiben. Eine Aufgabe zu bearbeiten behält jedes Wort. Den Namen neu zu schreiben liest ihn wieder, und die Chips für Datum, Uhrzeit und Wiederholung folgen dem, was er sagt. Ein Chip, den du von Hand änderst, hält bis zum nächsten Umschreiben.

**Unteraufgaben und Abhängigkeiten, bevor du sie hinzufügst.** Neben den Chips hat Schnell hinzufügen **Unteraufgabe**, **Blockiert von** und **Blockiert**. Tippe eine Unteraufgabe und drücke Eingabe, um sie hinzuzufügen (noch einmal Eingabe für die nächste; Strg/Cmd+Eingabe fügt die Aufgabe hinzu). **Blockiert von** wählt offene Aufgaben, die zuerst erledigt sein müssen; **Blockiert** wählt offene Aufgaben, die auf die neue warten müssen. Nichts wird geschrieben bis **Aufgabe hinzufügen**: die Unteraufgaben stehen unter der neuen Aufgabe, und Obdoist gibt den beteiligten Aufgaben eine `🆔`, wenn sie keine haben, und schreibt die `⛔`-Links. Ein Paar, das aufeinander warten würde, direkt oder über andere Aufgaben, wird abgelehnt.

## Wenn eine Aufgabe die Zeile sprengt

Eine Aufgabe ist eine Zeile. Ein Absatz Kontext passt darunter als Beschreibung (`- >`) oder als Kommentar. Manche Aufgaben gehen darüber hinaus: ein Briefing, eine Spezifikation, eine Seite Notizen, die du verlinken, einbetten und für sich finden willst. Dieser Inhalt ist eine Notiz. Lass Datum, Priorität und zugewiesene Person auf der Zeile, und zeige mit dem Titel auf die Notiz:

```markdown
- [ ] [[Notizen zum Design-Treffen]] ⏫ ➕ 2026-11-10 ⏳ 2026-11-12
```

Der Wikilink ist ein gewöhnlicher Obsidian-Link. Klicke ihn, um die Notiz zu öffnen, fahre darüber, um sie vorzuschauen. In einer Aufgabenzeile stellt der Titel auch einen Markdown-Link, Inline-Code, **fett**, *kursiv*, ==hervorgehoben== und ~~durchgestrichen~~ dar. Sie schachteln sich, also behalten `==**fett**==`, `~~*kursiv*~~` und `==🔴***Text***==` jeden Stil. Der Aufgabendialog zeigt dieselbe Formatierung im Titel; klicke den Titel, um die Markierungen zu bearbeiten. Eine farbige Hervorhebung behält ihre Farbe: `==🔴dringend==` ist rot, und dasselbe für Orange, Gelb, Grün, Blau und Violett, Kreis oder Quadrat. Das Emoji wird nicht gezeigt. Der Aufgabendialog zeigt **Notiz öffnen**, sobald der Titel einen Wikilink enthält, ob der Link der ganze Titel ist oder neben anderen Wörtern steht (`Das Briefing prüfen [[Notizen zum Design-Treffen]]`). Das Kästchen zu markieren erledigt die Aufgabe; die Notiz bleibt, wo sie ist.

![Der Aufgabendialog, mit Unteraufgaben und Kommentaren](screenshots/task-detail.webp)

Aus dem Aufgabendialog oder aus Schnell hinzufügen stellt **Anhängen** Dateien in die Warteschlange. **Notiz erstellen**, der Schalter daneben, macht eine Notiz, auch wenn es keine Dateien gibt. Der Schalter bleibt verborgen, wenn der Titel schon eine Notiz verlinkt. Beim Speichern legt Obdoist die Notiz im Notizenordner an (`Obdoist/notes` als Vorgabe; **Einstellungen → Notizenordner**), wenn der Titel noch kein Wikilink ist, macht den Titel zu diesem Link und hängt die Dateien ans Ende. Die Dateien liegen in `files` in diesem Ordner (`![[Obdoist/notes/files/foto.png]]`). Verlinkt der Titel schon eine Notiz, kommen die Dateien zu dieser Notiz, wo immer sie liegt. Den Dialog abzubrechen schreibt nichts. Eine Aufgabe zu löschen fragt, ob ihre Notiz auch in den Papierkorb soll. Umfasst das Löschen mehrere verschiedene Notizen, kann jede für sich behalten oder verworfen werden. Eine Datei wird nur entfernt, wenn keine andere Notiz sie verlinkt.

## Mitglieder und Zugewiesene

Ein **Mitglied** ist eine Notiz im Mitgliederordner (Vorgabe `Obdoist/members`; der Notizname ist der Name; optionales Frontmatter `email`, `color`, `avatar`; unter **Einstellungen → Eigenschaft für die E-Mail des Mitglieds** nennst du eine andere Eigenschaft, falls die Adresse woanders steht). Weise eine Aufgabe mit `👤 [[Mitglied]]` zu, aus dem Aufgabendialog, dem Zeilenmenü oder Schnell hinzufügen. Aufgaben zeigen den Avatar des Mitglieds, Kommentare können von einem Mitglied signiert sein, und die **Ansicht** kann nach zugewiesener Person filtern und gruppieren.

`avatar` ist ein Wikilink oder ein Vault-Pfad zu einem Bild (`[[avatars/ana.jpg]]`) oder eine `https://`-URL. Ohne einen sind die Initialen des Mitglieds auf seiner Farbe der Avatar. Ein fehlendes Bild fällt auf die Initialen zurück.

Die Seite **Mitglieder** in der Seitenleiste verwaltet sie, ohne die Notizen zu öffnen. **+** legt ein Mitglied an; klicke eines, um **Name**, **Farbe** und **Avatar** zu bearbeiten (lade eines von deinem Gerät hoch, füge ein Bild ein, wähle eines aus dem Vault, oder füge eine `https://`-URL ein), mit einer Live-Vorschau. Die Farbauswahl ist die gemeinsame Palette; **Automatisch** behält eine aus dem Namen abgeleitete Farbe. Ein hochgeladenes oder eingefügtes Bild wird nach `files` im Mitgliederordner kopiert.

Den Namen zu ändern **benennt auch die Notiz um**, also folgt mit Obsidians „Interne Links automatisch aktualisieren“ jedes `👤 [[Name]]`. Ist diese Option aus, warnt Obdoist vorher. Anderes Frontmatter (`email`, `role`…) und der Text der Notiz werden nie angefasst. „Ich“, jeder gespeicherte Ansichtsfilter für Zugewiesene und das `assigned: "Name"` in benutzerdefinierten Filtern folgen einer Umbenennung, im selben Rückgängig-Schritt. Ein Teil eines Namens (`assigned: ana`) folgt nur, wenn er dieses Mitglied allein traf und aufhören würde zu passen; hat er auch andere Mitglieder getroffen, bleibt er, wie du ihn geschrieben hast.

Das Menü **⋯** setzt oder löscht **Ich**, öffnet die Notiz und löscht das Mitglied. Die Notiz geht in den Papierkorb, und die Bestätigung sagt, wie viele Aufgaben und Kommentare es erwähnen. Die behalten den Namen, ohne Link.

In **Einstellungen → Ich (dein Standardmitglied)** tippst du deinen Namen: hat ihn kein Mitglied, legt Obdoist deine Mitgliedsnotiz an. „Ich“ signiert deine Kommentare als Vorgabe und speist **Mir zugewiesen**, die Ansichtsoption **Ich** und die Abfrage `assigned: me`.

## Mehrere Aufgaben auf einmal bearbeiten

Halte **Cmd/Strg** und klicke eine Aufgabe, um sie auszuwählen, oder **Umschalt**-klicke, um den Bereich seit der letzten auszuwählen. Auf dem Touchscreen (oder mit der Maus) nutze die Schaltfläche **Auswählen** in der Kopfzeile, oder **Auswählen** im Menü **⋯** einer Aufgabe: die Kreise werden zu Auswahlkästchen, und unten erscheint eine Leiste mit **Alle auswählen**, **Erledigen / Wieder öffnen**, **Datum**, **Priorität**, **Etiketten**, **Zugewiesen an**, **Projekt** und **Löschen**. Ein Rechtsklick auf eine ausgewählte Aufgabe öffnet dieselben Aktionen als Menü. **Esc** (oder ✕) verlässt die Auswahl.

Erledigen überspringt Aufgaben, die von einer unfertigen Abhängigkeit blockiert sind, und sagt, wie viele es übersprungen hat. Etiketten zeigen ein Kästchen pro Etikett: angehakt, wenn jede ausgewählte Aufgabe es hat, ein Strich, wenn nur manche. Eine Aufgabe zu verschieben oder zu löschen nimmt ihre Unteraufgaben mit, eine Unteraufgabe, die zusammen mit ihrer übergeordneten Aufgabe ausgewählt ist, wird also nicht zweimal angefasst. Funktioniert in Liste, Board und Kalenderagenda; die Änderungen werden eine Aufgabe nach der anderen geschrieben, und die ganze Charge ist ein Schritt für **Rückgängig**.

## Rückgängig

Jede Änderung durch das Plugin (erledigen, bearbeiten, verschieben oder löschen einer Aufgabe, Sammeländerungen, eine Aufgabe hinzufügen, Projekte, Abschnitte, Mitglieder) zeigt für ein paar Sekunden einen Hinweis mit einer Schaltfläche **Rückgängig**. Der Befehl **Letzte Änderung rückgängig machen** geht weiter zurück, eine Aktion nach der anderen (die letzten 30 bleiben, solange Obsidian offen ist). Rückgängig setzt die betroffenen Notizen so zurück, wie sie waren, aber nur, wenn sich seit der Aktion keine geändert hat: hast du oder eine Synchronisation eine inzwischen bearbeitet, wird nichts angefasst, und dir wird gesagt, warum. Änderungen, die du direkt in den Notizen machst, gehören nicht zu diesem Verlauf.

## Gewohnheiten

Jede wiederkehrende Aufgabe (`🔁`) ist eine Gewohnheit. Wenn du eine zum ersten Mal erledigst, gibt Obdoist der Zeile eine Block-Id (`^hb-3f9a2c`, auf jedes Vorkommen kopiert) und legt eine Protokollnotiz im Gewohnheitenordner an (`Obdoist/habits` als Vorgabe; siehe **Einstellungen → Gewohnheitenordner**, leer lassen schaltet das Protokoll aus). Die Aufgabe bleibt eine Zeile; das Protokoll hält eine Zeile pro Tag:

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

`✅` ist erledigt und `⏭` ist absichtlich übersprungen; ein Tag, den der Plan verlangte und der keine Zeile hat, ist verpasst. Eine Aufgabe zu erledigen fügt heute hinzu, sie wieder zu öffnen nimmt diesen Tag zurück, und **Diesmal überspringen** (Aufgabenmenü) schiebt eine wiederkehrende Aufgabe auf ihr nächstes Datum und protokolliert den übersprungenen Tag. Der Plan wird mit dem Tag behalten, an dem er zu gelten begann, `every day` in `every weekday` zu ändern schreibt also die Vergangenheit nicht um. Das erste Protokoll zählt auch die früheren Erledigungen derselben wiederkehrenden Aufgabe in derselben Notiz. Die Aufgabe umzubenennen spaltet ihren Verlauf nicht: die Block-Id ist die Identität. Protokolle sind gewöhnliche Notizen, du kannst sie von Hand bearbeiten oder aus anderen Werkzeugen abfragen. Rückgängig deckt die Aufgabe und ihr Protokoll in einem Schritt.

**Flexible Gewohnheiten.** `🔁 every week` plus `🎯 3` (öffne **Flexibles Ziel** im Wiederholungsmenü, oder **Benutzerdefiniert…**, und setze die Zahl — oder tippe `3`) heißt „dreimal pro Woche“ (oder pro Monat, von 1 bis zu einem Haken am Tag). Jeder Haken protokolliert heute, und die Zeile zeigt `2/3`; ist das Ziel erreicht, wird die Aufgabe erledigt und rückt an den Anfang der nächsten Woche oder des nächsten Monats. Denselben Tag noch einmal anzuhaken nimmt es zurück. Wochen beginnen an dem Tag, der in den **Einstellungen** steht.

Die Seite **Gewohnheiten** beginnt mit **Heute**: die Gewohnheiten, die heute oder früher fällig sind, wie viele davon erledigt sind, und je ein Kreis, der dasselbe tut wie das Erledigen der Aufgabe (noch einmal drücken nimmt es zurück). Danach folgen die übrigen Gewohnheiten und zuletzt die beendeten oder die ohne Aufgabe. Jede Zeile zeigt ihre Regel, bei einer flexiblen Gewohnheit eine Zählung wie `2/3 diese Woche`, die Serie, die Erledigungsquote von 30 Tagen und die letzten Wochen. Öffne eine Gewohnheit für ihren Verlauf über 12 Monate, die Erledigung über 30 Tage (verglichen mit den 30 davor), 90 Tage und 12 Monate, ein Muster nach Wochentag und einen Trend pro Woche, oder pro Monat, wenn sie nach Monaten zählt. Wähle einen Tag im Verlauf, um ihn als **Erledigt**, **Übersprungen** oder **Leer** zu markieren, so füllst du einen Tag, den du vergessen hast; die Pfeile in diesem Menü oder auf der Tastatur wechseln zwischen den Tagen. Ein Tag vor heute ändert nur das Protokoll.

Ein Tag gilt als erfüllt, wenn die Gewohnheit vor dem nächsten vorgesehenen Mal erledigt wird: Eine Montagsgewohnheit, die am Dienstag erledigt wird, ist erfüllt, und der Montag erscheint als *an einem anderen Tag erledigt*. Erledigst du sie davor noch einmal, ist das nächste Mal schon erfüllt. `when done` zählt ab dem letzten Mal. Eine Serie zählt Tage, Male oder die Wochen oder Monate einer flexiblen Gewohnheit und beginnt neu, wenn eine Gewohnheit von einem zum anderen wechselt; übersprungene Tage brechen sie nicht, sie senken, was eine flexible Woche oder ein flexibler Monat verlangt, und ein Zeitraum, den die Gewohnheit nur teilweise abdeckte, gilt nicht als verpasst. Eine Gewohnheit, die auf ein Ziel zeigt, zeigt dieses Ziel in der Zeile; sie zu erledigen ändert den Fortschritt des Ziels nicht.

![Die Seite Gewohnheiten, mit den letzten Tagen jeder Gewohnheit](screenshots/habits.webp)

![Eine Gewohnheit mit 12-Monats-Heatmap, Erfüllungsquoten und Wochentrend](screenshots/habit-detail.webp)

## Ziele

Ein Ziel ist eine Notiz, kein Projekt. Das Projekt ist, wo die Zeile lebt; das Ziel ist, wofür sie da ist. Eine Aufgabe hat höchstens ein Ziel, und keins zu haben ist in Ordnung.

Zielnotizen leben in `Obdoist/goals` (**Einstellungen → Ziele-Ordner** kann woandershin zeigen). Obdoist liest diesen Ordner rekursiv und behält die Notizen, deren Frontmatter `type: goal` sagt, oder die das Etikett `goal` tragen. Es liest `status` (`active`, `paused`, `completed`, `abandoned`), `area`, `why`, `assignee`, `horizon`, `start`, `end` und `focus` (`true`). Kontrollkästchen in einer Zielnotiz bleiben in der Notiz; sie sind keine Aufgaben.

Der Link wird auf die Zeile geschrieben, so wie eine zugewiesene Person, und er kann neben einer Zahl für eine flexible Gewohnheit stehen:

```markdown
- [ ] [[Kettlebell]] #health 🧭 [[OBJ-03 - Health routine]] 🎯 3 🔁 every week
```

Die Zeile ist die Quelle der Wahrheit. Ein Gewohnheitsprotokoll kopiert `goal:` in sein Frontmatter, so wie es `project:` kopiert.

**+** auf der Ziele-Seite legt ein Ziel in diesem Ordner an. Der Dialog bearbeitet Name, Status, Zuweisung, Bereich, Warum, Horizont, Daten, Fokus und Titelbild. **Lebensbereich** schlägt die Bereiche vor, die andere Ziele und Bereichsnotizen schon nutzen, während du tippst (oder alle, wenn das Feld leer ist); ein Name, der nicht auf der Liste steht, wird so angelegt, wie du ihn geschrieben hast. **Horizont** ist eine Liste (Monat, Quartal, Halbjahr, Jahr): einen zu wählen füllt **Ende** aus **Beginn** (ein Quartal ab dem 1. September endet am 30. November), wenn Ende leer ist oder so gefüllt wurde, und ein Datum, das du getippt hast, bleibt stehen. Ein neues Ziel hat weder Horizont noch Daten, bis du sie setzt, und **Kein Horizont** nimmt die Daten zurück, die ein Horizont gefüllt hat. **Zugewiesen an** ist ein Mitglied, wie bei einer Aufgabe: es wird als `assignee: "[[Ana López]]"` gespeichert und erscheint als Avatar auf der Karte, der Zielseite und im Gantt. Die Ansicht kann Ziele nach Horizont gruppieren. Das Titelbild ist der Frontmatter-Schlüssel `cover`: ein Wikilink zu einem Vault-Bild oder eine `https://`-URL. Es erscheint auf der Karte und auf der Zielseite. Ziehe die Vorschau des Titelbilds im Dialog, um zu wählen, welcher Teil des Bildes zu sehen ist; die Wahl wird als `cover-position` gespeichert (zum Beispiel `"30% 70%"`) und auf der Karte und der Zielseite genutzt, und ein anderes Bild beginnt wieder zentriert. Der lange Text lebt in der Markdown-Notiz. Ein Ziel umzubenennen schreibt `🧭 [[…]]` auf Aufgabenzeilen und `goal:` in Gewohnheitsprotokollen um. Ein hochgeladenes oder eingefügtes Titelbild wird nach `files` im Zielordner kopiert.

**Ziele** in der Seitenleiste zeigt zuerst die Ziele **Im Fokus** (bis zu drei, mit `focus: true`; ist ein Fokus gesetzt, treten die anderen aktiven Ziele zurück), dann den Rest nach Bereich gruppiert. Pausierte sind gedämpft. Erledigte und aufgegebene bleiben in einem geschlossenen Block. Öffne ein Ziel für seine Aufgaben, mit **Aufgabe hinzufügen** am Ende der Liste (es legt die Zeile in dem Projekt an, das du wählst, schon verlinkt) und **Bestehende zuordnen** daneben. Diese Suche listet Aufgaben, die noch nicht bei diesem Ziel sind, offene ohne Ziel zuerst; klicke eine, um `🧭` auf ihre Zeile zu schreiben, und das Popover bleibt offen, damit mehrere zugeordnet werden können. Danach kommen seine Gewohnheiten, mit Serie und 30-Tage-Quote. Die zwei Symbole oben rechts auf der Seite eines Ziels öffnen die Notiz in Obsidian (das Markdown) und bearbeiten das Ziel.

![Die Seite Ziele: Ziele im Fokus, mit Fortschrittsbalken, und pausierte Ziele](screenshots/goals.webp)

Die Ziele-Seite zeigt ihre Karten in einem Raster: eine Spalte auf einem Telefon im Hochformat, zwei oder drei im Querformat oder in einem breiten Bereich. Die Schaltfläche **Ansicht** (oben rechts, wie in den Aufgabenansichten) gruppiert sie nach Bereich, Status, Horizont oder zugewiesener Person, oder gar nicht, sortiert nach Name, Enddatum, Beginndatum oder Fortschritt in beide Richtungen (oder **Manuell**: jede Karte hat dann einen Griff, um sie neben eine andere Karte desselben Abschnitts zu ziehen, und die Reihenfolge wird gemerkt, auch im Gantt), setzt die Spaltenzahl (oder lässt sie automatisch) und filtert auf einen Bereich oder eine zugewiesene Person (auch **Ich** und **Nicht zugewiesen**). Die Wahl wird gemerkt. Die erste Schaltfläche des Menüs schaltet **Karten** auf **Gantt**: jedes Ziel wird ein Balken von seinem `start` bis zu seinem `end` (ein Ziel mit einem Datum ist ein Balken von einem Tag, eines ohne Daten steht unter *Ohne Datum*), der gefüllte Teil des Balkens ist sein Fortschritt, und ein Balken nach seinem Ende, der nicht erledigt ist, wird rot. Die Zeitleiste nimmt dieselbe Gruppierung, Sortierung und dieselben Filter, hat Skalen für Tag, Woche und Monat und eine Schaltfläche **Heute**, und du kannst einen Balken ziehen, um das Ziel zu verschieben, oder einen Rand, um `start` oder `end` in der Notiz zu ändern. Klicke einen Balken oder einen Namen, um das Ziel zu öffnen. Nach Status gruppiert steht jedes Ziel unter Aktiv, Pausiert, Erledigt oder Aufgegeben; sonst sind die Ziele die aktiven. Pausierte, erledigte und aufgegebene Ziele sind verborgen; **Pausierte anzeigen (N)**, **Erledigte anzeigen (N)** und **Aufgegebene anzeigen (N)** unter den Zielen (in den Karten und im Gantt) listen sie, jedes in seinem Abschnitt, und **Ausblenden** legt sie wieder weg. Die Wahl wird gemerkt.

**Schlüsselergebnisse** stehen auf der Seite des Ziels: hake eines ab, klicke es, um es umzuformulieren, ziehe sein Kästchen, um die Reihenfolge zu ändern, entferne es, oder drücke **Schlüsselergebnis hinzufügen** unten und tippe ein neues. Sie bleiben als Kästchen unter einer Überschrift `## Key results` in der Notiz, du kannst sie also auch dort bearbeiten. Die Schaltfläche **ⓘ** neben dem Titel der Seiten Ziele und Gewohnheiten, und neben *Schlüsselergebnisse* auf der Seite eines Ziels, öffnet eine kurze Erklärung, wie sich Schlüsselergebnisse, Aufgaben und Gewohnheiten unterscheiden.

![Die Seite eines Ziels mit Titelbild, Schlüsselergebnissen und verknüpften Aufgaben](screenshots/goal-detail.webp)

Die Schlüsselergebnisse sind die Schlagzeile des Ziels (der dickste Balken, mit einem kräftigeren Prozentsatz daneben). Darunter, als zwei dünne Balken, zeigt jedes Ziel zwei weitere Maße, wenn es etwas zu zählen hat: **Aufgaben** (erledigt von allen Aufgaben des Ziels, ohne Gewohnheiten und abgebrochene) und **Gewohnheiten** (die mittlere 30-Tage-Erledigungsquote seiner Gewohnheiten). Ein drittes, **Zeit**, zeigt, wie viel der Zeit zwischen `start` und `end` vergangen ist und wie viel bleibt (aktive Ziele mit beiden Daten). Unter einem Monat zählt es Tage; ab einem Monat sagt es Monate und Tage (`noch 3 Monate und 12 Tage`), und ab einem Jahr Jahre und Monate. Ist die Karte dafür zu schmal, fällt es auf die Zahl der Tage zurück. Eine kleine Marke auf dem Balken der Schlüsselergebnisse zeigt denselben Punkt, eine Füllung, die vor der Marke stehen bleibt, liegt also hinter dem Kalender. Die Füllung nimmt die Farbe dieses Abstands: grün innerhalb von 10 Punkten vom Kalender oder davor, orange bis 25 Punkte dahinter, und rot darüber hinaus oder sobald das Enddatum unerledigt verstrichen ist. Aufgaben und Gewohnheiten nutzen dieselben Farben gegen denselben Punkt, und die Gantt-Füllung auch; der Zeitbalken bleibt grau. Nur die Schlüsselergebnisse sind der *Fortschritt*, nach dem die Ansicht sortiert und mit dem der Gantt seine Balken füllt.

**Fortschritt** ist der Anteil erledigter Schlüsselergebnisse: die Kästchen unter dieser Überschrift (`[x]` erledigt, `[-]` fallengelassen und nicht gezählt). Ein offenes, das auf `(3/5)` endet, zählt als drei Fünftel. Aufgaben bewegen ihn nicht. Ein Ziel ohne Schlüsselergebnisse zeigt keinen Prozentsatz, und an seiner Stelle steht die 30-Tage-Quote seiner Gewohnheiten.

**Entscheidungen.** Ein aktives Ziel, das innerhalb von 30 Tagen endet (oder schon geendet hat), zeigt wann. Liegt es außerdem unter 60 % erledigt, oder hinter seinem Ende, sagt die Karte das und bietet **Pausieren** und **Loslassen**. Ein Ziel ist *still*, wenn es keine Aufgabe mit Datum innerhalb von 21 Tagen hat, keine in dieser Zeit erledigt wurde und kein Eintrag in seinem `## Review log` (`- **2026-11-12:** …`) in den letzten 45 Tagen steht; es bekommt dieselben zwei Schaltflächen.

**Bereiche.** Eine Notiz im Ziele-Ordner mit `type: area` und einer Zeile `direction:` zeigt diese Zeile unter dem Namen des Bereichs. Der Name der Notiz ist der Bereich, außer sie setzt `area:`.

Derselbe Chip steht in der Zeile, im Aufgabendialog, in Schnell hinzufügen (`~`) und in der Auswahlleiste. **Gruppierung** nach Ziel, und filtern mit `goal`, `!goal` oder `goal:`. **Übersicht** fügt einen Streifen für die laufende Woche hinzu: jedes aktive Ziel, die datierten Aufgaben und Gewohnheiten, die darauf zeigen, dann die datierten Aufgaben, die auf keins zeigen. Ein aktives Ziel ohne etwas in dieser Woche ist der Hinweis. Eine Gewohnheit abzuhaken bewegt den `Fortschritt` nicht.

## Projekte archivieren

Ein Projekt ist eine Notiz im Projekte-Ordner (lege eines mit dem **+** neben **Meine Projekte** an, oder füge dort einfach eine Notiz hinzu). Setze `status: done` oder `status: archived` in seinem Frontmatter (oder nutze die Archiv-Schaltfläche in der Kopfzeile des Projekts), und es verlässt die Seitenleiste, und seine Aufgaben erscheinen nicht mehr in Heute, Demnächst, Etiketten und Filtern. Nichts wird gelöscht: das Projekt bleibt erreichbar unter **Filter und Etiketten → Archivierte Projekte**, aus der Suche und aus **Erledigt**. Entferne die Eigenschaft (oder drücke **Projekt wiederherstellen**), um es zurückzuholen. Andere Werte wie `wip` oder `todo` werden ignoriert.

## Die Seitenleiste umordnen

Projekte und die an die Seitenleiste gehefteten Filter und Etiketten beginnen in alphabetischer Reihenfolge. Ziehe eine Zeile mit der Maus, um sie vor oder hinter eine andere zu setzen, oder öffne ihr Menü **⋯** (langes Drücken auf dem Touchscreen) und wähle **Nach oben** / **Nach unten**. Projekte bewegen sich nur unter ihren Geschwistern: um den Elternteil eines Projekts zu ändern, nutze **Verschieben nach…**. Gespeicherte Filter lassen sich auch unter **Filter und Etiketten → Benutzerdefinierte Filter** verschieben. Die Reihenfolge wird auf jedem Gerät gemerkt; was du noch nicht bewegt hast, folgt dem Alphabet.

## Projektfarben

Öffne das Menü **⋯** eines Projekts in der Seitenleiste und wähle **Bearbeiten**. Der Dialog ändert Name und Beschreibung, und darunter nutzt **Farbe** dieselbe Auswahl wie ein benutzerdefinierter Filter: den Akzent, Rot, Orange, Blau und Grau, plus Beere, Gelb, Oliv, Grün, Minze, Petrol, Himmelblau, Blau, Violett, Traube, Rosa und Taupe. **Eigene Farbe** wählt jede Farbe. Eine eigene Farbe wird gespeichert und als **Meine Farben** in jeder Farbauswahl gezeigt (Projekte, Etiketten, Filter, Mitglieder und Kalender); Rechtsklick entfernt eine, oder verwalte sie unter **Einstellungen → Gespeicherte Farben**. Die Farbe liegt in der Notiz des Projekts (`color: berry` oder `color: "#e5527a"`), sie reist also mit dem Vault. Namen, die schon in Gebrauch sind (`accent`, `p1`, `p2`, `p3`, `gray`), bleiben, wie sie sind. **Standard** entfernt sie. Die Farbe wird geschrieben, wenn du den Dialog speicherst.

Der Name ist das Projekt. Unterprojekte bleiben darunter (`parent:` folgt), Gewohnheitsprotokolle behalten das Projekt, und die gespeicherte Ansicht, die Reihenfolge der Seitenleiste und Filterabfragen, die es nennen, folgen auch. Die Aufgaben sind Zeilen der Notiz, sie ziehen also mit. Ein Name, den ein anderes Projekt schon hat, wird abgelehnt. `\ / : * ? " < > | # ^ [ ]` können nicht Teil eines Namens sein.

Eine Projektbeschreibung ist der einfache Absatz unter `# Tasks`, dieselbe Art Absatz, den ein Abschnitt unter seiner Überschrift behält. Sie steht unter dem Projekttitel; klicke sie, um sie zu bearbeiten. Ein neues Projekt kann mit einer beginnen.

## Unterprojekte

Ein Projekt kann in einem anderen liegen. Öffne das Menü **⋯** eines Projekts in der Seitenleiste und wähle **Neues Unterprojekt…**, oder **Verschieben nach…**, um ein vorhandenes Projekt unter ein anderes zu setzen (oder zurück auf die **Oberste Ebene**). Die Hierarchie lebt in der Notiz des Projekts, als Link in seinem Frontmatter:

```yaml
---
parent: "[[Web launch]]"
---
```

Du kannst diese Eigenschaft auch von Hand schreiben. Die Verschachtelung ist nur organisatorisch: Unterprojekte sind unter ihrem Elternteil in der Seitenleiste eingerückt, die einen Chevron zum Einklappen hat und einen Zähler, der die offenen Aufgaben von allem darunter zusammenzählt. Ein Unterprojekt zeigt einen Pfad über seinem Titel. Ein Elternteil zu öffnen zeigt **nur seine eigenen Aufgaben**, nie die seiner Unterprojekte.

- **Archivieren** eines Projekts archiviert auch die Unterprojekte darunter. Der Hinweis eines so archivierten Unterprojekts bietet an, das Projekt darüber wiederherzustellen.
- **Löschen** eines Projekts hebt seine Unterprojekte zu seinem Elternteil (oder auf die oberste Ebene); nur seine eigene Notiz und seine Aufgaben gehen in den Papierkorb.
- Ein Projekt kann nicht unter sich selbst oder unter eines seiner eigenen Unterprojekte gelegt werden. Zeigt eine Notiz auf einen Elternteil, den es nicht gibt, wird das Projekt auf der obersten Ebene gezeigt.

## Abschnitte

Abschnitte sind Überschriften ab Ebene 2 (`##`, `###`, …). Eine Überschrift der Ebene 1 gruppiert keine Aufgaben; eine neue Projektnotiz beginnt mit `# Tasks`, und der Absatz unter dieser Überschrift ist die Beschreibung des Projekts. Aufgaben unter einer Überschrift gehören zu diesem Abschnitt bis zur nächsten Überschrift. Aus der Abschnittskopfzeile kannst du einen hinzufügen, ihn umbenennen und seine Beschreibung bearbeiten, das ist der einfache Absatz unter der Überschrift. Bewege ihn nach oben oder unten unter Abschnitten derselben Ebene (auf dem Board nach links oder rechts), oder ziehe die Kopfzeile. Einen Abschnitt zu löschen entfernt die Überschrift. Die Aufgaben bleiben im Projekt.

Ohne andere Gruppierung nutzt das Board diese Abschnitte als seine Spalten.

## Etiketten

Ein Etikett ist ein `#name` auf der Aufgabenzeile. **Filter und Etiketten** listet sie. Hefte eines an die Seitenleiste für eine Zahl offener Aufgaben, und töne es aus derselben Palette wie ein Projekt oder mit einer eigenen Farbe.

**Umbenennen** schreibt das Etikett auf jeder Aufgabe um. Gibt es den neuen Namen schon, wechseln die Aufgaben zu diesem Etikett. Anheftung, gespeicherte Filter und die Farbe folgen dem neuen Namen. Eine Farbe, die das Ziel schon hat, bleibt.

## Benutzerdefinierte Filter

Lege eigene Filter unter **Filter und Etiketten → Benutzerdefinierte Filter → +** an, mit einer Abfrage im Stil von Todoist. Hefte einen Filter an die Seitenleiste für einen Live-Zähler. Die Schlüsselwörter der Abfrage sind immer Englisch; die Vorschlags-Chips unter dem Feld werden in deiner Sprache gezeigt und fügen den englischen Begriff ein, wenn du sie anklickst.

![Der Dialog für einen neuen Filter, mit Abfrage, Vorschlags-Chips und Farbe](screenshots/filters.webp)

Ein Filter ist eine Notiz im Filterordner (**Einstellungen → Filterordner**, Vorgabe `Obdoist/filters`), eine Notiz pro Filter:

```yaml
---
type: filter
id: k7m2pqa1
query: "p1 & (today | overdue)"
color: p1
---
Optionale Beschreibung für das Team.
```

Der Name der Notiz ist der Name des Filters (eine Eigenschaft `name` wird nur hinzugefügt, wenn der Name ein Zeichen enthält, das ein Dateiname nicht darf). `id` ist stabil: benenne die Notiz um, und Anheftung, Reihenfolge und Ansicht, die über die `id` gehen, bleiben. Du kannst einen Filter aus dem Dialog oder von Hand in der Notiz anlegen oder bearbeiten; eine Notiz ohne `type: filter`, eine `id` und eine `query` (eine, die Sync noch nicht fertig geliefert hat) wird ignoriert. Ein Projekt, ein Etikett oder ein Mitglied umzubenennen schreibt die Abfragen um, die es nennen, im selben Rückgängig-Schritt.

Weil Filter Notizen sind, teilt ein mit Obsidian Sync geteilter Vault sie, und zwei Personen, die verschiedene Filter bearbeiten, überschreiben einander nie (Sync führt Notizen zusammen, ersetzt eine Einstellungsdatei aber im Ganzen). Enden zwei Notizen mit derselben `id` (Sync behält beide, wenn zwei Geräte dieselbe Datei ändern), nutzt Obdoist die zuletzt bearbeitete und sagt, welche es ignoriert hat. Was persönlich ist, bleibt in der `data.json` des Plugins auf jedem Gerät: ob ein Filter an die Seitenleiste geheftet ist (ein Filter, den jemand anders angelegt hat, beginnt ohne Heftung), die Reihenfolge der Seitenleiste, die Ansicht eines Filters und der Filter, der Aufgaben für die Kalendersynchronisation auswählt.

Filter, die eine ältere Version in `data.json` gespeichert hat, werden Notizen, wenn diese Version zum ersten Mal startet. Ein Filter, der schon eine Notiz mit seiner `id` hat, wird nicht noch einmal geschrieben, und `data.json` lässt sie erst fallen, wenn jede Notiz an ihrem Platz ist.

| Art               | Begriffe                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Datum (`⏳`)      | `today`, `tomorrow`, `overdue`, `no date`, `7 days` (oder `next 7 days`), `date:`, `before:`, `after:` (ISO oder natürliche Sprache) |
| Frist (`📅`)      | `deadline` (oder `with deadline`), `no deadline`, `overdue deadline`, `deadline:`, `deadline-before:`, `deadline-after:`      |
| Priorität         | `p1` … `p4`                                                                                                                    |
| Etiketten / Projekte | `#etikett`, `/projekt`, `/"mit leerzeichen"`, abschließendes `*` als Platzhalter, `/inbox`                                 |
| Personen          | `assigned`, `unassigned`, `assigned: ana` (ein Wort des Namens; Namen mit Leerzeichen in Anführungszeichen), `assigned: me`  |
| Ziele             | `goal` (hat eins), `!goal` (keins), `goal: name` (ein Wort der Notiz)                                                         |
| Zustand           | `in progress`, `blocked`, `recurring`, `subtask`, `time` (hat eine Uhrzeit), `description`, `completed`, `cancelled`         |
| Text              | `"eine phrase"`, `search: wort`                                                                                               |
| Operatoren        | `&` / `and`, `\|` / `or`, `!` / `not`, Klammern                                                                               |

Beispiele: `p1 & (today | overdue)` · `#work & !blocked` · `/"Web launch" & after: friday` · `deadline & overdue deadline` · `7 days & p1 | p2` (UND bindet enger als ODER).

Filter liefern nur offene Aufgaben, außer die Abfrage enthält `completed` oder `cancelled`.

## KI-Clients

Obdoist kann einem KI-Client antworten (Cursor, Claude und allem anderen, das MCP spricht) mit denselben Aufgabenoperationen wie die App: heute, überfällig, erledigen, eine Gewohnheit überspringen, einen Kommentar hinzufügen. Es gibt dem Modell die Notiz nicht zum Umschreiben.

Es bleibt aus, bis **Einstellungen → KI-Zugang** an ist. Diese Einstellung ist in der Desktop-App. Obdoist hört dann nur auf diesem Computer, mit einem Token. **Konfiguration kopieren** legt Adresse und Token in die Zwischenablage; füge das einmal in die MCP-Einstellungen des KI-Clients ein. Die App muss offen sein. Beende Obsidian, und der Client hat niemanden, den er rufen kann.

Der Servername enthält den Vault-Namen, und jeder Vault behält seinen eigenen Port. Öffne zwei Vaults und füge einen MCP-Eintrag pro Vault hinzu, mit dem Block, der aus diesem Vault kopiert wurde. Sie bearbeiten nicht die Notizen des anderen. Sind beide Einträge im selben Chat aktiv, wähle den Server, dessen Name zum Vault passt, den du meinst.

## Netz und Privatsphäre

**Netz.** Obdoist kontaktiert das Internet in zwei Fällen, beide optional und aus, bis du sie einrichtest: die ICS-Links, die du unter **Einstellungen → Kalender** hinzufügst und die von der Adresse geladen werden, die du angegeben hast, und `https://connect.obdoist.com`, sobald du dich bei einem Obdoist-Pro-Konto anmeldest (der Erinnerungsplan und, wenn du sie einschaltest, die oben beschriebene [Kalendersynchronisation](#kalendersynchronisation-obdoist-pro)). Sonst verlässt nichts das Gerät.

Erinnerungen, solange Obsidian offen ist, bleiben auf dem Gerät. Obdoist Pro, kostenpflichtig über Paddle, ist optional: mit einem angemeldeten Konto kann das Plugin einen 48-Stunden-Plan aus Titeln, Uhrzeiten und Projekten hochladen, damit ein separater Server sie per E-Mail schickt, wenn die App geschlossen ist. Dateipfade, Notiztext und Kommentare bleiben im Vault. Die Namen deiner Mitgliedsnotizen und ihre Eigenschaft `email` werden ebenfalls hochgeladen, damit die Seite Vaults deines Kontos deine Mitglieder auflistet und beim Einladen die Adresse einträgt; niemand bekommt eine E-Mail, bis du auf Einladen klickst. Ein Konto lässt sich aus mehreren Vaults verbinden: jeder Vault behält eine zufällige Id in seinen eigenen Einstellungen, und der Server ersetzt nur die Erinnerungen dieses Vaults, ein zweiter Vault löscht also den ersten nicht.

## Hinweis zur Unterstützung

Wenn eine Gewohnheit eine Serie von 7 vorgesehenen Tagen erreicht, oder nachdem 50 Aufgaben erledigt sind, zeigt Obdoist einmal einen Hinweis zur Unterstützung in der Ansicht, mit Links zu [GitHub Sponsors](https://github.com/sponsors/christenbc) und [Buy Me a Coffee](https://buymeacoffee.com/christen.bc). Schließt du ihn, oder folgst du einem der Links, verschwindet der Hinweis und kommt nicht wieder. Die Einstellungen zeigen denselben Hinweis immer unten.

## Entwicklung

```bash
npm install
npm run build   # Typprüfung und Bündeln nach main.js
npm test        # vitest
npm run dev     # Beobachtungsmodus (zusammen mit dem Plugin Hot Reload)
```

Kopiere `main.js`, `manifest.json` und `styles.css` nach `<vault>/.obsidian/plugins/obdoist/`.
