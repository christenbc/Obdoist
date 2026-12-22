<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.png">
    <img alt="Obdoist" width="290" src="docs/brand/lockup-light.png">
  </picture>
</p>

[English](README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Português (Brasil)](README.pt-BR.md)

# Obdoist

**Gestión de tareas al estilo de Todoist para Obsidian, sobre Markdown.** Bandeja de entrada, Hoy, Próximo, proyectos, etiquetas, hábitos y objetivos, en lista, tablero, calendario y Gantt. Cada tarea sigue siendo una línea de tus notas.

![La bandeja de entrada de Obdoist, con la barra lateral, los filtros fijados y los proyectos](docs/screenshots/hero-inbox.webp)

## Por qué Obdoist

- **Tus tareas se quedan en tus notas.** Cada una es una línea de Markdown en tu vault. Si dejas de usar el plugin, siguen ahí y se pueden leer.
- **Habla el formato de Obsidian Tasks.** Fechas, prioridades, repetición y dependencias usan los mismos emojis, así que las líneas que ya tienes sirven como están.
- **Tareas, hábitos y objetivos en un mismo sitio.** Lo que haces hoy, lo que repites y para qué lo haces, enlazado entre sí.
- **En escritorio y en móvil.** La interfaz se adapta al teléfono, con gestos táctiles.
- **Local y sin cuenta.** Nada sale de tu dispositivo si no lo configuras tú.

## Qué puedes hacer

### Añadir una tarea como la dirías

Escribe `Llamar a Ana mañana 17:00 p1 #trabajo @web` y Obdoist saca la fecha, la hora, la prioridad, la etiqueta y el proyecto. En la nota queda una línea normal:

```markdown
- [ ] Llamar a Ana #trabajo ⏰ 17:00 🔺 ➕ 2026-11-10 ⏳ 2026-11-11
```

![Añadir rápido leyendo la fecha, la prioridad, la etiqueta, el proyecto y la subtarea del texto escrito](docs/screenshots/add-task.webp)

### Ver el mismo trabajo de cuatro maneras

Agrupa, ordena y filtra cualquier vista, y arrastra las tareas para cambiarlas de fecha o de orden.

| Lista | Tablero |
| --- | --- |
| ![Un proyecto en diseño de lista, agrupado por sección](docs/screenshots/layout-list.webp) | ![Un proyecto en diseño de tablero, una columna por sección](docs/screenshots/layout-board.webp) |
| **Calendario** | **Gantt** |
| ![Un proyecto en el calendario semanal, con tareas con hora](docs/screenshots/layout-calendar-week.webp) | ![Un proyecto en diseño Gantt, con flechas de dependencia](docs/screenshots/layout-gantt.webp) |

### Mantener tus hábitos

Cada tarea recurrente es un hábito, con su racha, su tasa de cumplimiento y su mapa de calor de 12 meses. También puede ser flexible: tres veces por semana, los días que te vengan bien.

![La página Hábitos, con los días recientes de cada hábito](docs/screenshots/habits.webp)

### Avanzar hacia tus objetivos

Ponle a un objetivo sus resultados clave, enlázale tareas y hábitos, y mira si vas por delante o por detrás del calendario.

![La página de un objetivo con su portada, resultados clave y tareas vinculadas](docs/screenshots/goal-detail.webp)

### Y además

- **Resumen**: qué está vencido, qué proyectos corren riesgo y si la semana cabe.
- **Filtros personalizados** con consultas como las de Todoist, por ejemplo `p1 & (today | overdue)`, fijados en la barra lateral.
- **Subtareas, dependencias, secciones y subproyectos** para el trabajo que necesita estructura.
- **Miembros**: asigna tareas y firma comentarios en un vault compartido.
- **Recordatorios** mientras Obsidian está abierto.
- **Tus otros calendarios** (Google, Outlook, Apple o cualquier enlace ICS) junto a tus tareas, en solo lectura.
- **Notas y archivos** adjuntos a una tarea cuando una línea no basta.
- **Edición en lote**, y **Deshacer** para cada cambio hecho con el plugin.
- **Acceso para IA** (solo en escritorio, apagado por defecto): un servidor local deja que Claude, Cursor u otro cliente MCP consulte y edite tus tareas.
- En español, inglés, alemán, francés y portugués de Brasil.

## Empezar

Necesitas Obsidian 1.11.4 o posterior.

1. En **Ajustes → Plugins de la comunidad**, busca **Tasks by Obdoist**, instálalo y actívalo.
2. Ejecuta el comando **Abrir tareas**, o pulsa el icono de Obdoist en la barra de iconos de Obsidian.
3. Añade tu primera tarea.

Obdoist solo lee las tareas de su propia carpeta (`Obdoist`, si no la cambias), así que las casillas del resto de tu vault no se mezclan. Para traer una nota con tareas, muévela a `Obdoist/projects` y se convierte en un proyecto.

## Documentación

La **[guía de Obdoist](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md)** lo explica todo en detalle. Por dónde empezar:

- [Dónde viven las tareas](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#dónde-viven-las-tareas) y la [sintaxis de las tareas](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#sintaxis-de-las-tareas)
- [Diseños](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#diseños) y [filtros personalizados](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#filtros-personalizados)
- [Hábitos](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#hábitos) y [objetivos](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#objetivos)
- [Conectar un cliente de IA](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#clientes-de-ia)
- [Compilar el plugin](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#desarrollo)

## Red, privacidad y pagos

Obdoist se conecta a internet en dos casos, ambos opcionales y apagados hasta que los configures:

- **Calendarios suscritos.** Los enlaces ICS que añades se descargan directamente de su dirección.
- **Obdoist Pro (próximamente).** Una cuenta opcional, 36 € al año a través de Paddle, para recibir recordatorios por email con Obsidian cerrado y sincronizar en los dos sentidos con Google Calendar u Outlook. Cuando entras en la cuenta, `https://connect.obdoist.com` recibe los títulos, las horas y los proyectos de los recordatorios de las próximas 48 horas, los nombres y el `email` de tus notas de miembro y, si activas la sincronización de calendario, el título, el inicio, la duración, los recordatorios, la prioridad y la repetición de las tareas sincronizadas, y si están hechas. Las rutas de archivo, el texto de las notas y los comentarios se quedan en tu vault.

Los detalles están en la [guía](https://github.com/christenbc/Obdoist/blob/main/docs/guide.es.md#red-y-privacidad).

## Apoyar Obdoist

Si Obdoist te ayuda, puedes apoyar su desarrollo:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-If%20it%20changed%20your%20days-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/christen.bc) [![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/christenbc)

El plugin muestra esta petición una sola vez dentro de la vista, tras una racha de hábito de 7 días o 50 tareas completadas, y siempre al final de sus ajustes.

## Aviso

Obdoist es un proyecto independiente. Se inspira en la forma en que Todoist organiza las tareas, pero no está afiliado a Doist ni a Todoist, ni está respaldado ni patrocinado por ellos. «Todoist» es una marca de su titular y se menciona aquí solo para describir la inspiración. Este plugin no contiene código, logotipos ni otros activos de Todoist.

## Licencia

El `main.js` incluido incorpora [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0), que lee los archivos ICS; su código está en esa dirección.

[PolyForm Shield 1.0.0](LICENSE). Puedes usar Obdoist, también en el trabajo, y puedes leerlo, cambiarlo y proponer cambios. No puedes ofrecer un producto que compita con Obdoist, o con un producto ofrecido usándolo, de pago o gratis.

Aviso obligatorio: Copyright (c) 2026 Christen Blom-Dahl
