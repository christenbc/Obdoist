[English](guide.md) · [Deutsch](guide.de.md) · [Français](guide.fr.md) · [Português (Brasil)](guide.pt-BR.md)

# Guía de Obdoist

Cómo funciona cada parte de Obdoist, en detalle. Para saber qué es y cómo instalarlo, mira el [README](../README.es.md).

## Contenido

- [Requisitos](#requisitos)
- [Dónde viven las tareas](#dónde-viven-las-tareas)
- [Barra lateral](#barra-lateral)
- [Diseños](#diseños)
- [Sincronización de calendario (Obdoist Pro)](#sincronización-de-calendario-obdoist-pro)
- [Sintaxis de las tareas](#sintaxis-de-las-tareas)
- [Añadir una tarea](#añadir-una-tarea)
- [Cuando una tarea no cabe en la línea](#cuando-una-tarea-no-cabe-en-la-línea)
- [Miembros y asignados](#miembros-y-asignados)
- [Editar varias tareas a la vez](#editar-varias-tareas-a-la-vez)
- [Deshacer](#deshacer)
- [Hábitos](#hábitos)
- [Objetivos](#objetivos)
- [Archivar proyectos](#archivar-proyectos)
- [Reordenar la barra lateral](#reordenar-la-barra-lateral)
- [Colores de proyecto](#colores-de-proyecto)
- [Subproyectos](#subproyectos)
- [Secciones](#secciones)
- [Etiquetas](#etiquetas)
- [Filtros personalizados](#filtros-personalizados)
- [Clientes de IA](#clientes-de-ia)
- [Red y privacidad](#red-y-privacidad)
- [Nota de apoyo](#nota-de-apoyo)
- [Desarrollo](#desarrollo)

## Requisitos

Obsidian 1.11.4 o posterior, en escritorio y en móvil. La interfaz se adapta a paneles estrechos y a teléfonos, con gestos táctiles, y todas las funciones son iguales en ambos salvo el acceso por IA, que es solo de escritorio. **Ajustes → Idioma** sigue el idioma del sistema, o puedes elegir uno.

Comandos: **Abrir tareas**, **Abrir tareas: Bandeja de entrada**, **Abrir tareas: Hoy**, **Abrir tareas: Próximo**, **Abrir tareas: Resumen**, **Abrir tareas: Objetivos**, **Abrir tareas: Hábitos**, **Abrir tareas: Filtros y etiquetas**, **Abrir tareas: Miembros**, **Abrir tareas: Completadas**, **Añadir tarea rápida**, **Deshacer el último cambio**. En una nota, con el cursor sobre una tarea (o sobre una línea debajo): **Completar o reabrir la tarea bajo el cursor**, **Fecha de hoy para la tarea bajo el cursor**, **Fecha de mañana para la tarea bajo el cursor**, **Abrir la tarea bajo el cursor**, **Saltar esta vez la tarea bajo el cursor**. El acceso para IA, descrito más abajo, forma parte de la aplicación de escritorio.

## Dónde viven las tareas

Obdoist lee una carpeta: el padre común del archivo de bandeja y de las carpetas de proyectos, miembros, hábitos y notas. Con los valores por defecto esa carpeta es `Obdoist`.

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

`inbox.md` es donde van las tareas nuevas (**Ajustes → Archivo de bandeja**). Cada nota en `projects` es un proyecto, cada nota en `members` es una persona, cada nota en `habits` es el registro de una tarea recurrente, `notes` es donde se crea la nota propia de una tarea, y `goals` guarda las notas de objetivo. Los archivos adjuntos van en `notes/files`.

El archivo de bandeja se lee aunque esté fuera de esa carpeta. Si las rutas configuradas no comparten un padre, solo se leen el archivo de bandeja y esas carpetas. **Ajustes → Carpetas excluidas** es una lista de rutas separadas por comas que se saltan.

## Barra lateral

**Buscar**, **Bandeja de entrada**, **Hoy**, **Próximo**, **Resumen**, **Objetivos**, **Hábitos**, **Filtros y etiquetas**, **Miembros** y **Completadas**, y después **Mis proyectos**. Fija un filtro o una etiqueta y aparece bajo **Fijados**, con el recuento de tareas abiertas.

**Buscar** abre una ventana sobre lo que estés haciendo (también el comando **Buscar tareas**, al que puedes asignar un atajo) y coincide con el título, las etiquetas, la descripción, el proyecto y el objetivo de una tarea, primero las abiertas. Con varias palabras encuentra las tareas que las tienen todas, esté cada una donde esté, y `#nombre` encuentra una etiqueta. Las flechas mueven, Enter abre la tarea y Cmd/Ctrl+Enter abre su nota. Cada vista de tareas tiene su propio campo, y también **Hábitos**, **Filtros y etiquetas**, **Miembros** y **Objetivos**, para acotar lo que muestran. **Completadas** lista las tareas terminadas. Los proyectos archivados se quedan bajo **Filtros y etiquetas**.

**Resumen** empieza por **Qué hacer ahora**: hasta cinco tareas, cada una con su motivo (límite vencido o de hoy, bloquea un límite cercano, vencida, prioridad 1, para hoy). Complétalas ahí mismo o usa **Reprogramar** con las vencidas. Debajo, dibuja el trabajo abierto como vencido, hoy, el resto de los próximos 7 días, más adelante y sin fecha, con la parte que es prioridad 1. Las alertas señalan una bandeja que lleva tiempo parada, tareas que deberían haber empezado y tareas que bloquean un límite cercano. **Salud de los proyectos** lista cada proyecto, y sus secciones, por riesgo. El **Grafo** dibuja proyectos, objetivos, personas y tareas abiertas, con las etiquetas como interruptor: pulsa un nodo para abrirlo, arrastra para moverlo, Ctrl + rueda para ampliar, y el marco puede ir a pantalla completa. **Carga del equipo** es el trabajo de la semana por persona. **Si la semana cabe** es la carga de cada día, con tus calendarios suscritos en gris, las horas que se solapan y los límites que caen esta semana. Indica **Ajustes → Horas al día para tareas** para dibujar tu tope y ver cuánto lo supera cada día; las tareas sin `⏱️` se cuentan aparte. Pulsa un día, o cualquier cifra, para ver sus tareas. **Ritmo, 30 días** es una chispa de completadas, la racha actual, lo que entró frente a lo que se terminó, esta semana frente a la anterior, y con qué frecuencia el trabajo se terminó a tiempo. **Higiene** aparece cuando demasiadas tareas abiertas son prioridad 1, algunas están fuera de los proyectos y de la bandeja, una tarea padre está a medias, una etiqueta tiene tareas vencidas o una tarea repetitiva está atrasada. **Objetivos de la semana** muestra a qué objetivos activos apunta el trabajo con fecha, cuánto lleva cada uno y si va al ritmo. El botón de arriba elige qué bloques se ven.

Adaptable: la barra lateral se vuelve un cajón en paneles estrechos y en el teléfono. En el móvil, deslizar a la derecha sobre el contenido abre ese cajón en lugar del panel lateral de Obsidian (deslizar a la izquierda lo cierra; se apaga en **Ajustes → Deslizar para abrir el menú**). **Ajustes → Color de la barra lateral** tiñe esa barra con el acento, o la iguala al fondo del contenido, o al panel lateral de Obsidian. **Ajustes → Forma de las casillas** dibuja el botón de completar como un círculo o un cuadrado redondeado. Arrastra el borde de la barra lateral para cambiar su ancho, y haz doble clic en él para restablecerlo; el ancho se guarda en cada dispositivo.

## Diseños

Lista, Tablero, Calendario y **Gantt**, desde el menú **Diseño**. **Agrupar** por fecha, proyecto, prioridad, etiqueta, asignado u objetivo, y **ordenar** por prioridad, fecha, fecha de creación (`➕`), nombre o **Manual**. Las tareas que empatan en la clave principal se ordenan por fecha, hora y después fecha de creación. El mismo menú puede reducir la vista a una prioridad, una etiqueta o un asignado (**Yo**, **Yo y sin asignar**, **Sin asignar**, o un miembro). **Ocultar bloqueadas** deja fuera las tareas que esperan una dependencia. En la lista, cada encabezado de grupo (con la descripción de la sección, si la hay) se queda fijo arriba mientras sus tareas se desplazan.

![Un proyecto en diseño de lista, agrupado por sección](screenshots/layout-list.webp)

**Reordenar (lista):** arrastra una tarea al centro de otra para hacerla subtarea, o a su borde superior o inferior para ponerla antes o después (la misma nota; toma el nivel de esa fila). En táctil, mantén pulsada una fila para cogerla. Reordenar pasa **Diseño → Ordenar** a **Manual**, que muestra las tareas en el orden de las líneas de las notas.

**Tablero.** Las columnas siguen la agrupación. En un proyecto que tiene secciones y ninguna agrupación propia, las columnas son las secciones. Con el ratón, arrastra una tarjeta a una columna para darle esa fecha, prioridad, proyecto, asignado o sección. Una columna de etiqueta añade esa etiqueta. El título y la descripción de cada columna se quedan fijos mientras sus tarjetas se desplazan.

![Un proyecto en diseño de tablero, una columna por sección](screenshots/layout-board.webp)

**Calendario.** Año, mes, semana, 3 días o día. El año muestra doce meses pequeños, cada día sombreado según cuánto hay, y un clic abre ese día en la vista de mes. En las vistas de semana, 3 días y día, una tarea con `⏰` se coloca a esa hora, y una sin hora es de todo el día. Esas vistas con hora sombrean **Ajustes → Horas de descanso** (la ventana puede cruzar la medianoche; **Sombrear horas de descanso** apaga el sombreado). Las tareas de todo el día se pliegan a partir de **Ajustes → Tareas de todo el día**, y el resto se abre con +N, salvo que **Desplegadas por defecto** esté activo. En esas vistas con hora, un deslizamiento horizontal con dos dedos (o una rueda de lado) recorre los días mientras arrastras, un día cada vez, como la app Calendario de macOS, y cae en un día entero al soltar; las flechas siguen moviendo una semana entera o 3 días. En una pantalla táctil un dedo hace lo mismo, y un gesto sigue hasta el día siguiente; una cuadrícula más ancha que el panel (una semana en el teléfono) primero se desplaza de lado bajo el dedo y, al llegar al borde, el gesto sigue por los días.

![Un proyecto en el calendario mensual](screenshots/layout-calendar.webp)

![Un proyecto en el calendario semanal, con tareas con hora](screenshots/layout-calendar-week.webp)

**Mover a un proyecto:** arrastra una tarea (o una selección) desde la lista, el tablero o el calendario a un proyecto o a **Bandeja de entrada** en la barra lateral. En el teléfono la barra está oculta mientras arrastras: usa el menú de la tarea.

**Tareas vencidas.** El grupo **Vencidas** tiene un botón **Reprogramar** que da a todas sus tareas una fecha nueva en un solo paso de deshacer. En el calendario están en una bandeja encima de los días: arrastra una a un día, o a una hora para reservarle un hueco (en táctil, mantén pulsado).

**Calendarios suscritos (solo lectura).** **Ajustes → Calendarios** toma el enlace ICS de un calendario de Google, Outlook, Apple o cualquier otro. Cada calendario tiene un color de la misma paleta, o uno personalizado. Sus eventos aparecen en la vista Calendario bajo tus tareas: bloques translúcidos en semana, 3 días y día, fichas atenuadas en el mes, y una lista en la agenda del día elegido. Pulsa uno para ver el detalle. No se escribe nada de vuelta y no pasa por un servidor: Obdoist descarga el enlace directamente, como máximo cada 15 minutos mientras Obsidian está abierto, y guarda la última copia si el enlace cae. Los eventos repetidos, las excepciones, las ocurrencias borradas y las zonas horarias se expanden para los días en pantalla. El enlace es un secreto, porque quien lo tiene puede leer ese calendario. Se guarda en el almacén secreto de Obsidian de este dispositivo cuando Obsidian ofrece uno (1.11.4 y posterior), y si no en el `data.json` de este plugin; un vault sincronizado a otro dispositivo pide el enlace otra vez. La copia descargada se guarda en `ics-cache.json`, en la carpeta del plugin. En Google Calendar el enlace es **Ajustes → tu calendario → Dirección secreta en formato iCal**; en Outlook, **Configuración → Calendario → Calendarios compartidos → Publicar un calendario** (algunas cuentas de trabajo bloquean la publicación); en Calendario de Apple, comparte el calendario de forma pública y copia el enlace `webcal`.

**Gantt:** una fila por tarea. La barra va desde la más temprana de inicio `🛫` / fecha `⏳` hasta la más tardía de fecha `⏳` / límite `📅`, así que una tarea con solo una fecha es una barra de un día y una con fecha y límite abarca entre ambas, con un blanco en el extremo del límite y un rombo en la fecha. Arrastra una barra para mover todas sus fechas, arrastra el borde izquierdo para poner `🛫` o el derecho para poner `📅`, púlsala para abrir la tarea. Una tarea repetitiva no tiene límite, así que su barra no llega hasta `📅` y no tiene borde derecho. Las dependencias (`⛔` / `🆔`) se dibujan como flechas de la tarea que bloquea a la bloqueada. Las tareas sin fecha se listan abajo: pulsa su fila para darles una fecha. Zoom por días, semanas o meses.

![Un proyecto en diseño Gantt, con flechas de dependencia](screenshots/layout-gantt.webp)

## Sincronización de calendario (Obdoist Pro)

> Obdoist Pro todavía no está abierto. Hasta entonces, **Ajustes → Obdoist Connect** muestra «Próximamente».

Conecta Google Calendar u Outlook en la página de tu cuenta en `connect.obdoist.com`, y después activa **Ajustes → Sincronizar tareas con el calendario**. Las tareas que tienen fecha y pasan el filtro que eliges (o todas) aparecen como eventos en un calendario que el servidor crea en tu cuenta para cada vault, con un nombre como **Obdoist · Trabajo**. Con hora (`⏰`), el evento va a esa hora; sin ella, ocupa todo el día. Obdoist lee y cambia solo esos calendarios, nunca los demás. Los eventos cubren desde una semana atrás hasta 90 días adelante, como máximo 300.

- **Salida.** Cada tarea sincronizada recibe un `🆔` (la única escritura nueva en tus notas), para que su evento la siga aunque la renombres o la muevas a otra nota. El evento toma el título de la tarea, o un bloque genérico si lo prefieres; la duración es `⏱️`, o la que pongas por defecto; los recordatorios `🔔` pasan a ser los del evento (Google guarda cinco por evento y Outlook uno, el más cercano; el resto se queda en Obdoist, igual que todos los de una tarea sin hora). El evento lleva el color de la prioridad de la tarea y un enlace que la abre en Obsidian. Una tarea hecha se queda, con ☑️ delante del título; una cancelada sale. Apagar el interruptor quita los eventos.
- **Tareas repetitivas.** La fecha en la que está la tarea es un evento propio, y las fechas siguientes son un evento que se repite. Al completar la tarea, los dos avanzan. Una tarea que se repite `when done` no tiene evento repetido, porque su próxima fecha aún no se conoce.
- **Vuelta.** Mueve un evento, cambia su duración, su título o sus recordatorios, o ponlo de todo el día, en la app de calendario y la tarea lo sigue (`⏳`/`📅`, `⏰`, `⏱️`, `🔔`, título) la próxima vez que Obsidian esté abierto, como un solo paso de **Deshacer**, con un aviso de cuántas tareas cambiaron. Si mientras tanto cambiaste la misma tarea en el vault, gana el vault y la siguiente subida devuelve el evento a su sitio. Para completar una tarea, pon ☑️ (o ✅) delante del título del evento; quítalo para reabrirla. Una fecha ya hecha de una tarea repetitiva no se puede reabrir desde el calendario. Si borras el evento, la tarea no cambia: queda fuera del calendario hasta que cambies su fecha o su hora. Los eventos que creas a mano en un calendario de Obdoist se ignoran.
- **Varios dispositivos.** Puedes tener el vault abierto a la vez en el ordenador y en el móvil. Cada cambio del calendario va a uno solo de ellos y, al abrirse, Obdoist espera a que Obsidian Sync termine (diez minutos como máximo) antes de enviar nada. Activa en Obsidian Sync la sincronización de los ajustes de plugins de la comunidad: sin ella cada dispositivo cuenta como otro vault y tendrás dos calendarios. Con otra herramienta de sincronización, Obdoist no puede saber cuándo ha terminado y solo espera 20 segundos.
- **Límites de un evento repetido.** Si cambias la hora o el título de toda la serie, la tarea lo sigue. En Google, ☑️ en una sola fecha que ya toca completa la tarea; en Outlook, marca el evento de la fecha actual. Cualquier otro cambio en una sola fecha, en «este y los siguientes» o en la propia repetición no llega a la tarea.
- **Recordatorios.** Una tarea con `🔔` puede avisarte desde el calendario, desde Obdoist, o desde ambos. **Recordatorios de tareas sincronizadas** elige: calendario y Obdoist, solo el calendario (Obdoist y el email se callan sobre esas tareas mientras la conexión funciona), o solo Obdoist (el evento no lleva ninguno).
- **Privacidad.** De las tareas sincronizadas el servidor guarda el título que elegiste hasta que se escribe en el calendario, un título que cambies en el calendario hasta que el plugin lo recoge, y el inicio, la duración, los recordatorios, la prioridad, la repetición y si está hecha, más un token cifrado para llegar a los calendarios. El enlace del evento lleva el nombre del vault y un código de la tarea, no su título. Outlook pide además permiso para cambiar los ajustes del buzón: Obdoist lo usa solo para dar color a sus tres categorías de prioridad. Si conectaste Outlook antes, reconéctalo para ver los colores. Desconectar lo revoca. Mira el README de Connect.

## Sintaxis de las tareas

| Signo                                                | Significado                                                                        | Lo define                                                            |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `⏳`                                                 | **fecha**: cuándo piensas hacer la tarea (lo que usan Hoy, Próximo y el calendario) | Tasks (scheduled)                                                    |
| `📅`                                                 | **límite**: la fecha en que tiene que estar hecha, como una ficha aparte           | Tasks (due)                                                          |
| `🛫` `✅` `❌` `➕`                                  | inicio, hecha, cancelada, fecha de creación                                       | Tasks                                                                |
| `🔺` `⏫` `🔼` `🔽` `⏬`                             | prioridad (P1, P2, P3, P4, P4)                                                     | Tasks                                                                |
| `🔁`                                                 | repetición (`every day`, `every 2 weeks`, `every monday`…)                         | Tasks                                                                |
| `🆔` `⛔`                                            | id de la tarea, bloqueada por                                                      | Tasks                                                                |
| `🏁`                                                 | al completar                                                                       | Tasks (se conserva, no se interpreta)                                |
| `⏰ 19:20`                                           | hora del día                                                                       | Obdoist (no está en Tasks)                                       |
| `⏱️ 1h30m`                                           | duración prevista                                                                  | Obdoist (no está en Tasks)                                       |
| `🔔 1d,30m`                                          | recordatorios: cuánto antes de la fecha y la hora avisar (`0m` es a esa hora)     | Obdoist (no está en Tasks)                                           |
| `👤 [[Ana López]]`                                   | asignado: una nota de miembro                                                     | Obdoist (no está en Tasks)                                           |
| `🧭 [[OBJ-03 - Health routine]]`                     | el objetivo al que se alinea esta tarea o hábito (uno por línea)                  | Obdoist (no está en Tasks)                                           |
| `🎯 3`                                               | veces por semana o mes, con `🔁 every week` / `🔁 every month` (un hábito flexible) | Obdoist (no está en Tasks)                                         |
| `^hb-3f9a2c`                                         | id de bloque que ata una tarea recurrente a su registro de hábito                 | Obdoist (un id de bloque normal de Obsidian)                         |
| `- > texto`                                          | descripción, como línea hija con sangría                                          | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: texto`                 | comentario, como línea hija con sangría                                           | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: 👤 [[Ana López]] texto` | comentario firmado por un miembro                                                 | Obdoist |

`🔽` y `⏬` son ambos P4, que es también la prioridad de una tarea sin marca de prioridad. Los filtros lo llaman `p4`.

Una tarea empezada se escribe `- [/] …` (el estado «En curso» de Tasks). Márcala desde el menú **⋯** de una tarea (**Empezar** / **Detener**, también en la barra de selección) y su círculo se muestra medio lleno; completarla funciona como siempre. Una tarea padre se muestra igual en cuanto cualquier subtarea bajo ella está completada (y también cada tarea por encima); la línea sigue siendo `- [ ]` hasta que la empiezas o la completas. Para ver solo las empezadas, activa **Solo en curso** en el menú **Diseño** de una vista, o usa `in progress` en un filtro personalizado (por ejemplo `in progress & p1`).

**Cancelar** (el mismo menú, y la barra de selección) escribe `- [-] … ❌` con la fecha de hoy. La tarea sale de la lista abierta, y **Mostrar canceladas (n)** debajo las trae de vuelta, igual que **Mostrar completadas** hace con las terminadas. En **Hoy** ese enlace muestra las canceladas hoy. **Restaurar**, o el círculo, devuelve una a `- [ ]`. Cancelar no pasa una tarea repetitiva a su fecha siguiente (para eso usa **Saltar esta vez**), y sus subtareas se quedan como están.

Obdoist sigue a Todoist aquí: la **fecha** es `⏳` y el **límite** es `📅`. Una tarea que solo tiene `📅` (notas antiguas, otras herramientas) sigue funcionando: esa fecha se usa como su fecha hasta que la editas, y entonces pasa a `⏳`. Una tarea repetitiva tiene fecha y no tiene límite. Elegir una repetición oculta el límite y, la próxima vez que se escribe la línea, quita `📅` si ya hay una fecha `⏳`. Una tarea repetitiva que solo tiene `📅` sigue usando esa como su fecha.

`⏰`, `⏱️`, `👤` y `🔔` no son campos de Tasks. El plugin Tasks lee los campos desde el final de la línea y se detiene en el texto que no conoce, así que Obdoist los escribe siempre justo después del título y los campos estándar después: `- [ ] Llamar a Ana ⏰ 12:30 ⏱️ 30m 🔔 30m ⏫ ➕ 2026-11-10 📅 2026-11-11`. Los signos desconocidos no se quitan nunca. Un trozo dentro de `🔔` que no es un desfase relativo (una hora absoluta futura) se conserva cuando se editan los recordatorios.

**Ajustes → Recordatorios al crear** escribe los desfases elegidos en cada tarea que Obdoist crea y que tiene fecha; una tarea sin fecha no recibe ninguno. Añadir tarea rápida los muestra en la ficha, así que esa tarea puede quitarlos. Vacío no añade nada. Sin hora en la tarea, un recordatorio usa **Hora de los recordatorios** (09:00 si no la cambias). Con Obsidian abierto, un recordatorio debido muestra un aviso y una notificación del sistema, incluidos los perdidos en las últimas 12 horas.

## Añadir una tarea

![Añadir rápido leyendo la fecha, la prioridad, la etiqueta, el proyecto y la subtarea del texto escrito](screenshots/add-task.webp)

Añadir tarea rápida lee estos signos de lo que escribes:

| Escrito                              | Pone                                                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `p1` … `p4`                          | prioridad. `p4` es la más baja, igual que no poner marca                                                       |
| `#trabajo`                           | una etiqueta. Se queda en el título                                                                            |
| `@proyecto`                          | el proyecto                                                                                                    |
| `+ana`                               | el asignado. Un nombre que no es un miembro se queda en el título                                             |
| `~objetivo`                          | el objetivo. `~salud` coincide con una nota de objetivo por una palabra o un prefijo; un nombre desconocido se queda en el título |
| `/padre`                             | una subtarea de esa tarea. Gana la última `/`. Con `@proyecto` en la línea, solo coincide una tarea de ese proyecto |
| `tomorrow 5pm`, `next tuesday 11:30`, `every monday` | la fecha, la hora y la repetición. Esas palabras salen del nombre                                 |

Un proyecto, un miembro y una tarea padre coinciden por prefijo (`@web` encuentra Web launch, `+ana` encuentra Ana López). Entrecomilla un nombre con espacios: `@"Web launch"`, `/"Diseñar la API"`. `+` es una sola palabra. `@5pm` y `@17:00` siguen siendo horas salvo que un proyecto se llame exactamente así.

**Conservar en el nombre**, bajo el campo, devuelve la frase de la fecha al título; la fecha y la hora se quedan. Editar una tarea conserva cada palabra. Reescribir el nombre lo vuelve a leer, y las fichas de fecha, hora y repetición siguen lo que dice. Una ficha que cambias a mano se mantiene hasta la siguiente reescritura.

**Subtareas y dependencias, antes de añadirla.** Junto a las fichas, añadir tarea rápida tiene **Subtarea**, **Bloqueada por** y **Bloquea**. Escribe una subtarea y pulsa Intro para añadirla (Intro otra vez para la siguiente; Ctrl/Cmd+Intro añade la tarea). **Bloqueada por** elige tareas abiertas que tienen que completarse antes; **Bloquea** elige tareas abiertas que tienen que esperar a la nueva. No se escribe nada hasta **Añadir tarea**: las subtareas van bajo la tarea nueva, y Obdoist da un `🆔` a las tareas que no lo tienen y escribe los enlaces `⛔`. Un par que se esperaría el uno al otro, directamente o a través de otras tareas, se rechaza.

## Cuando una tarea no cabe en la línea

Una tarea es una línea. Un párrafo de contexto cabe debajo como descripción (`- >`) o como comentario. Algunas tareas se pasan de eso: un briefing, una especificación, una página de notas que quieres enlazar, incrustar y encontrar por su cuenta. Ese contenido es una nota. Deja las fechas, la prioridad y el asignado en la línea, y apunta el título a la nota:

```markdown
- [ ] [[Notas de la reunión de diseño]] ⏫ ➕ 2026-11-10 ⏳ 2026-11-12
```

El wikilink es un enlace normal de Obsidian. Púlsalo para abrir la nota, pásale el cursor para previsualizarla. En una fila de tarea el título también pinta un enlace markdown, código en línea, **negrita**, *cursiva*, ==resaltado== y ~~tachado~~. Se anidan, así que `==**negrita**==`, `~~*cursiva*~~` y `==🔴***texto***==` conservan cada estilo. El diálogo de la tarea muestra ese mismo formato en el título; pulsa el título para editar las marcas. Un resaltado de color conserva el color: `==🔴urgente==` es rojo, y lo mismo para naranja, amarillo, verde, azul y morado, círculo o cuadrado. El emoji no se muestra. El diálogo de la tarea muestra **Abrir nota** siempre que el título contiene un wikilink, sea el título entero o esté junto a otras palabras (`Revisar el briefing [[Notas de la reunión de diseño]]`). Marcar la casilla completa la tarea; la nota se queda donde está.

![El diálogo de la tarea, con subtareas y comentarios](screenshots/task-detail.webp)

Desde el diálogo de la tarea o desde añadir tarea rápida, **Adjuntar** pone archivos en cola. **Crear nota**, el interruptor de al lado, crea una nota aunque no haya archivos. El interruptor se oculta cuando el título ya enlaza una nota. Al guardar, Obdoist crea la nota en la carpeta de notas (`Obdoist/notes` por defecto; **Ajustes → Carpeta de notas**) cuando el título todavía no es un wikilink, convierte el título en ese enlace y añade los archivos al final. Los archivos viven en `files` dentro de esa carpeta (`![[Obdoist/notes/files/foto.png]]`). Si el título ya enlaza una nota, los archivos se añaden a esa nota esté donde esté. Cancelar el diálogo no escribe nada. Borrar una tarea pregunta si tirar también su nota a la papelera. Cuando el borrado abarca varias notas distintas, cada una se puede conservar o tirar por separado. Un archivo se quita solo cuando ninguna otra nota lo enlaza.

## Miembros y asignados

Un **miembro** es una nota en la carpeta de miembros (por defecto `Obdoist/members`; el nombre de la nota es el nombre; frontmatter opcional `email`, `color`, `avatar`; **Ajustes → Propiedad del correo del miembro** indica otra propiedad si guardas el correo en otra). Asigna una tarea con `👤 [[Miembro]]`, desde el diálogo de la tarea, el menú de la fila o añadir tarea rápida. Las tareas muestran el avatar del miembro, los comentarios pueden ir firmados por un miembro, y **Diseño** puede filtrar y agrupar por asignado.

`avatar` es un wikilink o una ruta del vault a una imagen (`[[avatars/ana.jpg]]`), o una URL `https://`. Sin uno, el avatar son las iniciales del miembro sobre su color. Una imagen que falta vuelve a las iniciales.

La página **Miembros** de la barra lateral los gestiona sin abrir las notas. **+** crea un miembro; pulsa uno para editar su **nombre**, **color** y **avatar** (sube una de tu dispositivo, pega una imagen, elige una del vault, o pega una URL `https://`), con una vista previa en vivo. El selector de color es la paleta compartida; **Automático** mantiene un color derivado del nombre. Una imagen subida o pegada se copia en `files`, dentro de la carpeta de miembros.

Cambiar el nombre **renombra también la nota**, así que con «Actualizar enlaces internos automáticamente» de Obsidian activo, cada `👤 [[Nombre]]` sigue. Si esa opción está apagada, Obdoist avisa antes. El otro frontmatter (`email`, `role`…) y el texto de la nota no se tocan. «Yo», cualquier filtro de asignado guardado en Diseño y el `assigned: "Nombre"` de los filtros personalizados siguen un renombrado, en el mismo paso de deshacer. Una parte de un nombre (`assigned: ana`) sigue solo cuando elegía a ese miembro solo y dejaría de coincidir; si también cogía a otros miembros, se queda como la escribiste.

El menú **⋯** pone o quita **Yo**, abre la nota y elimina el miembro. La nota va a la papelera, y la confirmación dice cuántas tareas y comentarios lo mencionan. Esos conservan el nombre, sin enlace.

En **Ajustes → Yo (tu miembro por defecto)** escribe tu nombre: si ningún miembro lo tiene, Obdoist crea tu nota de miembro. «Yo» firma tus comentarios por defecto y alimenta **Asignadas a mí**, la opción **Yo** de Diseño y la consulta `assigned: me`.

## Editar varias tareas a la vez

Mantén **Cmd/Ctrl** y pulsa una tarea para seleccionarla, o **Mayús** y pulsa para seleccionar el rango desde la última que pulsaste. En táctil (o con el ratón) usa el botón **Seleccionar** de la cabecera, o **Seleccionar** en el menú **⋯** de una tarea: los círculos se vuelven casillas de selección y aparece una barra abajo con **Seleccionar todo**, **Completar / Reabrir**, **Fecha**, **Prioridad**, **Etiquetas**, **Asignado**, **Proyecto** y **Eliminar**. Pulsar con el botón derecho una tarea seleccionada abre las mismas acciones como menú. **Esc** (o ✕) sale de la selección.

Completar se salta las tareas bloqueadas por una dependencia sin terminar, y dice cuántas se saltó. Las etiquetas muestran una casilla por etiqueta: marcada cuando todas las tareas seleccionadas la tienen, una raya cuando solo algunas. Mover o eliminar una tarea se lleva sus subtareas, así que una subtarea seleccionada junto con su padre no se toca dos veces. Funciona en la lista, el tablero y la agenda del calendario; los cambios se escriben una tarea tras otra y el lote entero es un paso de **Deshacer**.

## Deshacer

Cada cambio hecho a través del plugin (completar, editar, mover o eliminar una tarea, ediciones en lote, añadir una tarea, proyectos, secciones, miembros) muestra un aviso con un botón **Deshacer** durante unos segundos. El comando **Deshacer el último cambio** retrocede más, una acción cada vez (se guardan las últimas 30 mientras Obsidian está abierto). Deshacer devuelve las notas afectadas a como estaban, pero solo si ninguna ha cambiado desde la acción: si tú o una sincronización editasteis una entretanto, no se toca nada y se te dice por qué. Las ediciones que haces directamente en las notas no forman parte de este historial.

## Hábitos

Cada tarea recurrente (`🔁`) es un hábito. La primera vez que completas uno, Obdoist da a la línea un id de bloque (`^hb-3f9a2c`, copiado a cada ocurrencia) y abre una nota de registro en la carpeta de hábitos (`Obdoist/habits` por defecto; mira **Ajustes → Carpeta de hábitos**; déjala vacía para apagar el registro). La tarea sigue siendo una línea; el registro guarda una línea por día:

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

`✅` es hecho y `⏭` es saltado a propósito; un día que el horario pedía y no tiene línea es un fallo. Completar una tarea añade hoy, reabrirla quita ese día, y **Saltar esta vez** (menú de la tarea) pasa una tarea recurrente a su fecha siguiente y registra el día saltado. El horario se guarda con el día en que empezó a aplicarse, así que cambiar `every day` por `every weekday` no reescribe el pasado. El primer registro cuenta también las completaciones anteriores de la misma tarea recurrente en la misma nota. Renombrar la tarea no parte su historial: el id de bloque es la identidad. Los registros son notas normales, así que puedes editarlos a mano o consultarlos desde otras herramientas. Deshacer cubre la tarea y su registro en un paso.

**Hábitos flexibles.** `🔁 every week` más `🎯 3` (abre **Objetivo flexible** en el menú de repetición, o **Personalizado…**, y pon el recuento — o escribe `3`) significa «tres veces por semana» (o por mes, de 1 hasta una marca al día). Cada marca registra hoy y la fila muestra `2/3`; cuando se alcanza el objetivo la tarea se completa y pasa al inicio de la semana o el mes siguiente. Marcar otra vez el mismo día lo deshace. Las semanas empiezan el día puesto en **Ajustes**.

La página **Hábitos** empieza con **Hoy**: los hábitos que tocan hoy o antes, cuántos llevas hechos, y un círculo en cada uno que hace lo mismo que completar su tarea (púlsalo otra vez para quitarlo). Después van los demás hábitos y, al final, los terminados o sin tarea. Cada fila muestra su regla, una cuenta como `2/3 esta semana` si es flexible, la racha, el cumplimiento de 30 días y las semanas recientes. Abre un hábito para ver su historial de 12 meses, el cumplimiento de 30 días (comparado con los 30 anteriores), 90 días y 12 meses, un patrón por día de la semana y una tendencia por semana, o por mes si el hábito se cuenta por meses. Elige un día del historial para marcarlo **Hecho**, **Saltado** o **Vacío**, que es como rellenas un día que olvidaste; las flechas de ese menú, o las del teclado, pasan de un día a otro. Un día anterior a hoy solo cambia el registro.

Un día cuenta como cumplido si el hábito se hace antes de la siguiente vez que toca: un hábito del lunes hecho el martes está cumplido, y el lunes se dibuja como *hecho otro día*. Si lo haces otra vez antes de la siguiente, esa queda cumplida por adelantado. `when done` cuenta desde la última vez que se hizo. Una racha cuenta días, veces, o las semanas o meses de un hábito flexible, y empieza de nuevo cuando un hábito cambia de unos a otros; los días saltados no la rompen, los saltos rebajan lo que pide una semana o un mes flexible, y un periodo que el hábito solo cubrió en parte no es un fallo. Un hábito que apunta a un objetivo muestra ese objetivo en la fila; completarlo no cambia el progreso del objetivo.

![La página Hábitos, con los días recientes de cada hábito](screenshots/habits.webp)

![Un hábito con su mapa de calor de 12 meses, tasas de cumplimiento y tendencia semanal](screenshots/habit-detail.webp)

## Objetivos

Un objetivo es una nota, no un proyecto. El proyecto es donde vive la línea; el objetivo es para qué es. Una tarea tiene como máximo un objetivo, y no tener ninguno está bien.

Las notas de objetivo viven en `Obdoist/goals` (**Ajustes → Carpeta de objetivos** puede apuntar a otro sitio). Obdoist lee esa carpeta de forma recursiva y se queda con las notas cuyo frontmatter dice `type: goal`, o que llevan la etiqueta `goal`. Lee `status` (`active`, `paused`, `completed`, `abandoned`), `area`, `why`, `assignee`, `horizon`, `start`, `end` y `focus` (`true`). Las casillas dentro de una nota de objetivo se quedan en la nota; no son tareas.

El enlace se escribe en la línea, igual que un asignado, y puede ir junto a un recuento de hábito flexible:

```markdown
- [ ] [[Kettlebell]] #health 🧭 [[OBJ-03 - Health routine]] 🎯 3 🔁 every week
```

La línea es la fuente de verdad. Un registro de hábito copia `goal:` a su frontmatter igual que copia `project:`.

**+** en la página de Objetivos crea un objetivo en esa carpeta. El diálogo edita el nombre, el estado, el responsable, el área, el porqué, el horizonte, las fechas, el foco y la portada. **Área de vida** sugiere las áreas que ya usan otros objetivos y las notas de área mientras escribes (o todas cuando el campo está vacío); un nombre que no está en la lista se crea tal como lo escribiste. **Horizonte** es una lista (mes, trimestre, medio año, año): elegir uno rellena **Fin** a partir de **Inicio** (un trimestre desde el 1 de septiembre termina el 30 de noviembre) cuando Fin está vacío o se rellenó así, y una fecha que escribiste se deja quieta. Un objetivo nuevo no tiene horizonte ni fechas hasta que los pongas, y elegir **Sin horizonte** quita las fechas que rellenó un horizonte. **Asignado a** es un miembro, como en una tarea: se guarda como `assignee: "[[Ana López]]"` y se ve como avatar en la tarjeta, en la página del objetivo y en el Gantt. Diseño puede agrupar los objetivos por horizonte. La portada es la clave de frontmatter `cover`: un wikilink a una imagen del vault, o una URL `https://`. Se muestra en la tarjeta y en la página del objetivo. Arrastra la vista previa de la portada en el diálogo para elegir qué parte de la imagen se ve; la elección se guarda como `cover-position` (por ejemplo `"30% 70%"`) y se usa en la tarjeta y en la página del objetivo, y una imagen distinta vuelve a empezar centrada. El texto largo vive en la nota markdown. Renombrar un objetivo reescribe `🧭 [[…]]` en las líneas de tarea y `goal:` en los registros de hábito. Una portada subida o pegada se copia en `files`, dentro de la carpeta de objetivos.

**Objetivos** en la barra lateral muestra primero los objetivos **En foco** (hasta tres, marcados `focus: true`; con un foco puesto, los demás objetivos activos se retiran), y después el resto agrupado por área. Los que están en pausa se atenúan. Los completados y abandonados se quedan en un bloque cerrado. Abre un objetivo para ver sus tareas, con **Añadir tarea** al final de la lista (crea la línea en el proyecto que eliges, ya enlazada) y **Asociar existente** al lado. Esa búsqueda lista tareas que todavía no están en este objetivo, primero las abiertas sin objetivo; pulsa una para escribir `🧭` en su línea, y el cuadro sigue abierto para poder asociar varias. Después van sus hábitos, con la racha y el cumplimiento de 30 días. Los dos iconos arriba a la derecha de la página de un objetivo abren la nota en Obsidian (el markdown) y editan el objetivo.

![La página Objetivos: objetivos en foco, con barras de progreso, y objetivos en pausa](screenshots/goals.webp)

La página de Objetivos muestra sus tarjetas en una cuadrícula: una columna en un teléfono en vertical, dos o tres en horizontal o en un panel ancho. El botón **Diseño** (arriba a la derecha, como en las vistas de tareas) las agrupa por área, estado, horizonte o responsable, o no las agrupa, las ordena por nombre, fecha de fin, fecha de inicio o progreso en cualquier dirección (o **Manual**: cada tarjeta tiene entonces un asa para arrastrarla junto a otra tarjeta de la misma sección, y el orden se recuerda, también en el Gantt), fija el número de columnas (o lo deja automático) y filtra a un área o a un responsable (también **Yo** y **Sin asignar**). La elección se recuerda. El primer botón del menú cambia **Tarjetas** a **Gantt**: cada objetivo se vuelve una barra desde su `start` hasta su `end` (un objetivo con una sola fecha es una barra de un día, uno sin fechas se lista bajo *Sin fecha*), la parte rellena de la barra es su progreso, y una barra pasada su fin que no está hecha se pone roja. La línea de tiempo usa la misma agrupación, orden y filtros, tiene escalas de día, semana y mes y un botón **Hoy**, y puedes arrastrar una barra para mover el objetivo o arrastrar un borde para cambiar `start` o `end` en la nota. Pulsa una barra o un nombre para abrir el objetivo. Agrupados por estado, cada objetivo se lista bajo Activo, En pausa, Completado o Abandonado; si no, los objetivos son los activos. Los objetivos en pausa, completados y abandonados están ocultos; **Mostrar pausados (N)**, **Mostrar completados (N)** y **Mostrar abandonados (N)** bajo los objetivos (en las tarjetas y en el Gantt) los listan, cada uno en su sección, y **Ocultar** los guarda otra vez. La elección se recuerda.

Los **resultados clave** se listan en la página del objetivo: marca uno, púlsalo para reformularlo, arrastra su casilla para cambiar el orden, quítalo, o pulsa **Añadir resultado clave** abajo y escribe uno nuevo. Se guardan como casillas bajo un encabezado `## Key results` en la nota, así que también puedes editarlos ahí. El botón **ⓘ** junto al título de las páginas de Objetivos y Hábitos, y junto a *Resultados clave* en la página de un objetivo, abre una explicación corta de en qué se diferencian los resultados clave, las tareas y los hábitos.

![La página de un objetivo con su portada, resultados clave y tareas vinculadas](screenshots/goal-detail.webp)

Los resultados clave son el titular del objetivo (la barra más gruesa, con un porcentaje más marcado al lado). Debajo, como dos barras finas, cada objetivo muestra dos medidas más cuando tiene algo que contar: **Tareas** (hechas de entre todas las tareas del objetivo, dejando fuera hábitos y canceladas) y **Hábitos** (el cumplimiento medio de 30 días de sus hábitos). Una tercera, **Tiempo**, muestra cuánto del tiempo entre `start` y `end` ha pasado y cuánto queda (objetivos activos con ambas fechas). Por debajo de un mes cuenta días; a partir de un mes dice meses y días (`quedan 3 meses y 12 días`), y a partir de un año, años y meses. Cuando la tarjeta es demasiado estrecha para eso, vuelve al número de días. Una marca pequeña en la barra de resultados clave señala el mismo punto, así que un relleno que se queda antes de la marca va por detrás del calendario. El relleno toma el color de esa distancia: verde a 10 puntos del calendario o por delante, naranja hasta 25 puntos por detrás, y rojo más allá o cuando la fecha de fin ha pasado sin terminar. Tareas y hábitos usan los mismos colores contra el mismo punto, y también el relleno del Gantt; la barra de tiempo se queda gris. Solo los resultados clave son el *progreso* con el que Diseño ordena y con el que el Gantt rellena sus barras.

**Progreso** es la parte de resultados clave hecha: las casillas bajo ese encabezado (`[x]` hecho, `[-]` descartado y no contado). Uno abierto que termina en `(3/5)` cuenta como tres quintos. Las tareas no lo mueven. Un objetivo sin resultados clave no muestra porcentaje, y en su lugar está el cumplimiento de 30 días de sus hábitos.

**Decisiones.** Un objetivo activo que termina en 30 días (o que ya terminó) lo muestra. Si además está por debajo del 60 % hecho, o pasado su fin, la tarjeta lo dice y ofrece **Pausar** y **Dejar ir**. Un objetivo está *sin movimiento* cuando no tiene ninguna tarea con fecha en 21 días, ninguna terminada en ese tiempo y ninguna entrada en su `## Review log` (`- **2026-11-12:** …`) en los últimos 45 días; recibe los mismos dos botones.

**Áreas.** Una nota en la carpeta de objetivos con `type: area` y una línea `direction:` muestra esa línea bajo el nombre del área. El nombre de la nota es el área salvo que ponga `area:`.

La misma ficha está en la fila, en el diálogo de la tarea, en añadir tarea rápida (`~`) y en la barra de selección. **Agrupar** por objetivo, y filtrar con `goal`, `!goal` o `goal:`. **Resumen** añade una tira de la semana en curso: cada objetivo activo, las tareas y hábitos con fecha que apuntan a él, y después las tareas con fecha que no apuntan a ninguno. Un objetivo activo sin nada esta semana es la pista. Marcar un hábito no mueve el `progreso`.

## Archivar proyectos

Un proyecto es una nota en la carpeta de proyectos (crea uno con el **+** junto a **Mis proyectos**, o añade una nota ahí). Pon `status: done` o `status: archived` en su frontmatter (o usa el botón de archivar en la cabecera del proyecto) y sale de la barra lateral, y sus tareas dejan de aparecer en Hoy, Próximo, etiquetas y filtros. No se borra nada: el proyecto sigue accesible bajo **Filtros y etiquetas → Proyectos archivados**, desde la búsqueda y desde **Completadas**. Quita la propiedad (o pulsa **Restaurar proyecto**) para traerlo de vuelta. Otros valores como `wip` o `todo` se ignoran.

## Reordenar la barra lateral

Los proyectos, y los filtros y etiquetas fijados en la barra lateral, empiezan en orden alfabético. Arrastra una fila con el ratón para ponerla antes o después de otra, o abre su menú **⋯** (una pulsación larga en táctil) y elige **Subir** / **Bajar**. Los proyectos solo se mueven entre sus hermanos: para cambiar el padre de un proyecto usa **Mover a…**. Los filtros guardados también se pueden mover desde **Filtros y etiquetas → Filtros personalizados**. El orden se recuerda en cada dispositivo; lo que todavía no has movido sigue el orden alfabético.

## Colores de proyecto

Abre el menú **⋯** de un proyecto en la barra lateral y elige **Editar**. El diálogo cambia el nombre y la descripción, y debajo **Color** usa el mismo selector que un filtro personalizado: el acento, rojo, naranja, azul y gris, más berry, amarillo, oliva, verde, menta, teal, cielo, azul, violeta, uva, rosa y topo. **Color personalizado** elige cualquier color. Un color personalizado se guarda y se muestra como **Mis colores** en todos los selectores (proyectos, etiquetas, filtros, miembros y calendarios); pulsa uno con el botón derecho para quitarlo, o gestiónalos en **Ajustes → Colores guardados**. El color se guarda en la nota del proyecto (`color: berry`, o `color: "#e5527a"`), así que viaja con el vault. Los nombres ya en uso (`accent`, `p1`, `p2`, `p3`, `gray`) se quedan como están. **Predeterminado** lo quita. El color se escribe cuando guardas el diálogo.

El nombre es el proyecto. Los subproyectos se quedan debajo (`parent:` sigue), los registros de hábito conservan el proyecto, y el diseño guardado, el orden de la barra lateral y las consultas de filtro que lo nombran también. Las tareas son líneas de la nota, así que se mueven con ella. Un nombre que ya tiene otro proyecto se rechaza. `\ / : * ? " < > | # ^ [ ]` no pueden formar parte de un nombre.

La descripción de un proyecto es el párrafo sin formato bajo `# Tasks`, el mismo tipo de párrafo que una sección guarda bajo su encabezado. Se muestra bajo el título del proyecto; púlsalo para editarlo. Un proyecto nuevo puede empezar con una.

## Subproyectos

Un proyecto puede estar dentro de otro. Abre el menú **⋯** de un proyecto en la barra lateral y elige **Nuevo subproyecto…**, o **Mover a…** para poner un proyecto existente bajo otro (o devolverlo al **Primer nivel**). La jerarquía vive en la nota del proyecto, como un enlace en su frontmatter:

```yaml
---
parent: "[[Web launch]]"
---
```

También puedes escribir esa propiedad a mano. El anidado es solo organizativo: los subproyectos se sangran bajo su padre en la barra lateral, que tiene un chevron para plegarlos y un contador que suma las tareas abiertas de todo lo que hay debajo. Un subproyecto muestra una ruta de navegación sobre su título. Abrir un padre muestra **solo sus propias tareas**, nunca las de sus subproyectos.

- **Archivar** un proyecto archiva también los subproyectos que tiene debajo. El aviso de un subproyecto archivado así ofrece restaurar el proyecto de arriba.
- **Eliminar** un proyecto sube sus subproyectos a su padre (o al primer nivel); solo su propia nota y sus tareas van a la papelera.
- Un proyecto no puede colocarse bajo sí mismo ni bajo uno de sus propios subproyectos. Si una nota apunta a un padre que no existe, el proyecto se muestra en el primer nivel.

## Secciones

Las secciones son encabezados del nivel 2 hacia abajo (`##`, `###`, …). Un encabezado de nivel 1 no agrupa tareas; una nota de proyecto nueva empieza con `# Tasks`, y el párrafo bajo ese encabezado es la descripción del proyecto. Las tareas bajo un encabezado pertenecen a esa sección hasta el siguiente encabezado. Desde la cabecera de la sección puedes añadir una, renombrarla y editar su descripción, que es el párrafo sin formato bajo el encabezado. Muévela arriba o abajo entre secciones del mismo nivel (en el tablero, a la izquierda o a la derecha), o arrastra la cabecera. Eliminar una sección quita el encabezado. Las tareas se quedan en el proyecto.

Sin otra agrupación, el tablero usa esas secciones como columnas.

## Etiquetas

Una etiqueta es un `#nombre` en la línea de la tarea. **Filtros y etiquetas** las lista. Fija una en la barra lateral para tener el recuento de tareas abiertas, y tíñela con la misma paleta que un proyecto, o con un color personalizado.

**Renombrar** reescribe la etiqueta en cada tarea. Si el nombre nuevo ya existe, las tareas pasan a esa etiqueta. El fijado, los filtros guardados y el color siguen al nombre nuevo. Un color que el destino ya tiene se conserva.

## Filtros personalizados

Crea tus propios filtros desde **Filtros y etiquetas → Filtros personalizados → +**, con una consulta al estilo de Todoist. Fija un filtro en la barra lateral para tener un contador en vivo. Las palabras clave de la consulta son siempre inglés; las fichas de sugerencia bajo el campo se muestran en tu idioma e insertan el término en inglés al pulsarlas.

![El diálogo de nuevo filtro, con la consulta, las sugerencias y el color](screenshots/filters.webp)

Un filtro es una nota en la carpeta de filtros (**Ajustes → Carpeta de filtros**, `Obdoist/filters` por defecto), una nota por filtro:

```yaml
---
type: filter
id: k7m2pqa1
query: "p1 & (today | overdue)"
color: p1
---
Descripción opcional para el equipo.
```

El nombre de la nota es el nombre del filtro (una propiedad `name` se añade solo cuando el nombre contiene un carácter que un nombre de archivo no admite). `id` es estable: renombra la nota y el fijado, el orden y el diseño que van por el `id` se quedan. Puedes crear o editar un filtro desde el diálogo o a mano en la nota; una nota sin `type: filter`, un `id` y una `query` (una que Sync todavía no ha terminado de entregar) se ignora. Renombrar un proyecto, una etiqueta o un miembro reescribe las consultas que lo nombran, en el mismo paso de deshacer.

Como los filtros son notas, un vault compartido con Obsidian Sync los comparte, y dos personas que editan filtros distintos no se pisan (Sync fusiona notas, pero sustituye un archivo de ajustes entero). Si dos notas acaban con el mismo `id` (Sync conserva ambas cuando dos dispositivos cambian el mismo archivo), Obdoist usa la editada más recientemente y dice cuál ignoró. Lo personal se queda en el `data.json` del plugin en cada dispositivo: si un filtro está fijado en la barra lateral (un filtro que hizo otra persona empieza sin fijar), el orden de la barra, el diseño de un filtro y el filtro que elige las tareas para la sincronización de calendario.

Los filtros guardados por una versión anterior en `data.json` se vuelven notas la primera vez que arranca esta versión. Un filtro que ya tiene una nota con su `id` no se vuelve a escribir, y `data.json` los suelta solo cuando cada nota está en su sitio.

| Tipo              | Términos                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Fecha (`⏳`)      | `today`, `tomorrow`, `overdue`, `no date`, `7 days` (o `next 7 days`), `date:`, `before:`, `after:` (ISO o lenguaje natural) |
| Límite (`📅`)     | `deadline` (o `with deadline`), `no deadline`, `overdue deadline`, `deadline:`, `deadline-before:`, `deadline-after:`         |
| Prioridad         | `p1` … `p4`                                                                                                                    |
| Etiquetas / proyectos | `#etiqueta`, `/proyecto`, `/"con espacios"`, `*` final como comodín, `/inbox`                                             |
| Personas          | `assigned`, `unassigned`, `assigned: ana` (una palabra del nombre; entrecomilla los nombres con espacios), `assigned: me`    |
| Objetivos         | `goal` (tiene uno), `!goal` (ninguno), `goal: nombre` (una palabra de la nota)                                                |
| Estado            | `in progress`, `blocked`, `recurring`, `subtask`, `time` (tiene hora), `description`, `completed`, `cancelled`               |
| Texto             | `"una frase"`, `search: palabra`                                                                                              |
| Operadores        | `&` / `and`, `\|` / `or`, `!` / `not`, paréntesis                                                                             |

Ejemplos: `p1 & (today | overdue)` · `#work & !blocked` · `/"Web launch" & after: friday` · `deadline & overdue deadline` · `7 days & p1 | p2` (el Y ata más fuerte que el O).

Los filtros solo devuelven tareas abiertas salvo que la consulta contenga `completed` o `cancelled`.

## Clientes de IA

Obdoist puede responder a un cliente de IA (Cursor, Claude y cualquier otro que hable MCP) con las mismas operaciones de tareas que la aplicación: hoy, vencidas, completar, saltar un hábito, añadir un comentario. No le entrega la nota al modelo para que la reescriba.

Está apagado hasta que **Ajustes → Acceso para IA** está activo. Ese ajuste está en la aplicación de escritorio. Obdoist escucha entonces solo en este ordenador, con un token. **Copiar configuración** pone la dirección y el token en el portapapeles; pégalo una vez en los ajustes MCP del cliente de IA. La aplicación tiene que estar abierta. Cierra Obsidian y el cliente no tiene a quién llamar.

El nombre del servidor incluye el nombre del vault, y cada vault guarda su propio puerto. Abre dos vaults y añade una entrada MCP por vault, usando el bloque copiado de ese vault. No editan las notas el uno del otro. Si las dos entradas están activas en el mismo chat, elige el servidor cuyo nombre coincide con el vault que quieres.

## Red y privacidad

**Red.** Obdoist contacta con internet en dos casos, ambos opcionales y apagados hasta que los configures: los enlaces ICS que añades en **Ajustes → Calendarios**, que se descargan de la dirección que diste, y `https://connect.obdoist.com` cuando entras en una cuenta de Obdoist Pro (el horario de recordatorios y, si lo activas, la [sincronización de calendario](#sincronización-de-calendario-obdoist-pro) descrita más arriba). Nada más sale del dispositivo.

Los recordatorios con Obsidian abierto se quedan en el dispositivo. Obdoist Pro, de pago a través de Paddle, es opcional: con una cuenta iniciada el plugin puede subir un horario de 48 horas con títulos, horas y proyectos para que un servidor aparte los envíe por email cuando la aplicación está cerrada. Las rutas de archivo, el texto de las notas y los comentarios se quedan en el vault. Los nombres de tus notas de miembro y su propiedad `email` también suben, para que la página Vaults de tu cuenta liste a tus miembros y rellene el correo al invitarlos; a nadie se le escribe hasta que pulsas Invitar. Una cuenta se puede conectar desde varios vaults: cada vault guarda un id aleatorio en sus propios ajustes y el servidor sustituye solo los recordatorios de ese vault, así que abrir un segundo vault no borra el primero.

## Nota de apoyo

Cuando un hábito llega a una racha de 7 días previstos, o cuando se completan 50 tareas, Obdoist muestra una nota de apoyo dentro de la vista, con enlaces a [GitHub Sponsors](https://github.com/sponsors/christenbc) y [Buy Me a Coffee](https://buymeacoffee.com/christen.bc). Cerrarla, o seguir cualquiera de los enlaces, quita la nota y no vuelve. Los ajustes muestran siempre la misma nota al final.

## Desarrollo

```bash
npm install
npm run build   # comprobación de tipos y empaquetado a main.js
npm test        # vitest
npm run dev     # modo observación (junto al plugin Hot Reload)
```

Copia `main.js`, `manifest.json` y `styles.css` a `<vault>/.obsidian/plugins/obdoist/`.
