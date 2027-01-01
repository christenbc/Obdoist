[English](guide.md) · [Español](guide.es.md) · [Deutsch](guide.de.md) · [Português (Brasil)](guide.pt-BR.md)

# Guide d'Obdoist

Le fonctionnement de chaque partie d'Obdoist, en détail. Pour savoir ce que c'est et comment l'installer, voir le [README](../README.fr.md).

## Sommaire

- [Prérequis](#prérequis)
- [Où vivent les tâches](#où-vivent-les-tâches)
- [Barre latérale](#barre-latérale)
- [Disposition](#disposition)
- [Synchronisation de calendrier (Obdoist Pro)](#synchronisation-de-calendrier-obdoist-pro)
- [Syntaxe des tâches](#syntaxe-des-tâches)
- [Ajouter une tâche](#ajouter-une-tâche)
- [Quand une tâche dépasse la ligne](#quand-une-tâche-dépasse-la-ligne)
- [Membres et personnes assignées](#membres-et-personnes-assignées)
- [Modifier plusieurs tâches à la fois](#modifier-plusieurs-tâches-à-la-fois)
- [Annuler](#annuler)
- [Habitudes](#habitudes)
- [Objectifs](#objectifs)
- [Archiver des projets](#archiver-des-projets)
- [Réordonner la barre latérale](#réordonner-la-barre-latérale)
- [Couleurs de projet](#couleurs-de-projet)
- [Sous-projets](#sous-projets)
- [Sections](#sections)
- [Étiquettes](#étiquettes)
- [Filtres personnalisés](#filtres-personnalisés)
- [Clients d'IA](#clients-dia)
- [Réseau et confidentialité](#réseau-et-confidentialité)
- [Note de soutien](#note-de-soutien)
- [Développement](#développement)

## Prérequis

Obsidian 1.11.4 ou plus récent, sur ordinateur et sur mobile. L'interface s'adapte aux volets étroits et aux téléphones, avec des gestes tactiles, et toutes les fonctions sont identiques sur les deux, sauf l'accès par IA, réservé à l'ordinateur. **Paramètres → Langue** suit la langue du système, ou vous pouvez en choisir une.

Commandes : **Ouvrir les tâches**, **Ouvrir les tâches : Boîte de réception**, **Ouvrir les tâches : Aujourd'hui**, **Ouvrir les tâches : À venir**, **Ouvrir les tâches : Aperçu**, **Ouvrir les tâches : Objectifs**, **Ouvrir les tâches : Habitudes**, **Ouvrir les tâches : Filtres et étiquettes**, **Ouvrir les tâches : Membres**, **Ouvrir les tâches : Terminées**, **Ajout rapide**, **Annuler la dernière modification**. Dans une note, le curseur sur une tâche (ou sur une ligne en dessous) : **Terminer ou rouvrir la tâche sous le curseur**, **Planifier la tâche sous le curseur pour aujourd'hui**, **Planifier la tâche sous le curseur pour demain**, **Ouvrir la tâche sous le curseur**, **Passer cette occurrence de la tâche sous le curseur**. L'accès IA, décrit plus bas, fait partie de l'application de bureau.

## Où vivent les tâches

Obdoist lit un dossier : le parent commun du fichier de la boîte de réception et des dossiers des projets, des membres, des habitudes et des notes. Avec les valeurs par défaut, ce dossier est `Obdoist`.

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

`inbox.md` est l'endroit des tâches nouvelles (**Paramètres → Fichier de la boîte de réception**). Chaque note dans `projects` est un projet, chaque note dans `members` est une personne, chaque note dans `habits` est le journal d'une tâche répétée, `notes` est l'endroit où la note propre d'une tâche est créée, et `goals` contient les notes d'objectif. Les fichiers joints vont dans `notes/files`.

Le fichier de la boîte de réception est lu même s'il est hors de ce dossier. Si les chemins configurés ne partagent pas de parent, seuls le fichier de la boîte et ces dossiers sont lus. **Paramètres → Dossiers exclus** est une liste de chemins séparés par des virgules à ignorer.

## Barre latérale

**Rechercher**, **Boîte de réception**, **Aujourd'hui**, **À venir**, **Aperçu**, **Objectifs**, **Habitudes**, **Filtres et étiquettes**, **Membres** et **Terminées**, puis **Mes projets**. Épinglez un filtre ou une étiquette et il apparaît sous **Épinglés**, avec le nombre de tâches ouvertes.

**Rechercher** ouvre une fenêtre par-dessus ce que vous faites (aussi la commande **Rechercher des tâches**, à laquelle vous pouvez donner un raccourci) et correspond au titre, aux étiquettes, à la description, au projet et à l'objectif d'une tâche, les ouvertes d'abord. Plusieurs mots trouvent les tâches qui les ont tous, où que soit chacun, et `#nom` trouve une étiquette. Les flèches déplacent, Entrée ouvre la tâche et Cmd/Ctrl+Entrée ouvre sa note. Chaque vue de tâches a son propre champ, tout comme **Habitudes**, **Filtres et étiquettes**, **Membres** et **Objectifs**, pour restreindre ce qu'elles listent. **Terminées** liste les tâches finies. Les projets archivés restent sous **Filtres et étiquettes**.

**Aperçu** commence par **À faire maintenant** : jusqu'à cinq tâches, chacune avec sa raison (échéance dépassée ou du jour, bloque une échéance proche, en retard, priorité 1, prévue aujourd'hui). Terminez-les sur place, ou replanifiez celles en retard avec le bouton à côté. En dessous, il dessine le travail ouvert comme en retard, aujourd'hui, le reste des 7 prochains jours, plus tard et sans date, avec la part qui est priorité 1. Les alertes signalent une boîte qui attend, des tâches qui auraient dû commencer, et des tâches qui bloquent une échéance proche. **Santé des projets** liste chaque projet, et ses sections, par risque. Le **Graphe** dessine les projets, les objectifs, les personnes et les tâches ouvertes, les étiquettes en interrupteur : cliquez un nœud pour l'ouvrir, faites-le glisser pour le déplacer, Ctrl + molette pour zoomer, et le cadre peut passer en plein écran. **Charge de l'équipe** est le travail de la semaine par personne. **La semaine tient-elle** est la charge de chaque jour, avec vos calendriers abonnés en gris, les heures qui se chevauchent, et les échéances qui tombent cette semaine. Indiquez **Paramètres → Heures par jour pour les tâches** pour tracer votre limite et voir de combien un jour la dépasse ; les tâches sans `⏱️` sont comptées à part. Cliquez un jour, ou un chiffre, pour voir ses tâches. **Rythme, 30 jours** est une courbe des tâches terminées, la série en cours, ce qui est entré face à ce qui a été fini, cette semaine face à la précédente, et la fréquence à laquelle le travail a été fini à temps. **Entretien** apparaît quand trop de tâches ouvertes sont priorité 1, que certaines sont hors des projets et de la boîte, qu'une tâche parente est à moitié faite, qu'une étiquette a des tâches en retard, ou qu'une tâche répétée est en retard. **Objectifs de la semaine** montre vers quels objectifs actifs pointe le travail daté, où en est chacun et s'il tient le rythme. Le bouton en haut choisit les blocs affichés.

Adaptatif : la barre latérale devient un tiroir dans les volets étroits et sur le téléphone. Sur un téléphone, glisser vers la droite sur le contenu ouvre ce tiroir au lieu du panneau latéral d'Obsidian (glisser vers la gauche le ferme ; à couper dans **Paramètres → Glisser pour ouvrir le menu**). **Paramètres → Couleur de la barre latérale** teinte cette barre avec l'accent, ou l'aligne sur le fond du contenu, ou sur le panneau latéral d'Obsidian. **Paramètres → Forme des cases** dessine le bouton terminer comme un cercle ou un carré arrondi. Faites glisser le bord de la barre latérale pour changer sa largeur, et double-cliquez dessus pour la rétablir ; la largeur est gardée sur chaque appareil.

## Disposition

Liste, Tableau, Calendrier et **Gantt**, depuis le menu **Disposition**. **Regroupement** par date, projet, priorité, étiquette, assignée à ou objectif, et **Tri** par priorité, date, date de création (`➕`), nom ou **Manuel**. Les tâches à égalité sur la clé principale sont ordonnées par date, heure, puis date de création. Le même menu peut réduire la vue à une priorité, une étiquette ou une personne assignée (**Moi**, **Moi et non assignées**, **Non assignée**, ou un membre). **Masquer les bloquées** laisse de côté les tâches qui attendent une dépendance. Dans la liste, chaque titre de groupe (avec la description de la section, s'il y en a une) reste fixé en haut pendant que ses tâches défilent.

![Un projet en disposition liste, regroupé par section](screenshots/layout-list.webp)

**Réordonner (liste) :** faites glisser une tâche au milieu d'une autre pour en faire une sous-tâche, ou sur son bord haut ou bas pour la placer avant ou après (même note ; elle prend le niveau de cette ligne). Au toucher, un appui long sur une ligne la saisit. Réordonner passe **Disposition → Tri** à **Manuel**, qui montre les tâches dans l'ordre des lignes des notes.

**Tableau.** Les colonnes suivent le regroupement. Dans un projet qui a des sections et pas de regroupement propre, les colonnes sont les sections. À la souris, faites glisser une carte sur une colonne pour lui donner cette date, cette priorité, ce projet, cette personne assignée ou cette section. Une colonne d'étiquette ajoute cette étiquette. Le titre et la description de chaque colonne restent fixés pendant que ses cartes défilent.

![Un projet en disposition tableau, une colonne par section](screenshots/layout-board.webp)

**Calendrier.** Année, mois, semaine, 3 jours ou jour. L'année montre douze petits mois, chaque jour ombré selon ce qu'il contient, et un clic ouvre ce jour dans la vue du mois. Dans les vues semaine, 3 jours et jour, une tâche avec `⏰` se place à cette heure, et une sans heure est sur la journée. Ces vues horaires ombrent **Paramètres → Heures de repos** (la fenêtre peut traverser minuit ; **Griser les heures de repos** coupe l'ombrage). Les tâches sur la journée se replient à partir de **Paramètres → Tâches sur la journée**, et le reste s'ouvre avec +N, sauf si **Dépliées par défaut** est actif. Dans ces vues horaires, un glissement horizontal à deux doigts (ou une molette de côté) fait défiler les jours pendant que vous tirez, un jour à la fois, comme l'app Calendrier de macOS, et tombe sur un jour entier quand vous lâchez ; les flèches déplacent encore d'une semaine entière ou de 3 jours. Sur un écran tactile un doigt fait de même, et un geste continue jusqu'au jour suivant ; une grille plus large que le volet (une semaine sur un téléphone) défile d'abord de côté sous le doigt, et une fois au bord le glissement continue à travers les jours.

![Un projet dans le calendrier mensuel](screenshots/layout-calendar.webp)

![Un projet dans le calendrier hebdomadaire, avec des tâches horodatées](screenshots/layout-calendar-week.webp)

**Déplacer vers un projet :** faites glisser une tâche (ou une sélection) depuis la liste, le tableau ou le calendrier sur un projet ou sur la **Boîte de réception** dans la barre latérale. Sur téléphone, la barre est masquée pendant le glissement : utilisez le menu de la tâche.

**Tâches en retard.** Le groupe **En retard** a un bouton **Reprogrammer** qui donne une nouvelle date à toutes ses tâches en une seule étape d'annulation. Dans le calendrier, elles sont dans un bac au-dessus des jours : faites-en glisser une sur un jour, ou sur une heure pour lui réserver un créneau (appui long au toucher).

**Calendriers abonnés (lecture seule).** **Paramètres → Calendriers** prend le lien ICS d'un calendrier Google, Outlook, Apple ou de n'importe quel autre. Chaque calendrier a une couleur de la même palette, ou une couleur personnalisée. Ses événements apparaissent dans la vue Calendrier sous vos tâches : des blocs translucides en semaine, 3 jours et jour, des pastilles atténuées dans le mois, et une liste dans l'agenda du jour choisi. Cliquez-en un pour le détail. Rien n'est réécrit et rien ne passe par un serveur : Obdoist télécharge le lien directement, au plus toutes les 15 minutes tant qu'Obsidian est ouvert, et garde la dernière copie si le lien tombe. Les événements répétés, les exceptions, les occurrences supprimées et les fuseaux horaires sont développés pour les jours à l'écran. Le lien est un secret, puisque quiconque l'a peut lire ce calendrier. Il est gardé dans le stockage secret d'Obsidian sur cet appareil quand Obsidian en propose un (1.11.4 et après), et sinon dans le `data.json` de ce plugin ; un coffre synchronisé vers un autre appareil redemande le lien. La copie téléchargée est dans `ics-cache.json`, dans le dossier du plugin. Dans Google Calendar le lien est **Paramètres → votre calendrier → Adresse secrète au format iCal** ; dans Outlook, **Paramètres → Calendrier → Calendriers partagés → Publier un calendrier** (certains comptes professionnels bloquent la publication) ; dans Calendrier Apple, partagez le calendrier publiquement et copiez le lien `webcal`.

**Gantt :** une ligne par tâche. La barre va du plus tôt entre le début `🛫` / la date `⏳` et le plus tard entre la date `⏳` / l'échéance `📅`, donc une tâche avec seulement une date est une barre d'un jour et une avec une date et une échéance s'étend entre les deux, avec une cible au bout de l'échéance et un losange sur la date. Faites glisser une barre pour déplacer toutes ses dates, son bord gauche pour poser `🛫` ou son bord droit pour poser `📅`, cliquez-la pour ouvrir la tâche. Une tâche répétée n'a pas d'échéance, sa barre ne court donc pas jusqu'à `📅` et elle n'a pas de bord droit. Les dépendances (`⛔` / `🆔`) sont dessinées comme des flèches de la tâche qui bloque vers celle qui est bloquée. Les tâches sans date sont listées en bas : cliquez leur ligne pour leur donner une date. Zoom par jours, semaines ou mois.

![Un projet en disposition Gantt, avec des flèches de dépendance](screenshots/layout-gantt.webp)

## Synchronisation de calendrier (Obdoist Pro)

> Obdoist Pro n'est pas encore ouvert. D'ici là, **Paramètres → Obdoist Connect** affiche « Bientôt disponible ».

Connectez Google Calendar ou Outlook sur la page de votre compte à `connect.obdoist.com`, puis activez **Paramètres → Synchroniser les tâches avec le calendrier**. Les tâches qui ont une date et qui passent le filtre que vous choisissez (ou toutes) apparaissent comme des événements dans un calendrier que le serveur crée dans votre compte pour chaque coffre, avec un nom comme **Obdoist · Travail**. Avec une heure (`⏰`), l'événement est à cette heure ; sans elle, il occupe toute la journée. Obdoist lit et modifie seulement ces calendriers, jamais les autres. Les événements couvrent d'une semaine en arrière à 90 jours en avant, au plus 300.

- **Sortie.** Chaque tâche synchronisée reçoit un `🆔` (la seule nouvelle écriture dans vos notes), pour que son événement la suive à travers un renommage ou un déplacement vers une autre note. L'événement prend le titre de la tâche, ou un bloc générique si vous préférez ; la durée est `⏱️`, ou celle que vous fixez par défaut ; les rappels `🔔` deviennent les rappels de l'événement (Google en garde cinq par événement et Outlook un, le plus proche ; le reste reste dans Obdoist, comme tous ceux d'une tâche sans heure). L'événement a la couleur de la priorité de la tâche et un lien qui l'ouvre dans Obsidian. Une tâche terminée reste, avec ☑️ devant son titre ; une tâche annulée quitte le calendrier. Couper l'interrupteur retire les événements.
- **Tâches répétées.** La date où se trouve la tâche est un événement à part, et les dates suivantes sont un événement répété. Quand vous terminez la tâche, les deux avancent. Une tâche qui se répète `when done` n'a pas d'événement répété, car sa prochaine date n'est pas encore connue.
- **Retour.** Déplacez, redimensionnez ou renommez un événement, changez ses rappels, ou mettez-le sur toute la journée, dans l'application de calendrier et la tâche suit (`⏳`/`📅`, `⏰`, `⏱️`, `🔔`, titre) la prochaine fois qu'Obsidian est ouvert, comme une seule étape **Annuler**, avec un avis du nombre de tâches changées. Si vous avez changé la même tâche dans le coffre entre-temps, le coffre gagne et le prochain envoi remet l'événement. Pour terminer une tâche, mettez ☑️ (ou ✅) devant le titre de l'événement ; retirez-le pour la rouvrir. Une date déjà terminée d'une tâche répétée ne peut pas être rouverte depuis le calendrier. Si vous supprimez l'événement, la tâche ne change pas : elle reste hors du calendrier jusqu'à ce que vous changiez sa date ou son heure. Les événements que vous créez à la main dans un calendrier Obdoist sont ignorés.
- **Plusieurs appareils.** Vous pouvez avoir le coffre ouvert à la fois sur l'ordinateur et sur le téléphone. Chaque changement du calendrier va à un seul d'entre eux et, à l'ouverture, Obdoist attend qu'Obsidian Sync ait fini (dix minutes au plus) avant d'envoyer quoi que ce soit. Activez dans Obsidian Sync la synchronisation des paramètres des plugins de la communauté : sans elle, chaque appareil compte comme un autre coffre et vous aurez deux calendriers. Avec un autre outil de synchronisation, Obdoist ne peut pas savoir quand il a fini et n'attend que 20 secondes.
- **Limites d'un événement répété.** Si vous changez l'heure ou le titre de toute la série, la tâche suit. Dans Google, ☑️ sur une seule date échue termine la tâche ; dans Outlook, marquez l'événement de la date en cours. Toute autre modification d'une seule date, de « cet événement et les suivants » ou de la répétition elle-même n'atteint pas la tâche.
- **Rappels.** Une tâche avec `🔔` peut vous alerter depuis le calendrier, depuis Obdoist, ou depuis les deux. **Rappels des tâches synchronisées** choisit : calendrier et Obdoist, calendrier seulement (Obdoist et l'e-mail se taisent sur ces tâches tant que la connexion fonctionne), ou Obdoist seulement (l'événement n'en porte aucun).
- **Confidentialité.** Pour les tâches synchronisées le serveur garde le titre que vous avez choisi jusqu'à ce qu'il soit écrit dans le calendrier, un titre changé dans le calendrier jusqu'à ce que le plugin le prenne, ainsi que le début, la durée, les rappels, la priorité, la répétition et si elle est terminée, plus un jeton chiffré pour atteindre les calendriers. Le lien de l'événement contient le nom du coffre et un code pour la tâche, pas son titre. Outlook demande aussi l'autorisation de modifier les paramètres de la boîte aux lettres : Obdoist ne s'en sert que pour donner une couleur à ses trois catégories de priorité. Si vous aviez déjà connecté Outlook, reconnectez-le pour voir les couleurs. Déconnecter le révoque. Voir le README de Connect.

## Syntaxe des tâches

| Signe                                                | Sens                                                                               | Défini par                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `⏳`                                                 | **date** : quand vous comptez faire la tâche (ce qu'utilisent Aujourd'hui, À venir et le calendrier) | Tasks (scheduled)                                      |
| `📅`                                                 | **échéance** : la date à laquelle elle doit être faite, en pastille séparée       | Tasks (due)                                                          |
| `🛫` `✅` `❌` `➕`                                  | début, faite, annulée, date de création                                           | Tasks                                                                |
| `🔺` `⏫` `🔼` `🔽` `⏬`                             | priorité (P1, P2, P3, P4, P4)                                                      | Tasks                                                                |
| `🔁`                                                 | répétition (`every day`, `every 2 weeks`, `every monday`…)                         | Tasks                                                                |
| `🆔` `⛔`                                            | id de la tâche, bloquée par                                                        | Tasks                                                                |
| `🏁`                                                 | à l'achèvement                                                                     | Tasks (conservé, non interprété)                                     |
| `⏰ 19:20`                                           | heure du jour                                                                      | Obdoist (pas dans Tasks)                                         |
| `⏱️ 1h30m`                                           | durée prévue                                                                       | Obdoist (pas dans Tasks)                                         |
| `🔔 1d,30m`                                          | rappels : combien de temps avant la date et l'heure de la tâche (`0m` est à cette heure) | Obdoist (pas dans Tasks)                                      |
| `👤 [[Ana López]]`                                   | assignée : une note de membre                                                      | Obdoist (pas dans Tasks)                                             |
| `🧭 [[OBJ-03 - Health routine]]`                     | l'objectif auquel cette tâche ou habitude est alignée (un par ligne)              | Obdoist (pas dans Tasks)                                             |
| `🎯 3`                                               | fois par semaine ou par mois, avec `🔁 every week` / `🔁 every month` (une habitude souple) | Obdoist (pas dans Tasks)                                    |
| `^hb-3f9a2c`                                         | id de bloc qui lie une tâche répétée à son journal d'habitude                     | Obdoist (un id de bloc ordinaire d'Obsidian)                         |
| `- > texte`                                          | description, comme ligne enfant indentée                                          | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: texte`                 | commentaire, comme ligne enfant indentée                                          | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: 👤 [[Ana López]] texte` | commentaire signé par un membre                                                   | Obdoist |

`🔽` et `⏬` sont tous deux P4, qui est aussi la priorité d'une tâche sans marque de priorité. Les filtres l'appellent `p4`.

Une tâche commencée s'écrit `- [/] …` (le statut « En cours » de Tasks). Marquez-la depuis le menu **⋯** d'une tâche (**Démarrer** / **Arrêter**, aussi dans la barre de sélection) et son cercle se montre à moitié rempli ; la terminer fonctionne comme d'habitude. Une tâche parente se montre de la même façon dès qu'une sous-tâche en dessous est terminée (et chaque tâche au-dessus aussi) ; la ligne reste `- [ ]` jusqu'à ce que vous la démarriez ou la terminiez. Pour ne voir que les tâches commencées, activez **En cours seulement** dans le menu **Disposition** d'une vue, ou utilisez `in progress` dans un filtre personnalisé (par exemple `in progress & p1`).

**Annuler** (le même menu, et la barre de sélection) écrit `- [-] … ❌` avec la date du jour. La tâche quitte la liste ouverte, et **Afficher les annulées (n)** en dessous ramène ces tâches, de la même façon qu'**Afficher les terminées** le fait pour les finies. Dans **Aujourd'hui** ce lien montre celles annulées aujourd'hui. **Restaurer**, ou le cercle, en ramène une à `- [ ]`. Annuler ne passe pas une tâche répétée à sa date suivante (utilisez **Passer cette fois** pour cela), et ses sous-tâches restent comme elles sont.

Obdoist suit Todoist ici : la **date** est `⏳` et l'**échéance** est `📅`. Une tâche qui n'a que `📅` (notes plus anciennes, d'autres outils) fonctionne encore : cette date sert de date jusqu'à ce que vous la modifiiez, puis elle passe à `⏳`. Une tâche répétée a une date et pas d'échéance. Choisir une répétition cache l'échéance et, la prochaine fois que la ligne est écrite, retire `📅` quand une date `⏳` est déjà là. Une tâche répétée qui n'a que `📅` continue d'utiliser celle-ci comme sa date.

`⏰`, `⏱️`, `👤` et `🔔` ne sont pas des champs de Tasks. Le plugin Tasks lit les champs depuis la fin de la ligne et s'arrête au texte qu'il ne connaît pas, donc Obdoist les écrit toujours juste après le titre et les champs standard après : `- [ ] Appeler Ana ⏰ 12:30 ⏱️ 30m 🔔 30m ⏫ ➕ 2026-11-10 📅 2026-11-11`. Les signes inconnus ne sont jamais retirés. Un morceau dans `🔔` qui n'est pas un décalage relatif (une heure absolue future) est gardé quand les rappels sont modifiés.

**Paramètres → Rappels des nouvelles tâches** écrit les décalages choisis sur chaque tâche qu'Obdoist crée et qui a une date ; une tâche sans date n'en reçoit aucun. L'ajout rapide les montre sur la pastille, cette tâche peut donc les retirer. Vide n'ajoute rien. Sans heure sur la tâche, un rappel utilise **Heure des rappels** (09:00 si vous ne la changez pas). Tant qu'Obsidian est ouvert, un rappel dû montre un avis et une notification système, y compris ceux manqués dans les 12 dernières heures.

## Ajouter une tâche

![L'ajout rapide lit la date, la priorité, l'étiquette, le projet et la sous-tâche dans le texte saisi](screenshots/add-task.webp)

L'ajout rapide lit ces signes dans ce que vous tapez :

| Tapé                                 | Pose                                                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `p1` … `p4`                          | la priorité. `p4` est la plus basse, comme l'absence de marque                                                 |
| `#travail`                           | une étiquette. Elle reste dans le titre                                                                        |
| `@projet`                            | le projet                                                                                                      |
| `+ana`                               | la personne assignée. Un nom qui n'est pas un membre reste dans le titre                                      |
| `~objectif`                          | l'objectif. `~sante` correspond à une note d'objectif par un mot ou un préfixe ; un nom inconnu reste dans le titre |
| `/parent`                            | une sous-tâche de cette tâche. Le dernier `/` gagne. Avec `@projet` sur la ligne, seule une tâche de ce projet correspond |
| `tomorrow 5pm`, `next tuesday 11:30`, `every monday` | la date, l'heure et la répétition. Ces mots quittent le nom                                        |

Un projet, un membre et une tâche parente correspondent par préfixe (`@web` trouve Web launch, `+ana` trouve Ana López). Mettez entre guillemets un nom qui contient des espaces : `@"Web launch"`, `/"Concevoir l'API"`. `+` est un seul mot. `@5pm` et `@17:00` restent des heures sauf si un projet s'appelle exactement ainsi.

**Garder dans le nom**, sous le champ, remet la phrase de date ; la date et l'heure restent. Modifier une tâche garde chaque mot. Réécrire le nom le relit, et les pastilles de date, d'heure et de répétition suivent ce qu'il dit. Une pastille que vous changez à la main tient jusqu'à la réécriture suivante.

**Sous-tâches et dépendances, avant de l'ajouter.** À côté des pastilles, l'ajout rapide a **Sous-tâche**, **Bloquée par** et **Bloque**. Tapez une sous-tâche et appuyez sur Entrée pour l'ajouter (Entrée encore pour la suivante ; Ctrl/Cmd+Entrée ajoute la tâche). **Bloquée par** choisit des tâches ouvertes qui doivent être terminées d'abord ; **Bloque** choisit des tâches ouvertes qui doivent attendre la nouvelle. Rien n'est écrit avant **Ajouter une tâche** : les sous-tâches vont sous la nouvelle tâche, et Obdoist donne un `🆔` aux tâches qui n'en ont pas et écrit les liens `⛔`. Une paire qui s'attendrait l'une l'autre, directement ou à travers d'autres tâches, est refusée.

## Quand une tâche dépasse la ligne

Une tâche est une ligne. Un paragraphe de contexte tient en dessous comme description (`- >`) ou comme commentaire. Certaines tâches dépassent cela : un brief, une spécification, une page de notes que vous voulez lier, intégrer et retrouver pour elle-même. Ce contenu est une note. Gardez les dates, la priorité et la personne assignée sur la ligne, et pointez le titre vers la note :

```markdown
- [ ] [[Notes de la réunion de conception]] ⏫ ➕ 2026-11-10 ⏳ 2026-11-12
```

Le wikilien est un lien Obsidian ordinaire. Cliquez-le pour ouvrir la note, survolez-le pour la prévisualiser. Dans une ligne de tâche le titre rend aussi un lien markdown, du code en ligne, du **gras**, de l'*italique*, un ==surlignage== et un ~~barré~~. Ils s'imbriquent, donc `==**gras**==`, `~~*italique*~~` et `==🔴***texte***==` gardent chaque style. Le dialogue de la tâche montre ce même formatage sur le titre ; cliquez le titre pour modifier les marques. Un surlignage coloré garde sa couleur : `==🔴urgent==` est rouge, et de même pour orange, jaune, vert, bleu et violet, cercle ou carré. L'emoji n'est pas montré. Le dialogue de la tâche montre **Ouvrir la note** dès que le titre contient un wikilien, que le lien soit tout le titre ou à côté d'autres mots (`Relire le brief [[Notes de la réunion de conception]]`). Cocher la case termine la tâche ; la note reste où elle est.

![La boîte de dialogue d'une tâche, avec sous-tâches et commentaires](screenshots/task-detail.webp)

Depuis le dialogue de la tâche ou l'ajout rapide, **Joindre** met des fichiers en file. **Créer une note**, l'interrupteur à côté, fait une note même s'il n'y a aucun fichier. L'interrupteur reste caché quand le titre lie déjà une note. À l'enregistrement, Obdoist crée la note dans le dossier des notes (`Obdoist/notes` par défaut ; **Paramètres → Dossier des notes**) quand le titre n'est pas déjà un wikilien, transforme le titre en ce lien et ajoute les fichiers à la fin. Les fichiers vivent dans `files` dans ce dossier (`![[Obdoist/notes/files/photo.png]]`). Si le titre lie déjà une note, les fichiers sont ajoutés à cette note où qu'elle soit. Annuler le dialogue n'écrit rien. Supprimer une tâche demande s'il faut aussi mettre sa note à la corbeille. Quand la suppression couvre plusieurs notes différentes, chacune peut être gardée ou mise à la corbeille pour elle-même. Un fichier n'est retiré que lorsqu'aucune autre note ne le lie.

## Membres et personnes assignées

Un **membre** est une note dans le dossier des membres (par défaut `Obdoist/members` ; le nom de la note est le nom ; frontmatter facultatif `email`, `color`, `avatar` ; **Paramètres → Propriété de l'e-mail du membre** désigne une autre propriété si l'adresse est ailleurs). Assignez une tâche avec `👤 [[Membre]]`, depuis le dialogue de la tâche, le menu de la ligne ou l'ajout rapide. Les tâches montrent l'avatar du membre, les commentaires peuvent être signés par un membre, et **Disposition** peut filtrer et regrouper par personne assignée.

`avatar` est un wikilien ou un chemin du coffre vers une image (`[[avatars/ana.jpg]]`), ou une URL `https://`. Sans avatar, ce sont les initiales du membre sur sa couleur. Une image manquante revient aux initiales.

La page **Membres** de la barre latérale les gère sans ouvrir les notes. **+** crée un membre ; cliquez-en un pour modifier son **nom**, sa **couleur** et son **avatar** (importez-en une de votre appareil, collez une image, choisissez-en une du coffre, ou collez une URL `https://`), avec un aperçu en direct. Le sélecteur de couleur est la palette partagée ; **Automatique** garde une couleur dérivée du nom. Une image importée ou collée est copiée dans `files`, dans le dossier des membres.

Changer le nom **renomme aussi la note**, donc avec « Mettre à jour automatiquement les liens internes » d'Obsidian, chaque `👤 [[Nom]]` suit. Si cette option est coupée, Obdoist vous prévient d'abord. L'autre frontmatter (`email`, `role`…) et le texte de la note ne sont jamais touchés. « Moi », tout filtre d'assignation enregistré dans Disposition et le `assigned: "Nom"` des filtres personnalisés suivent un renommage, dans la même étape d'annulation. Une partie d'un nom (`assigned: ana`) ne suit que lorsqu'elle ne prenait que ce membre et cesserait de correspondre ; si elle prenait aussi d'autres membres, elle reste comme vous l'avez écrite.

Le menu **⋯** pose ou retire **Moi**, ouvre la note et supprime le membre. La note va à la corbeille, et la confirmation dit combien de tâches et de commentaires le mentionnent. Ceux-là gardent le nom, sans lien.

Dans **Paramètres → Moi (votre membre par défaut)** tapez votre nom : si aucun membre ne l'a, Obdoist crée votre note de membre. « Moi » signe vos commentaires par défaut et alimente **Assignées à moi**, l'option **Moi** de Disposition et la requête `assigned: me`.

## Modifier plusieurs tâches à la fois

Maintenez **Cmd/Ctrl** et cliquez une tâche pour la sélectionner, ou **Maj**-cliquez pour sélectionner la plage depuis la dernière que vous avez cliquée. Au toucher (ou à la souris) utilisez le bouton **Sélectionner** de l'en-tête, ou **Sélectionner** dans le menu **⋯** d'une tâche : les cercles deviennent des cases de sélection et une barre apparaît en bas avec **Tout sélectionner**, **Terminer / Rouvrir**, **Date**, **Priorité**, **Étiquettes**, **Assignée à**, **Projet** et **Supprimer**. Un clic droit sur une tâche sélectionnée ouvre les mêmes actions en menu. **Échap** (ou ✕) quitte la sélection.

Terminer saute les tâches bloquées par une dépendance non finie, et dit combien il en a sauté. Les étiquettes montrent une case par étiquette : cochée quand chaque tâche sélectionnée l'a, un tiret quand seules certaines l'ont. Déplacer ou supprimer une tâche emmène ses sous-tâches, donc une sous-tâche sélectionnée avec sa parente n'est pas touchée deux fois. Cela fonctionne dans la liste, le tableau et l'agenda du calendrier ; les changements s'écrivent une tâche après l'autre et le lot entier est une étape pour **Annuler**.

## Annuler

Chaque changement fait par le plugin (terminer, modifier, déplacer ou supprimer une tâche, modifications groupées, ajouter une tâche, projets, sections, membres) montre un avis avec un bouton **Annuler** pendant quelques secondes. La commande **Annuler la dernière modification** revient plus loin, une action à la fois (les 30 dernières sont gardées tant qu'Obsidian est ouvert). Annuler remet les notes concernées comme elles étaient, mais seulement si aucune n'a changé depuis l'action : si vous ou une synchronisation en avez modifié une entre-temps, rien n'est touché et on vous dit pourquoi. Les modifications que vous faites directement dans les notes ne font pas partie de cet historique.

## Habitudes

Chaque tâche répétée (`🔁`) est une habitude. La première fois que vous en terminez une, Obdoist donne à la ligne un id de bloc (`^hb-3f9a2c`, copié sur chaque occurrence) et ouvre une note de journal dans le dossier des habitudes (`Obdoist/habits` par défaut ; voir **Paramètres → Dossier des habitudes**, laissez-le vide pour couper le journal). La tâche reste une ligne ; le journal tient une ligne par jour :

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

`✅` est fait et `⏭` est sauté exprès ; un jour que le planning demandait et qui n'a pas de ligne est un manque. Terminer une tâche ajoute aujourd'hui, la rouvrir retire ce jour, et **Passer cette fois** (menu de la tâche) passe une tâche répétée à sa date suivante et journalise le jour sauté. Le planning est gardé avec le jour où il a commencé à s'appliquer, donc changer `every day` en `every weekday` ne réécrit pas le passé. Le premier journal compte aussi les achèvements antérieurs de la même tâche répétée dans la même note. Renommer la tâche ne coupe pas son historique : l'id de bloc est l'identité. Les journaux sont des notes ordinaires, vous pouvez les modifier à la main ou les interroger depuis d'autres outils. Annuler couvre la tâche et son journal en une étape.

**Habitudes souples.** `🔁 every week` plus `🎯 3` (ouvrez **Objectif souple** dans le menu de répétition, ou **Personnalisé…**, et posez le compte — ou tapez `3`) signifie « trois fois par semaine » (ou par mois, de 1 jusqu'à une coche par jour). Chaque coche journalise aujourd'hui et la ligne montre `2/3` ; quand la cible est atteinte la tâche se termine et passe au début de la semaine ou du mois suivant. Cocher encore le même jour le reprend. Les semaines commencent le jour fixé dans les **Paramètres**.

La page **Habitudes** commence par **Aujourd'hui** : les habitudes prévues aujourd'hui ou avant, combien sont faites, et sur chacune un cercle qui fait la même chose que terminer sa tâche (appuyez de nouveau pour l'annuler). Viennent ensuite les autres habitudes, puis celles qui sont terminées ou sans tâche. Chaque ligne montre sa règle, un compte comme `2/3 cette semaine` pour une habitude souple, la série, le taux de réussite sur 30 jours et les semaines récentes. Ouvrez une habitude pour son historique de 12 mois, la réussite sur 30 jours (comparée aux 30 précédents), 90 jours et 12 mois, un motif par jour de la semaine et une tendance par semaine, ou par mois si elle se compte au mois. Choisissez un jour de l'historique pour le marquer **Fait**, **Sauté** ou **Vide**, c'est ainsi que vous remplissez un jour oublié ; les flèches de ce menu, ou celles du clavier, passent d'un jour à l'autre. Un jour avant aujourd'hui ne change que le journal.

Un jour compte comme réussi quand l'habitude est faite avant la prochaine fois prévue : une habitude du lundi faite le mardi est réussie, et le lundi est dessiné comme *fait un autre jour*. Refaite avant la fois suivante, elle réussit celle-ci d'avance. `when done` compte à partir de la dernière fois. Une série compte des jours, des fois, ou les semaines ou mois d'une habitude souple, et repart de zéro quand une habitude passe de l'un à l'autre ; les jours sautés ne la cassent pas, ils réduisent ce que demande une semaine ou un mois souple, et une période que l'habitude n'a couverte qu'en partie n'est pas un manque. Une habitude qui pointe vers un objectif montre cet objectif sur la ligne ; la terminer ne change pas la progression de l'objectif.

![La page Habitudes, avec les jours récents de chaque habitude](screenshots/habits.webp)

![Une habitude avec sa carte de chaleur sur 12 mois, ses taux de réalisation et sa tendance hebdomadaire](screenshots/habit-detail.webp)

## Objectifs

Un objectif est une note, pas un projet. Le projet est l'endroit où vit la ligne ; l'objectif est ce à quoi elle sert. Une tâche a au plus un objectif, et n'en avoir aucun convient.

Les notes d'objectif vivent dans `Obdoist/goals` (**Paramètres → Dossier des objectifs** peut pointer ailleurs). Obdoist lit ce dossier de façon récursive et garde les notes dont le frontmatter dit `type: goal`, ou qui portent l'étiquette `goal`. Il lit `status` (`active`, `paused`, `completed`, `abandoned`), `area`, `why`, `assignee`, `horizon`, `start`, `end` et `focus` (`true`). Les cases dans une note d'objectif restent dans la note ; ce ne sont pas des tâches.

Le lien s'écrit sur la ligne, de la même façon qu'une assignation, et il peut être à côté d'un compte d'habitude souple :

```markdown
- [ ] [[Kettlebell]] #health 🧭 [[OBJ-03 - Health routine]] 🎯 3 🔁 every week
```

La ligne est la source de vérité. Un journal d'habitude copie `goal:` dans son frontmatter comme il copie `project:`.

**+** sur la page Objectifs crée un objectif dans ce dossier. Le dialogue modifie le nom, le statut, le responsable, le domaine, le pourquoi, l'horizon, les dates, la priorité et la couverture. **Domaine de vie** suggère les domaines que d'autres objectifs et les notes de domaine utilisent déjà pendant que vous tapez (ou tous quand le champ est vide) ; un nom qui n'est pas dans la liste est créé tel que vous l'avez écrit. **Horizon** est une liste (mois, trimestre, semestre, année) : en choisir un remplit **Fin** à partir de **Début** (un trimestre depuis le 1er septembre finit le 30 novembre) quand Fin est vide ou a été rempli ainsi, et une date que vous avez tapée est laissée. Un nouvel objectif n'a ni horizon ni dates tant que vous ne les mettez pas, et choisir **Sans horizon** retire les dates qu'un horizon a remplies. **Assignée à** est un membre, comme pour une tâche : il est enregistré comme `assignee: "[[Ana López]]"` et s'affiche en avatar sur la carte, la page de l'objectif et le Gantt. La disposition peut regrouper les objectifs par horizon. La couverture est la clé de frontmatter `cover` : un wikilien vers une image du coffre, ou une URL `https://`. Elle s'affiche sur la carte et sur la page de l'objectif. Faites glisser l'aperçu de la couverture dans le dialogue pour choisir quelle partie de l'image se voit ; le choix est enregistré comme `cover-position` (par exemple `"30% 70%"`) et utilisé sur la carte et la page de l'objectif, et une image différente recommence centrée. Le texte long vit dans la note markdown. Renommer un objectif réécrit `🧭 [[…]]` sur les lignes de tâche et `goal:` dans les journaux d'habitude. Une couverture importée ou collée est copiée dans `files`, dans le dossier des objectifs.

**Objectifs** dans la barre latérale montre d'abord les objectifs **En priorité** (jusqu'à trois, marqués `focus: true` ; avec une priorité posée, les autres objectifs actifs reculent), puis le reste regroupé par domaine. Ceux en pause sont atténués. Les terminés et les abandonnés restent dans un bloc fermé. Ouvrez un objectif pour ses tâches, avec **Ajouter une tâche** à la fin de la liste (cela crée la ligne dans le projet que vous choisissez, déjà liée) et **Associer une existante** à côté. Cette recherche liste les tâches qui ne sont pas déjà sur cet objectif, les ouvertes sans objectif d'abord ; cliquez-en une pour écrire `🧭` sur sa ligne, et le cadre reste ouvert pour en associer plusieurs. Ses habitudes suivent, avec la série et le taux à 30 jours. Les deux icônes en haut à droite de la page d'un objectif ouvrent la note dans Obsidian (le markdown) et modifient l'objectif.

![La page Objectifs : objectifs prioritaires, avec barres de progression, et objectifs en pause](screenshots/goals.webp)

La page Objectifs montre ses cartes en grille : une colonne sur un téléphone en portrait, deux ou trois en paysage ou dans un volet large. Le bouton **Disposition** (en haut à droite, comme dans les vues de tâches) les regroupe par domaine, statut, horizon ou responsable, ou pas du tout, les trie par nom, date de fin, date de début ou progression dans un sens ou l'autre (ou **Manuel** : chaque carte a alors une poignée pour la tirer à côté d'une autre carte de la même section, et l'ordre est retenu, aussi dans le Gantt), fixe le nombre de colonnes (ou le laisse automatique) et filtre sur un domaine ou un responsable (y compris **Moi** et **Non assignée**). Le choix est retenu. Le premier bouton du menu passe **Cartes** à **Gantt** : chaque objectif devient une barre de son `start` à son `end` (un objectif avec une seule date est une barre d'un jour, un sans dates est listé sous *Sans date*), la partie remplie de la barre est sa progression, et une barre après sa fin qui n'est pas faite devient rouge. La chronologie prend le même regroupement, le même tri et les mêmes filtres, a des échelles jour, semaine et mois et un bouton **Aujourd'hui**, et vous pouvez faire glisser une barre pour déplacer l'objectif ou un bord pour changer `start` ou `end` dans la note. Cliquez une barre ou un nom pour ouvrir l'objectif. Regroupés par statut, chaque objectif est listé sous Actif, En pause, Terminé ou Abandonné ; sinon les objectifs sont les actifs. Les objectifs en pause, terminés et abandonnés sont cachés ; **Afficher les objectifs en pause (N)**, **Afficher les terminés (N)** et **Afficher les abandonnés (N)** sous les objectifs (dans les cartes et dans le Gantt) les listent, chacun dans sa section, et **Masquer** les range à nouveau. Le choix est retenu.

Les **résultats clés** sont listés sur la page de l'objectif : cochez-en un, cliquez-le pour le reformuler, faites glisser sa case pour changer l'ordre, retirez-le, ou appuyez sur **Ajouter un résultat clé** en bas et tapez-en un nouveau. Ils sont gardés comme des cases sous un titre `## Key results` dans la note, vous pouvez donc aussi les modifier là. Le bouton **ⓘ** à côté du titre des pages Objectifs et Habitudes, et à côté de *Résultats clés* sur la page d'un objectif, ouvre une courte explication de ce qui distingue les résultats clés, les tâches et les habitudes.

![La page d'un objectif avec sa couverture, ses résultats clés et ses tâches liées](screenshots/goal-detail.webp)

Les résultats clés sont le titre de l'objectif (la barre la plus épaisse, avec un pourcentage plus marqué à côté). En dessous, comme deux barres fines, chaque objectif montre deux autres mesures quand il a quelque chose à compter : **Tâches** (faites parmi toutes les tâches de l'objectif, hors habitudes et annulées) et **Habitudes** (le taux moyen de réussite à 30 jours de ses habitudes). Une troisième, **Temps**, montre combien du temps entre `start` et `end` est passé et combien reste (objectifs actifs avec les deux dates). En dessous d'un mois elle compte des jours ; à partir d'un mois elle dit des mois et des jours (`il reste 3 mois et 12 jours`), et à partir d'un an des années et des mois. Quand la carte est trop étroite pour cela, elle revient au nombre de jours. Une petite coche sur la barre des résultats clés marque le même point, donc un remplissage qui s'arrête avant la coche est en retard sur le calendrier. Le remplissage prend la couleur de cet écart : vert à 10 points du calendrier ou devant, orange jusqu'à 25 points derrière, et rouge au-delà ou une fois la date de fin passée sans être terminé. Tâches et habitudes utilisent les mêmes couleurs contre le même point, et le remplissage du Gantt aussi ; la barre de temps reste grise. Seuls les résultats clés sont la *progression* selon laquelle la disposition trie et avec laquelle le Gantt remplit ses barres.

**Progression** est la part des résultats clés faits : les cases sous ce titre (`[x]` fait, `[-]` abandonné et non compté). Une case ouverte qui finit par `(3/5)` compte comme trois cinquièmes. Les tâches ne la font pas bouger. Un objectif sans résultats clés ne montre pas de pourcentage, et le taux à 30 jours de ses habitudes prend la place.

**Décisions.** Un objectif actif qui finit dans les 30 jours (ou qui a déjà fini) le montre. S'il est aussi sous 60 % fait, ou après sa fin, la carte le dit et propose **Mettre en pause** et **Laisser aller**. Un objectif est *calme* quand il n'a aucune tâche datée dans les 21 jours, aucune terminée dans ce temps et aucune entrée dans son `## Review log` (`- **2026-11-12:** …`) dans les 45 derniers jours ; il reçoit les deux mêmes boutons.

**Domaines.** Une note dans le dossier des objectifs avec `type: area` et une ligne `direction:` montre cette ligne sous le nom du domaine. Le nom de la note est le domaine sauf si elle pose `area:`.

La même pastille est sur la ligne, dans le dialogue de la tâche, dans l'ajout rapide (`~`) et dans la barre de sélection. **Regroupement** par objectif, et filtrez avec `goal`, `!goal` ou `goal:`. **Aperçu** ajoute une bande pour la semaine en cours : chaque objectif actif, les tâches et habitudes datées qui pointent vers lui, puis les tâches datées qui n'en pointent aucun. Un objectif actif sans rien cette semaine est l'indice. Cocher une habitude ne fait pas bouger la `progression`.

## Archiver des projets

Un projet est une note dans le dossier des projets (créez-en un avec le **+** à côté de **Mes projets**, ou ajoutez simplement une note là). Posez `status: done` ou `status: archived` dans son frontmatter (ou utilisez le bouton d'archivage dans l'en-tête du projet) et il quitte la barre latérale, et ses tâches cessent d'apparaître dans Aujourd'hui, À venir, les étiquettes et les filtres. Rien n'est supprimé : le projet reste accessible sous **Filtres et étiquettes → Projets archivés**, depuis la recherche et depuis **Terminées**. Retirez la propriété (ou appuyez sur **Restaurer le projet**) pour le ramener. D'autres valeurs comme `wip` ou `todo` sont ignorées.

## Réordonner la barre latérale

Les projets, et les filtres et étiquettes épinglés à la barre latérale, commencent dans l'ordre alphabétique. Faites glisser une ligne à la souris pour la mettre avant ou après une autre, ou ouvrez son menu **⋯** (un appui long au toucher) et choisissez **Monter** / **Descendre**. Les projets ne se déplacent qu'entre leurs frères : pour changer le parent d'un projet utilisez **Déplacer vers…**. Les filtres enregistrés peuvent aussi être déplacés depuis **Filtres et étiquettes → Filtres personnalisés**. L'ordre est retenu sur chaque appareil ; ce que vous n'avez pas encore déplacé suit l'alphabet.

## Couleurs de projet

Ouvrez le menu **⋯** d'un projet dans la barre latérale et choisissez **Modifier**. Le dialogue change le nom et la description, et en dessous **Couleur** utilise le même sélecteur qu'un filtre personnalisé : l'accent, rouge, orange, bleu et gris, plus framboise, jaune, olive, vert, menthe, sarcelle, ciel, bleu, violet, raisin, rose et taupe. **Couleur personnalisée** choisit n'importe quelle couleur. Une couleur personnalisée est enregistrée et montrée comme **Mes couleurs** dans chaque sélecteur (projets, étiquettes, filtres, membres et calendriers) ; un clic droit en retire une, ou gérez-les dans **Paramètres → Couleurs enregistrées**. La couleur est stockée dans la note du projet (`color: berry`, ou `color: "#e5527a"`), elle voyage donc avec le coffre. Les noms déjà utilisés (`accent`, `p1`, `p2`, `p3`, `gray`) restent comme ils sont. **Par défaut** la retire. La couleur est écrite quand vous enregistrez le dialogue.

Le nom est le projet. Les sous-projets restent en dessous (`parent:` suit), les journaux d'habitude gardent le projet, et la disposition enregistrée, l'ordre de la barre latérale et les requêtes de filtre qui le nomment suivent aussi. Les tâches sont des lignes de la note, elles bougent donc avec elle. Un nom qu'un autre projet a déjà est refusé. `\ / : * ? " < > | # ^ [ ]` ne peuvent pas faire partie d'un nom.

La description d'un projet est le paragraphe simple sous `# Tasks`, le même genre de paragraphe qu'une section garde sous son titre. Elle s'affiche sous le titre du projet ; cliquez-la pour la modifier. Un nouveau projet peut commencer avec une description.

## Sous-projets

Un projet peut être dans un autre. Ouvrez le menu **⋯** d'un projet dans la barre latérale et choisissez **Nouveau sous-projet…**, ou **Déplacer vers…** pour mettre un projet existant sous un autre (ou le ramener au **Niveau supérieur**). La hiérarchie vit dans la note du projet, comme un lien dans son frontmatter :

```yaml
---
parent: "[[Web launch]]"
---
```

Vous pouvez aussi écrire cette propriété à la main. L'imbrication est seulement organisationnelle : les sous-projets sont indentés sous leur parent dans la barre latérale, qui a un chevron pour les replier et un compteur qui additionne les tâches ouvertes de tout ce qui est en dessous. Un sous-projet montre un fil d'Ariane au-dessus de son titre. Ouvrir un parent montre **seulement ses propres tâches**, jamais celles de ses sous-projets.

- **Archiver** un projet archive aussi les sous-projets en dessous. La bannière d'un sous-projet archivé ainsi propose de restaurer le projet au-dessus.
- **Supprimer** un projet fait monter ses sous-projets vers son parent (ou au niveau supérieur) ; seules sa propre note et ses tâches vont à la corbeille.
- Un projet ne peut pas être placé sous lui-même ni sous l'un de ses propres sous-projets. Si une note pointe vers un parent qui n'existe pas, le projet est montré au niveau supérieur.

## Sections

Les sections sont des titres à partir du niveau 2 (`##`, `###`, …). Un titre de niveau 1 ne regroupe pas les tâches ; une nouvelle note de projet commence par `# Tasks`, et le paragraphe sous ce titre est la description du projet. Les tâches sous un titre appartiennent à cette section jusqu'au titre suivant. Depuis l'en-tête de la section vous pouvez en ajouter une, la renommer et modifier sa description, qui est le paragraphe simple sous le titre. Déplacez-la vers le haut ou le bas parmi les sections du même niveau (sur le tableau, à gauche ou à droite), ou faites glisser l'en-tête. Supprimer une section retire le titre. Les tâches restent dans le projet.

Sans autre regroupement, le tableau utilise ces sections comme ses colonnes.

## Étiquettes

Une étiquette est un `#nom` sur la ligne de la tâche. **Filtres et étiquettes** les liste. Épinglez-en une à la barre latérale pour un compte de tâches ouvertes, et teintez-la avec la même palette qu'un projet, ou avec une couleur personnalisée.

**Renommer** réécrit l'étiquette sur chaque tâche. Si le nouveau nom existe déjà, les tâches rejoignent cette étiquette. L'épingle, les filtres enregistrés et la couleur suivent le nouveau nom. Une couleur que la destination a déjà est gardée.

## Filtres personnalisés

Créez vos propres filtres depuis **Filtres et étiquettes → Filtres personnalisés → +**, avec une requête dans le style de Todoist. Épinglez un filtre à la barre latérale pour un compteur en direct. Les mots-clés de la requête sont toujours en anglais ; les pastilles de suggestion sous le champ sont montrées dans votre langue et insèrent le terme anglais quand vous cliquez.

![La boîte de dialogue de nouveau filtre, avec la requête, les suggestions et la couleur](screenshots/filters.webp)

Un filtre est une note dans le dossier des filtres (**Paramètres → Dossier des filtres**, `Obdoist/filters` par défaut), une note par filtre :

```yaml
---
type: filter
id: k7m2pqa1
query: "p1 & (today | overdue)"
color: p1
---
Description facultative pour l'équipe.
```

Le nom de la note est le nom du filtre (une propriété `name` n'est ajoutée que lorsque le nom contient un caractère qu'un nom de fichier ne peut pas). `id` est stable : renommez la note et l'épingle, l'ordre et la disposition qui passent par l'`id` restent. Vous pouvez créer ou modifier un filtre depuis le dialogue ou à la main dans la note ; une note sans `type: filter`, un `id` et une `query` (une que Sync n'a pas fini de livrer) est ignorée. Renommer un projet, une étiquette ou un membre réécrit les requêtes qui le nomment, dans la même étape d'annulation.

Comme les filtres sont des notes, un coffre partagé avec Obsidian Sync les partage, et deux personnes qui modifient des filtres différents ne s'écrasent jamais (Sync fusionne les notes, mais remplace un fichier de paramètres en entier). Si deux notes finissent avec le même `id` (Sync garde les deux quand deux appareils changent le même fichier), Obdoist utilise celle modifiée en dernier et dit laquelle il a ignorée. Ce qui est personnel reste dans le `data.json` du plugin sur chaque appareil : si un filtre est épinglé à la barre latérale (un filtre fait par quelqu'un d'autre commence non épinglé), l'ordre de la barre, la disposition d'un filtre, et le filtre qui choisit les tâches pour la synchronisation de calendrier.

Les filtres enregistrés par une version plus ancienne dans `data.json` deviennent des notes la première fois que cette version démarre. Un filtre qui a déjà une note avec son `id` n'est pas réécrit, et `data.json` ne les lâche que lorsque chaque note est en place.

| Type              | Termes                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Date (`⏳`)       | `today`, `tomorrow`, `overdue`, `no date`, `7 days` (ou `next 7 days`), `date:`, `before:`, `after:` (ISO ou langage naturel) |
| Échéance (`📅`)   | `deadline` (ou `with deadline`), `no deadline`, `overdue deadline`, `deadline:`, `deadline-before:`, `deadline-after:`        |
| Priorité          | `p1` … `p4`                                                                                                                    |
| Étiquettes / projets | `#etiquette`, `/projet`, `/"avec des espaces"`, `*` final comme joker, `/inbox`                                            |
| Personnes         | `assigned`, `unassigned`, `assigned: ana` (un mot du nom ; mettez entre guillemets les noms avec des espaces), `assigned: me` |
| Objectifs         | `goal` (en a un), `!goal` (aucun), `goal: nom` (un mot de la note)                                                            |
| État              | `in progress`, `blocked`, `recurring`, `subtask`, `time` (a une heure), `description`, `completed`, `cancelled`              |
| Texte             | `"une phrase"`, `search: mot`                                                                                                 |
| Opérateurs        | `&` / `and`, `\|` / `or`, `!` / `not`, parenthèses                                                                            |

Exemples : `p1 & (today | overdue)` · `#work & !blocked` · `/"Web launch" & after: friday` · `deadline & overdue deadline` · `7 days & p1 | p2` (ET lie plus fort que OU).

Les filtres ne renvoient que des tâches ouvertes sauf si la requête contient `completed` ou `cancelled`.

## Clients d'IA

Obdoist peut répondre à un client d'IA (Cursor, Claude et tout ce qui parle MCP) avec les mêmes opérations de tâches que l'application : aujourd'hui, en retard, terminer, passer une habitude, ajouter un commentaire. Il ne donne pas la note au modèle pour qu'il la réécrive.

Il reste coupé jusqu'à ce que **Paramètres → Accès IA** soit actif. Ce réglage est dans l'application de bureau. Obdoist n'écoute alors que sur cet ordinateur, avec un jeton. **Copier la configuration** met l'adresse et le jeton dans le presse-papiers ; collez cela une fois dans les réglages MCP du client d'IA. L'application doit être ouverte. Quittez Obsidian et le client n'a personne à appeler.

Le nom du serveur inclut le nom du coffre, et chaque coffre garde son propre port. Ouvrez deux coffres et ajoutez une entrée MCP par coffre, avec le bloc copié depuis ce coffre. Ils ne modifient pas les notes l'un de l'autre. Si les deux entrées sont actives dans le même chat, choisissez le serveur dont le nom correspond au coffre que vous visez.

## Réseau et confidentialité

**Réseau.** Obdoist contacte Internet dans deux cas, tous deux facultatifs et coupés jusqu'à ce que vous les régliez : les liens ICS que vous ajoutez dans **Paramètres → Calendriers**, téléchargés depuis l'adresse que vous avez donnée, et `https://connect.obdoist.com` une fois connecté à un compte Obdoist Pro (le planning des rappels et, si vous l'activez, la [synchronisation de calendrier](#synchronisation-de-calendrier-obdoist-pro) décrite plus haut). Rien d'autre ne quitte l'appareil.

Les rappels pendant qu'Obsidian est ouvert restent sur l'appareil. Obdoist Pro, payant via Paddle, est facultatif : avec un compte connecté, le plugin peut envoyer un planning de 48 heures de titres, d'heures et de projets pour qu'un serveur séparé les envoie par e-mail quand l'application est fermée. Les chemins de fichiers, le texte des notes et les commentaires restent dans le coffre. Les noms de vos notes de membre et leur propriété `email` partent aussi, pour que la page Vaults de votre compte liste vos membres et remplisse l'adresse quand vous les invitez ; personne ne reçoit d'e-mail avant que vous appuyiez sur Inviter. Un compte peut être connecté depuis plusieurs coffres : chaque coffre garde un id aléatoire dans ses propres paramètres et le serveur ne remplace que les rappels de ce coffre, ouvrir un second coffre n'efface donc pas le premier.

## Note de soutien

Quand une habitude atteint une série de 7 jours prévus, ou après 50 tâches terminées, Obdoist montre une note de soutien dans la vue, avec des liens vers [GitHub Sponsors](https://github.com/sponsors/christenbc) et [Buy Me a Coffee](https://buymeacoffee.com/christen.bc). La fermer, ou suivre l'un des liens, retire la note et elle ne revient pas. Les paramètres montrent toujours la même note en bas.

## Développement

```bash
npm install
npm run build   # vérification des types et empaquetage vers main.js
npm test        # vitest
npm run dev     # mode surveillance (avec le plugin Hot Reload)
```

Copiez `main.js`, `manifest.json` et `styles.css` dans `<vault>/.obsidian/plugins/obdoist/`.
