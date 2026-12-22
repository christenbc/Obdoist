<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.png">
    <img alt="Obdoist" width="290" src="docs/brand/lockup-light.png">
  </picture>
</p>

[English](README.md) · [Español](README.es.md) · [Deutsch](README.de.md) · [Português (Brasil)](README.pt-BR.md)

# Obdoist

**La gestion de tâches à la Todoist pour Obsidian, sur du Markdown simple.** Boîte de réception, Aujourd'hui, À venir, projets, étiquettes, habitudes et objectifs, en liste, tableau, calendrier et Gantt. Chaque tâche reste une ligne de vos notes.

![La boîte de réception d'Obdoist, avec la barre latérale, les filtres épinglés et les projets](docs/screenshots/hero-inbox.webp)

## Pourquoi Obdoist

- **Vos tâches restent dans vos notes.** Chacune est une ligne de Markdown dans votre coffre. Si vous arrêtez d'utiliser le plugin, elles sont toujours là, lisibles.
- **Il parle le format d'Obsidian Tasks.** Dates, priorités, répétition et dépendances utilisent les mêmes emojis, les lignes que vous avez déjà fonctionnent donc telles quelles.
- **Tâches, habitudes et objectifs au même endroit.** Ce que vous faites aujourd'hui, ce que vous répétez et pourquoi vous le faites, reliés entre eux.
- **Sur ordinateur et sur mobile.** L'interface s'adapte au téléphone, avec des gestes tactiles.
- **Local et sans compte.** Rien ne quitte votre appareil tant que vous ne l'avez pas configuré.

## Ce que vous pouvez faire

### Ajouter une tâche comme vous la diriez

Tapez `Appeler Ana demain 17:00 p1 #travail @web` et Obdoist en tire la date, l'heure, la priorité, l'étiquette et le projet. La note reçoit une ligne ordinaire :

```markdown
- [ ] Appeler Ana #travail ⏰ 17:00 🔺 ➕ 2026-11-10 ⏳ 2026-11-11
```

![L'ajout rapide lit la date, la priorité, l'étiquette, le projet et la sous-tâche dans le texte saisi](docs/screenshots/add-task.webp)

### Voir le même travail de quatre façons

Regroupez, triez et filtrez chaque vue, et faites glisser les tâches pour changer leur date ou leur ordre.

| Liste | Tableau |
| --- | --- |
| ![Un projet en disposition liste, regroupé par section](docs/screenshots/layout-list.webp) | ![Un projet en disposition tableau, une colonne par section](docs/screenshots/layout-board.webp) |
| **Calendrier** | **Gantt** |
| ![Un projet dans le calendrier hebdomadaire, avec des tâches horodatées](docs/screenshots/layout-calendar-week.webp) | ![Un projet en disposition Gantt, avec des flèches de dépendance](docs/screenshots/layout-gantt.webp) |

### Tenir vos habitudes

Chaque tâche répétée est une habitude, avec sa série, son taux de réalisation et sa carte de chaleur sur 12 mois. Elle peut aussi être souple : trois fois par semaine, les jours qui vous conviennent.

![La page Habitudes, avec les jours récents de chaque habitude](docs/screenshots/habits.webp)

### Avancer vers vos objectifs

Donnez à un objectif ses résultats clés, liez-lui des tâches et des habitudes, et voyez si vous êtes en avance ou en retard sur le calendrier.

![La page d'un objectif avec sa couverture, ses résultats clés et ses tâches liées](docs/screenshots/goal-detail.webp)

### Et aussi

- **Aperçu** : ce qui est en retard, quels projets sont à risque et si la semaine tient.
- **Filtres personnalisés** avec des requêtes à la Todoist, comme `p1 & (today | overdue)`, épinglés à la barre latérale.
- **Sous-tâches, dépendances, sections et sous-projets** pour le travail qui demande une structure.
- **Membres** : assignez des tâches et signez des commentaires dans un coffre partagé.
- **Rappels** tant qu'Obsidian est ouvert.
- **Vos autres calendriers** (Google, Outlook, Apple ou tout lien ICS) à côté de vos tâches, en lecture seule.
- **Notes et fichiers** joints à une tâche quand une ligne ne suffit pas.
- **Modification groupée**, et **Annuler** pour chaque changement fait avec le plugin.
- **Accès IA** (ordinateur seulement, coupé par défaut) : un serveur local laisse Claude, Cursor ou un autre client MCP interroger et modifier vos tâches.
- En français, anglais, espagnol, allemand et portugais du Brésil.

## Commencer

Il vous faut Obsidian 1.11.4 ou plus récent.

1. Dans **Paramètres → Modules complémentaires**, cherchez **Tasks by Obdoist**, installez-le et activez-le.
2. Lancez la commande **Ouvrir les tâches**, ou cliquez sur l'icône d'Obdoist dans la barre d'icônes d'Obsidian.
3. Ajoutez votre première tâche.

Obdoist ne lit que les tâches de son propre dossier (`Obdoist`, sauf si vous le changez), les cases du reste de votre coffre restent donc à l'écart. Pour reprendre une note avec des tâches, déplacez-la dans `Obdoist/projects` et elle devient un projet.

## Documentation

Le **[guide d'Obdoist](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md)** explique tout en détail. Par où commencer :

- [Où vivent les tâches](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#où-vivent-les-tâches) et la [syntaxe des tâches](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#syntaxe-des-tâches)
- [Disposition](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#disposition) et [filtres personnalisés](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#filtres-personnalisés)
- [Habitudes](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#habitudes) et [objectifs](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#objectifs)
- [Connecter un client d'IA](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#clients-dia)
- [Compiler le plugin](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#développement)

## Réseau, confidentialité et paiements

Obdoist contacte Internet dans deux cas, tous deux facultatifs et coupés jusqu'à ce que vous les régliez :

- **Calendriers abonnés.** Les liens ICS que vous ajoutez sont téléchargés directement depuis leur adresse.
- **Obdoist Pro (bientôt disponible).** Un compte facultatif, 36 € par an via Paddle, pour recevoir des rappels par e-mail quand Obsidian est fermé et synchroniser dans les deux sens avec Google Calendar ou Outlook. Une fois connecté, `https://connect.obdoist.com` reçoit les titres, les heures et les projets des rappels des prochaines 48 heures, les noms et l'`email` de vos notes de membre et, si vous activez la synchronisation de calendrier, le titre, le début, la durée, les rappels, la priorité et la répétition des tâches synchronisées, et si elles sont terminées. Les chemins de fichiers, le texte des notes et les commentaires restent dans votre coffre.

Les détails sont dans le [guide](https://github.com/christenbc/Obdoist/blob/main/docs/guide.fr.md#réseau-et-confidentialité).

## Soutenir Obdoist

Si Obdoist vous aide, vous pouvez soutenir son développement :

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-If%20it%20changed%20your%20days-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/christen.bc) [![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/christenbc)

Le plugin montre cette demande une seule fois dans la vue, après une série d'habitude de 7 jours ou 50 tâches terminées, et toujours en bas de ses paramètres.

## Avertissement

Obdoist est un projet indépendant. Il s'inspire de la façon dont Todoist organise les tâches, mais il n'est pas affilié à Doist ni à Todoist, ni approuvé ou sponsorisé par eux. « Todoist » est une marque de son titulaire et n'est mentionné ici que pour décrire l'inspiration. Ce plugin ne contient aucun code, logo ou autre actif de Todoist.

## Licence

Le `main.js` fourni inclut [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0), qui lit les fichiers ICS ; son code est à cette adresse.

[PolyForm Shield 1.0.0](LICENSE). Vous pouvez utiliser Obdoist, y compris au travail, et vous pouvez le lire, le modifier et proposer des changements. Vous ne pouvez pas offrir un produit qui concurrence Obdoist, ou un produit offert en l'utilisant, payant ou gratuit.

Avis obligatoire : Copyright (c) 2026 Christen Blom-Dahl
