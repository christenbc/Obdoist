[English](guide.md) · [Español](guide.es.md) · [Deutsch](guide.de.md) · [Français](guide.fr.md)

# Guia do Obdoist

Como funciona cada parte do Obdoist, em detalhe. Para saber o que é e como instalar, veja o [README](../README.pt-BR.md).

## Conteúdo

- [Requisitos](#requisitos)
- [Onde ficam as tarefas](#onde-ficam-as-tarefas)
- [Barra lateral](#barra-lateral)
- [Layout](#layout)
- [Sincronização de calendário (Obdoist Pro)](#sincronização-de-calendário-obdoist-pro)
- [Sintaxe das tarefas](#sintaxe-das-tarefas)
- [Adicionar uma tarefa](#adicionar-uma-tarefa)
- [Quando uma tarefa não cabe na linha](#quando-uma-tarefa-não-cabe-na-linha)
- [Membros e responsáveis](#membros-e-responsáveis)
- [Editar várias tarefas de uma vez](#editar-várias-tarefas-de-uma-vez)
- [Desfazer](#desfazer)
- [Hábitos](#hábitos)
- [Objetivos](#objetivos)
- [Arquivar projetos](#arquivar-projetos)
- [Reordenar a barra lateral](#reordenar-a-barra-lateral)
- [Cores de projeto](#cores-de-projeto)
- [Subprojetos](#subprojetos)
- [Seções](#seções)
- [Etiquetas](#etiquetas)
- [Filtros personalizados](#filtros-personalizados)
- [Clientes de IA](#clientes-de-ia)
- [Rede e privacidade](#rede-e-privacidade)
- [Nota de apoio](#nota-de-apoio)
- [Desenvolvimento](#desenvolvimento)

## Requisitos

Obsidian 1.11.4 ou posterior, no computador e no celular. A interface se adapta a painéis estreitos e a celulares, com gestos de toque, e todos os recursos são iguais nos dois, exceto o acesso por IA, que é só para computador. **Configurações → Idioma** segue o idioma do sistema, ou você pode escolher um.

Comandos: **Abrir tarefas**, **Abrir tarefas: Caixa de entrada**, **Abrir tarefas: Hoje**, **Abrir tarefas: Em breve**, **Abrir tarefas: Visão geral**, **Abrir tarefas: Objetivos**, **Abrir tarefas: Hábitos**, **Abrir tarefas: Filtros e etiquetas**, **Abrir tarefas: Membros**, **Abrir tarefas: Concluídas**, **Adicionar tarefa rápida**, **Desfazer a última alteração**. Numa nota, com o cursor numa tarefa (ou numa linha abaixo): **Concluir ou reabrir a tarefa sob o cursor**, **Agendar a tarefa sob o cursor para hoje**, **Agendar a tarefa sob o cursor para amanhã**, **Abrir a tarefa sob o cursor**, **Pular esta ocorrência da tarefa sob o cursor**. O acesso para IA, descrito abaixo, faz parte do aplicativo de mesa.

## Onde ficam as tarefas

O Obdoist lê uma pasta: o pai comum do arquivo da caixa de entrada e das pastas de projetos, membros, hábitos e notas. Com os padrões essa pasta é `Obdoist`.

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

`inbox.md` é para onde vão as tarefas novas (**Configurações → Arquivo da caixa de entrada**). Cada nota em `projects` é um projeto, cada nota em `members` é uma pessoa, cada nota em `habits` é o registro de uma tarefa recorrente, `notes` é onde se cria a nota própria de uma tarefa, e `goals` guarda as notas de objetivo. Os arquivos anexos vão em `notes/files`.

O arquivo da caixa de entrada é lido mesmo quando está fora dessa pasta. Se os caminhos configurados não compartilham um pai, só se leem o arquivo da caixa e essas pastas. **Configurações → Pastas excluídas** é uma lista de caminhos separados por vírgulas que são pulados.

## Barra lateral

**Buscar**, **Caixa de entrada**, **Hoje**, **Em breve**, **Visão geral**, **Objetivos**, **Hábitos**, **Filtros e etiquetas**, **Membros** e **Concluídas**, e depois **Meus projetos**. Fixe um filtro ou uma etiqueta e ele aparece em **Fixados**, com a contagem de tarefas abertas.

**Buscar** abre uma janela sobre o que você estiver fazendo (também o comando **Buscar tarefas**, ao qual você pode dar um atalho) e coincide com o título, as etiquetas, a descrição, o projeto e o objetivo de uma tarefa, primeiro as abertas. Várias palavras encontram as tarefas que têm todas, esteja cada uma onde estiver, e `#nome` encontra uma etiqueta. As setas movem, Enter abre a tarefa e Cmd/Ctrl+Enter abre a nota. Cada visão de tarefas tem o seu próprio campo, e também **Hábitos**, **Filtros e etiquetas**, **Membros** e **Objetivos**, para reduzir o que mostram. **Concluídas** lista as tarefas terminadas. Os projetos arquivados ficam em **Filtros e etiquetas**.

**Visão geral** começa com **O que fazer agora**: até cinco tarefas, cada uma com seu motivo (prazo vencido ou de hoje, bloqueia um prazo próximo, atrasada, prioridade 1, para hoje). Conclua ali mesmo, ou reagende as atrasadas com o botão ao lado. Abaixo, desenha o trabalho aberto como atrasado, hoje, o resto dos próximos 7 dias, mais tarde e sem data, com a parte que é prioridade 1. Os alertas apontam uma caixa que está parada, tarefas que deveriam ter começado e tarefas que bloqueiam um prazo próximo. **Saúde dos projetos** lista cada projeto, e suas seções, por risco. O **Grafo** desenha projetos, objetivos, pessoas e tarefas abertas, com as etiquetas como interruptor: clique um nó para abri-lo, arraste para movê-lo, Ctrl + roda para ampliar, e o quadro pode ir a tela cheia. **Carga da equipe** é o trabalho da semana por pessoa. **A semana cabe** é a carga de cada dia, com seus calendários assinados em cinza, os horários que se sobrepõem e os prazos que caem nesta semana. Informe **Configurações → Horas por dia para tarefas** para desenhar seu limite e ver quanto um dia passa dele; tarefas sem `⏱️` são contadas à parte. Clique em um dia, ou em qualquer número, para ver suas tarefas. **Ritmo, 30 dias** é uma linha de conclusões, a sequência atual, o que entrou contra o que foi terminado, esta semana contra a anterior, e com que frequência o trabalho foi terminado no prazo. **Organização** aparece quando tarefas abertas demais são prioridade 1, algumas ficam fora dos projetos e da caixa, uma tarefa pai está pela metade, uma etiqueta tem tarefas atrasadas ou uma tarefa repetida está atrasada. **Objetivos da semana** mostra a quais objetivos ativos aponta o trabalho com data, quanto cada um avançou e se está no ritmo. O botão no topo escolhe quais blocos aparecem.

Adaptável: a barra lateral vira uma gaveta em painéis estreitos e no telefone. No telefone, deslizar para a direita sobre o conteúdo abre essa gaveta em vez do painel lateral do Obsidian (deslizar para a esquerda a fecha; desligue em **Configurações → Deslizar para abrir o menu**). **Configurações → Cor da barra lateral** tinge essa barra com o destaque, ou a iguala ao fundo do conteúdo, ou ao painel lateral do Obsidian. **Configurações → Forma das caixas** desenha o botão de concluir como um círculo ou um quadrado arredondado. Arraste a borda da barra lateral para mudar a largura, e clique duas vezes nela para restaurar; a largura fica guardada em cada dispositivo.

## Layout

Lista, Quadro, Calendário e **Gantt**, no menu **Layout**. **Agrupar** por data, projeto, prioridade, etiqueta, responsável ou objetivo, e **ordenar** por prioridade, data, data de criação (`➕`), nome ou **Manual**. As tarefas que empatam na chave principal são ordenadas por data, hora e depois data de criação. O mesmo menu pode reduzir a visão a uma prioridade, uma etiqueta ou um responsável (**Eu**, **Eu e sem responsável**, **Sem responsável**, ou um membro). **Ocultar bloqueadas** deixa de fora as tarefas que esperam uma dependência. Na lista, cada título de grupo (com a descrição da seção, se houver) fica fixo no topo enquanto suas tarefas rolam.

![Um projeto no layout de lista, agrupado por seção](screenshots/layout-list.webp)

**Reordenar (lista):** arraste uma tarefa para o meio de outra para fazê-la subtarefa, ou para a borda de cima ou de baixo para colocá-la antes ou depois (a mesma nota; ela toma o nível dessa linha). No toque, mantenha uma linha pressionada para pegá-la. Reordenar passa **Layout → Ordenar** para **Manual**, que mostra as tarefas na ordem das linhas das notas.

**Quadro.** As colunas seguem o agrupamento. Num projeto que tem seções e nenhum agrupamento próprio, as colunas são as seções. Com o mouse, arraste um cartão para uma coluna para lhe dar essa data, prioridade, projeto, responsável ou seção. Uma coluna de etiqueta adiciona essa etiqueta. O título e a descrição de cada coluna ficam fixos enquanto seus cartões rolam.

![Um projeto no layout de quadro, uma coluna por seção](screenshots/layout-board.webp)

**Calendário.** Ano, mês, semana, 3 dias ou dia. O ano mostra doze meses pequenos, cada dia sombreado conforme o quanto há nele, e um clique abre esse dia na visão do mês. Nas visões de semana, 3 dias e dia, uma tarefa com `⏰` fica nessa hora, e uma sem hora é do dia inteiro. Essas visões com hora sombreiam **Configurações → Horas de descanso** (a janela pode cruzar a meia-noite; **Sombrear horas de descanso** desliga o sombreado). As tarefas do dia inteiro se dobram a partir de **Configurações → Tarefas do dia inteiro**, e o resto abre com +N, salvo se **Expandidas por padrão** estiver ligado. Nessas visões com hora, um deslize horizontal com dois dedos (ou uma roda de lado) percorre os dias enquanto você arrasta, um dia de cada vez, como o app Calendário do macOS, e cai num dia inteiro ao soltar; as setas continuam movendo uma semana inteira ou 3 dias. Numa tela de toque um dedo faz o mesmo, e um gesto segue até o dia seguinte; uma grade mais larga que o painel (uma semana no telefone) primeiro rola de lado sob o dedo e, ao chegar à borda, o deslize segue pelos dias.

![Um projeto no calendário mensal](screenshots/layout-calendar.webp)

![Um projeto no calendário semanal, com tarefas com horário](screenshots/layout-calendar-week.webp)

**Mover para um projeto:** arraste uma tarefa (ou uma seleção) da lista, do quadro ou do calendário para um projeto ou para a **Caixa de entrada** na barra lateral. No celular a barra fica oculta enquanto você arrasta: use o menu da tarefa.

**Tarefas atrasadas.** O grupo **Atrasadas** tem um botão **Reagendar** que dá uma nova data a todas as suas tarefas em um único passo de desfazer. No calendário elas ficam numa bandeja acima dos dias: arraste uma para um dia, ou para uma hora para reservar um horário (no toque, mantenha pressionada).

**Calendários assinados (somente leitura).** **Configurações → Calendários** toma o link ICS de um calendário do Google, Outlook, Apple ou qualquer outro. Cada calendário tem uma cor da mesma paleta, ou uma personalizada. Os eventos aparecem na visão Calendário sob as suas tarefas: blocos translúcidos na semana, 3 dias e dia, fichas atenuadas no mês, e uma lista na agenda do dia escolhido. Clique um para ver o detalhe. Nada é escrito de volta e nada passa por um servidor: o Obdoist baixa o link direto, no máximo a cada 15 minutos enquanto o Obsidian está aberto, e guarda a última cópia se o link cair. Eventos repetidos, exceções, ocorrências apagadas e fusos horários são expandidos para os dias na tela. O link é um segredo, porque quem o tem pode ler esse calendário. Fica no armazenamento secreto do Obsidian neste dispositivo quando o Obsidian oferece um (1.11.4 e posterior), e senão no `data.json` deste plugin; um cofre sincronizado para outro dispositivo pede o link de novo. A cópia baixada fica em `ics-cache.json`, na pasta do plugin. No Google Calendar o link é **Configurações → seu calendário → Endereço secreto no formato iCal**; no Outlook, **Configurações → Calendário → Calendários compartilhados → Publicar um calendário** (algumas contas de trabalho bloqueiam a publicação); no Calendário da Apple, compartilhe o calendário de forma pública e copie o link `webcal`.

**Gantt:** uma linha por tarefa. A barra vai do mais cedo entre início `🛫` / data `⏳` até o mais tarde entre data `⏳` / prazo `📅`, então uma tarefa só com uma data é uma barra de um dia e uma com data e prazo se estende entre as duas, com um alvo na ponta do prazo e um losango na data. Arraste uma barra para mover todas as datas, arraste a borda esquerda para pôr `🛫` ou a direita para pôr `📅`, clique-a para abrir a tarefa. Uma tarefa repetida não tem prazo, então a barra não chega até `📅` e não tem borda direita. As dependências (`⛔` / `🆔`) são desenhadas como setas da tarefa que bloqueia para a bloqueada. As tarefas sem data ficam embaixo: clique a linha para lhes dar uma data. Zoom por dias, semanas ou meses.

![Um projeto no layout Gantt, com setas de dependência](screenshots/layout-gantt.webp)

## Sincronização de calendário (Obdoist Pro)

> O Obdoist Pro ainda não está aberto. Até lá, **Configurações → Obdoist Connect** mostra «Em breve».

Conecte o Google Calendar ou o Outlook na página da sua conta em `connect.obdoist.com`, e depois ligue **Configurações → Sincronizar tarefas com o calendário**. Tarefas que têm data e passam no filtro que você escolhe (ou todas) aparecem como eventos num calendário que o servidor cria na sua conta para cada cofre, com um nome como **Obdoist · Trabalho**. Com hora (`⏰`), o evento fica nessa hora; sem ela, ocupa o dia inteiro. O Obdoist lê e muda só esses calendários, nunca os outros. Os eventos cobrem de uma semana atrás até 90 dias à frente, no máximo 300.

- **Saída.** Cada tarefa sincronizada recebe um `🆔` (a única escrita nova nas suas notas), para o evento segui-la numa renomeação ou numa mudança para outra nota. O evento toma o título da tarefa, ou um bloco genérico se você preferir; a duração é `⏱️`, ou a padrão que você define; os lembretes `🔔` viram os lembretes do evento (o Google guarda cinco por evento e o Outlook um, o mais próximo; o resto fica no Obdoist, assim como todos os de uma tarefa sem hora). O evento leva a cor da prioridade da tarefa e um link que a abre no Obsidian. Uma tarefa feita fica, com ☑️ antes do título; uma cancelada sai. Desligar o interruptor remove os eventos.
- **Tarefas repetidas.** A data em que a tarefa está é um evento próprio, e as datas seguintes são um evento que se repete. Ao concluir a tarefa, os dois avançam. Uma tarefa que se repete `when done` não tem evento repetido, porque a próxima data ainda não se sabe.
- **Volta.** Mova um evento, mude a duração, o título ou os lembretes, ou deixe-o de dia inteiro, no app de calendário e a tarefa segue (`⏳`/`📅`, `⏰`, `⏱️`, `🔔`, título) na próxima vez que o Obsidian estiver aberto, como um único passo de **Desfazer**, com um aviso de quantas tarefas mudaram. Se você mudou a mesma tarefa no cofre nesse meio tempo, o cofre ganha e o envio seguinte devolve o evento. Para concluir uma tarefa, ponha ☑️ (ou ✅) antes do título do evento; tire-o para reabri-la. Uma data já feita de uma tarefa repetida não pode ser reaberta pelo calendário. Se você apagar o evento, a tarefa não muda: fica fora do calendário até você mudar a data ou a hora. Eventos que você cria à mão num calendário do Obdoist são ignorados.
- **Vários dispositivos.** Você pode ter o cofre aberto ao mesmo tempo no computador e no celular. Cada mudança do calendário vai para só um deles e, ao abrir, o Obdoist espera o Obsidian Sync terminar (dez minutos no máximo) antes de enviar qualquer coisa. Ligue no Obsidian Sync a sincronização das configurações dos plugins da comunidade: sem ela cada dispositivo conta como outro cofre e você terá dois calendários. Com outra ferramenta de sincronização, o Obdoist não consegue saber quando terminou e só espera 20 segundos.
- **Limites de um evento repetido.** Se você mudar a hora ou o título da série inteira, a tarefa segue. No Google, ☑️ numa única data que já chegou conclui a tarefa; no Outlook, marque o evento da data atual. Qualquer outra mudança numa única data, em “este e os seguintes” ou na própria repetição não chega à tarefa.
- **Lembretes.** Uma tarefa com `🔔` pode avisar pelo calendário, pelo Obdoist, ou pelos dois. **Lembretes de tarefas sincronizadas** escolhe: calendário e Obdoist, só o calendário (o Obdoist e o e-mail ficam quietos sobre essas tarefas enquanto a conexão funciona), ou só o Obdoist (o evento não leva nenhum).
- **Privacidade.** Das tarefas sincronizadas o servidor guarda o título que você escolheu até ser escrito no calendário, um título mudado no calendário até o plugin recebê-lo, e o início, a duração, os lembretes, a prioridade, a repetição e se está feita, mais um token cifrado para chegar aos calendários. O link do evento leva o nome do cofre e um código da tarefa, não o título. O Outlook também pede permissão para mudar as configurações da caixa de correio: o Obdoist a usa só para dar cor às suas três categorias de prioridade. Se você já tinha conectado o Outlook, reconecte-o para ver as cores. Desconectar o revoga. Veja o README do Connect.

## Sintaxe das tarefas

| Sinal                                                | Significado                                                                        | Definido por                                                         |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `⏳`                                                 | **data**: quando você pretende fazer a tarefa (o que Hoje, Em breve e o calendário usam) | Tasks (scheduled)                                              |
| `📅`                                                 | **prazo**: a data em que tem de estar feita, como uma ficha à parte                | Tasks (due)                                                          |
| `🛫` `✅` `❌` `➕`                                  | início, feita, cancelada, data de criação                                         | Tasks                                                                |
| `🔺` `⏫` `🔼` `🔽` `⏬`                             | prioridade (P1, P2, P3, P4, P4)                                                    | Tasks                                                                |
| `🔁`                                                 | repetição (`every day`, `every 2 weeks`, `every monday`…)                          | Tasks                                                                |
| `🆔` `⛔`                                            | id da tarefa, bloqueada por                                                        | Tasks                                                                |
| `🏁`                                                 | ao concluir                                                                        | Tasks (é conservado, não é interpretado)                             |
| `⏰ 19:20`                                           | hora do dia                                                                        | Obdoist (não está no Tasks)                                      |
| `⏱️ 1h30m`                                           | duração prevista                                                                   | Obdoist (não está no Tasks)                                      |
| `🔔 1d,30m`                                          | lembretes: quanto antes da data e da hora da tarefa avisar (`0m` é nessa hora)    | Obdoist (não está no Tasks)                                          |
| `👤 [[Ana López]]`                                   | responsável: uma nota de membro                                                    | Obdoist (não está no Tasks)                                          |
| `🧭 [[OBJ-03 - Health routine]]`                     | o objetivo ao qual esta tarefa ou hábito se alinha (um por linha)                 | Obdoist (não está no Tasks)                                          |
| `🎯 3`                                               | vezes por semana ou mês, com `🔁 every week` / `🔁 every month` (um hábito flexível) | Obdoist (não está no Tasks)                                       |
| `^hb-3f9a2c`                                         | id de bloco que liga uma tarefa recorrente ao registro do hábito                  | Obdoist (um id de bloco comum do Obsidian)                           |
| `- > texto`                                          | descrição, como linha filha indentada                                             | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: texto`                 | comentário, como linha filha indentada                                            | Obdoist                                                               |
| `- 2026-11-11T10:00:00+01:00: 👤 [[Ana López]] texto` | comentário assinado por um membro                                                 | Obdoist   |

`🔽` e `⏬` são ambos P4, que também é a prioridade de uma tarefa sem marca de prioridade. Os filtros chamam isso de `p4`.

Uma tarefa começada se escreve `- [/] …` (o estado «Em andamento» do Tasks). Marque-a no menu **⋯** de uma tarefa (**Começar** / **Parar**, também na barra de seleção) e o círculo aparece meio cheio; concluí-la funciona como sempre. Uma tarefa pai aparece do mesmo jeito assim que qualquer subtarefa abaixo dela está concluída (e também cada tarefa acima); a linha continua `- [ ]` até você começá-la ou concluí-la. Para ver só as começadas, ligue **Só em andamento** no menu **Layout** de uma visão, ou use `in progress` num filtro personalizado (por exemplo `in progress & p1`).

**Cancelar** (o mesmo menu, e a barra de seleção) escreve `- [-] … ❌` com a data de hoje. A tarefa sai da lista aberta, e **Mostrar canceladas (n)** abaixo traz essas tarefas de volta, do mesmo jeito que **Mostrar concluídas** faz com as terminadas. Em **Hoje** esse link mostra as canceladas hoje. **Restaurar**, ou o círculo, devolve uma para `- [ ]`. Cancelar não passa uma tarefa repetida para a data seguinte (use **Pular desta vez** para isso), e as subtarefas ficam como estão.

O Obdoist segue o Todoist aqui: a **data** é `⏳` e o **prazo** é `📅`. Uma tarefa que só tem `📅` (notas antigas, outras ferramentas) continua funcionando: essa data é usada como a data até você editá-la, e então passa para `⏳`. Uma tarefa repetida tem data e não tem prazo. Escolher uma repetição esconde o prazo e, na próxima vez que a linha é escrita, tira `📅` quando já há uma data `⏳`. Uma tarefa repetida que só tem `📅` continua usando essa como a data.

`⏰`, `⏱️`, `👤` e `🔔` não são campos do Tasks. O plugin Tasks lê os campos a partir do fim da linha e para no texto que não conhece, então o Obdoist os escreve sempre logo depois do título e os campos padrão depois: `- [ ] Ligar para Ana ⏰ 12:30 ⏱️ 30m 🔔 30m ⏫ ➕ 2026-11-10 📅 2026-11-11`. Sinais desconhecidos nunca são removidos. Um pedaço dentro de `🔔` que não é um deslocamento relativo (uma hora absoluta no futuro) é mantido quando os lembretes são editados.

**Configurações → Lembretes ao criar** escreve os deslocamentos escolhidos em cada tarefa que o Obdoist cria e que tem data; uma tarefa sem data não recebe nenhum. Adicionar tarefa rápida os mostra na ficha, então essa tarefa pode tirá-los. Vazio não adiciona nada. Sem hora na tarefa, um lembrete usa **Hora dos lembretes** (09:00 se você não mudar). Com o Obsidian aberto, um lembrete devido mostra um aviso e uma notificação do sistema, inclusive os perdidos nas últimas 12 horas.

## Adicionar uma tarefa

![A adição rápida lendo a data, a prioridade, a etiqueta, o projeto e a subtarefa do texto digitado](screenshots/add-task.webp)

Adicionar tarefa rápida lê estes sinais do que você digita:

| Digitado                             | Define                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `p1` … `p4`                          | prioridade. `p4` é a mais baixa, igual a não pôr marca                                                        |
| `#trabalho`                          | uma etiqueta. Fica no título                                                                                   |
| `@projeto`                           | o projeto                                                                                                      |
| `+ana`                               | o responsável. Um nome que não é um membro fica no título                                                     |
| `~objetivo`                          | o objetivo. `~saude` coincide com uma nota de objetivo por uma palavra ou um prefixo; um nome desconhecido fica no título |
| `/pai`                               | uma subtarefa dessa tarefa. A última `/` ganha. Com `@projeto` na linha, só coincide uma tarefa desse projeto |
| `tomorrow 5pm`, `next tuesday 11:30`, `every monday` | a data, a hora e a repetição. Essas palavras saem do nome                                          |

Um projeto, um membro e uma tarefa pai coincidem por prefixo (`@web` encontra Web launch, `+ana` encontra Ana López). Coloque entre aspas um nome com espaços: `@"Web launch"`, `/"Desenhar a API"`. `+` é uma só palavra. `@5pm` e `@17:00` continuam sendo horas, salvo se um projeto se chamar exatamente assim.

**Manter no nome**, sob o campo, devolve a frase da data ao título; a data e a hora ficam. Editar uma tarefa conserva cada palavra. Reescrever o nome o lê de novo, e as fichas de data, hora e repetição seguem o que ele diz. Uma ficha que você muda à mão se mantém até a reescrita seguinte.

**Subtarefas e dependências, antes de adicionar.** Ao lado das fichas, adicionar tarefa rápida tem **Subtarefa**, **Bloqueada por** e **Bloqueia**. Digite uma subtarefa e pressione Enter para adicioná-la (Enter de novo para a seguinte; Ctrl/Cmd+Enter adiciona a tarefa). **Bloqueada por** escolhe tarefas abertas que têm de ser concluídas antes; **Bloqueia** escolhe tarefas abertas que têm de esperar a nova. Nada é escrito até **Adicionar tarefa**: as subtarefas vão sob a tarefa nova, e o Obdoist dá um `🆔` às tarefas que não têm e escreve os links `⛔`. Um par que se esperaria um ao outro, diretamente ou através de outras tarefas, é recusado.

## Quando uma tarefa não cabe na linha

Uma tarefa é uma linha. Um parágrafo de contexto cabe embaixo como descrição (`- >`) ou como comentário. Algumas tarefas passam disso: um briefing, uma especificação, uma página de notas que você quer ligar, incorporar e achar por conta própria. Esse conteúdo é uma nota. Deixe as datas, a prioridade e o responsável na linha, e aponte o título para a nota:

```markdown
- [ ] [[Notas da reunião de design]] ⏫ ➕ 2026-11-10 ⏳ 2026-11-12
```

O wikilink é um link comum do Obsidian. Clique para abrir a nota, passe o cursor para pré-visualizá-la. Numa linha de tarefa o título também desenha um link markdown, código em linha, **negrito**, *itálico*, ==realce== e ~~riscado~~. Eles se aninham, então `==**negrito**==`, `~~*itálico*~~` e `==🔴***texto***==` conservam cada estilo. O diálogo da tarefa mostra essa mesma formatação no título; clique o título para editar as marcas. Um realce colorido conserva a cor: `==🔴urgente==` é vermelho, e o mesmo para laranja, amarelo, verde, azul e roxo, círculo ou quadrado. O emoji não é mostrado. O diálogo da tarefa mostra **Abrir nota** sempre que o título contém um wikilink, seja o título inteiro ou ao lado de outras palavras (`Rever o briefing [[Notas da reunião de design]]`). Marcar a caixa conclui a tarefa; a nota fica onde está.

![O diálogo da tarefa, com subtarefas e comentários](screenshots/task-detail.webp)

No diálogo da tarefa ou em adicionar tarefa rápida, **Anexar** põe arquivos na fila. **Criar nota**, o interruptor ao lado, cria uma nota mesmo quando não há arquivos. O interruptor fica escondido quando o título já liga uma nota. Ao salvar, o Obdoist cria a nota na pasta de notas (`Obdoist/notes` por padrão; **Configurações → Pasta de notas**) quando o título ainda não é um wikilink, transforma o título nesse link e acrescenta os arquivos no fim. Os arquivos vivem em `files` dentro dessa pasta (`![[Obdoist/notes/files/foto.png]]`). Se o título já liga uma nota, os arquivos são adicionados a essa nota onde ela estiver. Cancelar o diálogo não escreve nada. Apagar uma tarefa pergunta se jogar a nota também no lixo. Quando a exclusão cobre várias notas diferentes, cada uma pode ser mantida ou jogada por conta própria. Um arquivo só é removido quando nenhuma outra nota o liga.

## Membros e responsáveis

Um **membro** é uma nota na pasta de membros (padrão `Obdoist/members`; o nome da nota é o nome; frontmatter opcional `email`, `color`, `avatar`; **Configurações → Propriedade do e-mail do membro** indica outra propriedade se o endereço estiver em outra). Atribua uma tarefa com `👤 [[Membro]]`, no diálogo da tarefa, no menu da linha ou em adicionar tarefa rápida. As tarefas mostram o avatar do membro, os comentários podem ser assinados por um membro, e o **Layout** pode filtrar e agrupar por responsável.

`avatar` é um wikilink ou um caminho do cofre para uma imagem (`[[avatars/ana.jpg]]`), ou uma URL `https://`. Sem um, o avatar são as iniciais do membro sobre a cor. Uma imagem que falta volta às iniciais.

A página **Membros** da barra lateral os administra sem abrir as notas. **+** cria um membro; clique um para editar o **nome**, a **cor** e o **avatar** (envie uma do seu dispositivo, cole uma imagem, escolha uma do cofre, ou cole uma URL `https://`), com uma prévia ao vivo. O seletor de cor é a paleta compartilhada; **Automático** mantém uma cor derivada do nome. Uma imagem enviada ou colada é copiada para `files`, dentro da pasta de membros.

Mudar o nome **renomeia também a nota**, então com «Atualizar links internos automaticamente» do Obsidian ligado, cada `👤 [[Nome]]` segue. Se essa opção está desligada, o Obdoist avisa antes. O outro frontmatter (`email`, `role`…) e o texto da nota nunca são tocados. «Eu», qualquer filtro de responsável salvo no Layout e o `assigned: "Nome"` dos filtros personalizados seguem uma renomeação, no mesmo passo de desfazer. Uma parte de um nome (`assigned: ana`) só segue quando escolhia esse membro sozinho e deixaria de coincidir; se também pegava outros membros, fica como você escreveu.

O menu **⋯** põe ou tira **Eu**, abre a nota e exclui o membro. A nota vai para o lixo, e a confirmação diz quantas tarefas e comentários o mencionam. Esses conservam o nome, sem link.

Em **Configurações → Eu (seu membro padrão)** escreva seu nome: se nenhum membro o tem, o Obdoist cria a sua nota de membro. «Eu» assina seus comentários por padrão e alimenta **Atribuídas a mim**, a opção **Eu** do Layout e a consulta `assigned: me`.

## Editar várias tarefas de uma vez

Segure **Cmd/Ctrl** e clique uma tarefa para selecioná-la, ou **Shift**-clique para selecionar o intervalo desde a última que você clicou. No toque (ou com o mouse) use o botão **Selecionar** do cabeçalho, ou **Selecionar** no menu **⋯** de uma tarefa: os círculos viram caixas de seleção e aparece uma barra embaixo com **Selecionar tudo**, **Concluir / Reabrir**, **Data**, **Prioridade**, **Etiquetas**, **Responsável**, **Projeto** e **Excluir**. Clicar com o botão direito numa tarefa selecionada abre as mesmas ações como menu. **Esc** (ou ✕) sai da seleção.

Concluir pula as tarefas bloqueadas por uma dependência sem terminar, e diz quantas pulou. As etiquetas mostram uma caixa por etiqueta: marcada quando todas as tarefas selecionadas a têm, um traço quando só algumas têm. Mover ou excluir uma tarefa leva as subtarefas, então uma subtarefa selecionada junto com o pai não é tocada duas vezes. Funciona na lista, no quadro e na agenda do calendário; as mudanças são escritas uma tarefa depois da outra e o lote inteiro é um passo de **Desfazer**.

## Desfazer

Cada mudança feita pelo plugin (concluir, editar, mover ou excluir uma tarefa, edições em lote, adicionar uma tarefa, projetos, seções, membros) mostra um aviso com um botão **Desfazer** por alguns segundos. O comando **Desfazer a última alteração** volta mais, uma ação de cada vez (as últimas 30 ficam guardadas enquanto o Obsidian está aberto). Desfazer devolve as notas afetadas ao que eram, mas só se nenhuma mudou desde a ação: se você ou uma sincronização editou uma nesse meio tempo, nada é tocado e se diz por quê. As edições que você faz direto nas notas não fazem parte deste histórico.

## Hábitos

Cada tarefa recorrente (`🔁`) é um hábito. A primeira vez que você conclui um, o Obdoist dá à linha um id de bloco (`^hb-3f9a2c`, copiado para cada ocorrência) e abre uma nota de registro na pasta de hábitos (`Obdoist/habits` por padrão; veja **Configurações → Pasta de hábitos**; deixe vazia para desligar o registro). A tarefa continua uma linha; o registro guarda uma linha por dia:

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

`✅` é feito e `⏭` é pulado de propósito; um dia que a agenda pedia e não tem linha é uma falta. Concluir uma tarefa adiciona hoje, reabri-la tira esse dia, e **Pular desta vez** (menu da tarefa) passa uma tarefa recorrente para a data seguinte e registra o dia pulado. A agenda é guardada com o dia em que começou a valer, então mudar `every day` para `every weekday` não reescreve o passado. O primeiro registro conta também as conclusões anteriores da mesma tarefa recorrente na mesma nota. Renomear a tarefa não parte o histórico: o id de bloco é a identidade. Os registros são notas comuns, então você pode editá-los à mão ou consultá-los de outras ferramentas. Desfazer cobre a tarefa e o registro num passo.

**Hábitos flexíveis.** `🔁 every week` mais `🎯 3` (abra **Meta flexível** no menu de repetição, ou **Personalizado…**, e ponha a contagem — ou digite `3`) significa «três vezes por semana» (ou por mês, de 1 até uma marca por dia). Cada marca registra hoje e a linha mostra `2/3`; quando a meta é atingida a tarefa se conclui e passa para o início da semana ou do mês seguinte. Marcar de novo o mesmo dia desfaz. As semanas começam no dia posto em **Configurações**.

A página **Hábitos** começa com **Hoje**: os hábitos previstos para hoje ou antes, quantos já foram feitos, e um círculo em cada um que faz o mesmo que concluir a tarefa (clique de novo para desfazer). Depois vêm os outros hábitos e, no fim, os encerrados ou sem tarefa. Cada linha mostra a regra, uma contagem como `2/3 esta semana` se o hábito é flexível, a sequência, o cumprimento de 30 dias e as semanas recentes. Abra um hábito para ver o histórico de 12 meses, o cumprimento de 30 dias (comparado com os 30 anteriores), 90 dias e 12 meses, um padrão por dia da semana e uma tendência por semana, ou por mês se ele é contado por mês. Escolha um dia do histórico para marcá-lo **Feito**, **Pulado** ou **Vazio**, que é como você preenche um dia que esqueceu; as setas desse menu, ou as do teclado, passam de um dia a outro. Um dia anterior a hoje muda só o registro.

Um dia conta como cumprido quando o hábito é feito antes da próxima vez prevista: um hábito de segunda feito na terça está cumprido, e a segunda aparece como *feito em outro dia*. Feito de novo antes da vez seguinte, ele já cumpre essa adiantado. `when done` conta a partir da última vez. Uma sequência conta dias, vezes, ou as semanas ou meses de um hábito flexível, e recomeça quando um hábito passa de um a outro; os dias pulados não a quebram, eles reduzem o que uma semana ou um mês flexível pede, e um período que o hábito cobriu só em parte não é uma falta. Um hábito que aponta para um objetivo mostra esse objetivo na linha; concluí-lo não muda o progresso do objetivo.

![A página Hábitos, com os dias recentes de cada hábito](screenshots/habits.webp)

![Um hábito com seu mapa de calor de 12 meses, taxas de conclusão e tendência semanal](screenshots/habit-detail.webp)

## Objetivos

Um objetivo é uma nota, não um projeto. O projeto é onde a linha vive; o objetivo é para que ela existe. Uma tarefa tem no máximo um objetivo, e não ter nenhum está bem.

As notas de objetivo vivem em `Obdoist/goals` (**Configurações → Pasta de objetivos** pode apontar para outro lugar). O Obdoist lê essa pasta de forma recursiva e fica com as notas cujo frontmatter diz `type: goal`, ou que levam a etiqueta `goal`. Lê `status` (`active`, `paused`, `completed`, `abandoned`), `area`, `why`, `assignee`, `horizon`, `start`, `end` e `focus` (`true`). As caixas dentro de uma nota de objetivo ficam na nota; não são tarefas.

O link é escrito na linha, do mesmo jeito que um responsável, e pode ficar junto de uma contagem de hábito flexível:

```markdown
- [ ] [[Kettlebell]] #health 🧭 [[OBJ-03 - Health routine]] 🎯 3 🔁 every week
```

A linha é a fonte da verdade. Um registro de hábito copia `goal:` para o frontmatter do mesmo jeito que copia `project:`.

**+** na página de Objetivos cria um objetivo nessa pasta. O diálogo edita o nome, o estado, o responsável, a área, o porquê, o horizonte, as datas, o foco e a capa. **Área da vida** sugere as áreas que outros objetivos e as notas de área já usam enquanto você digita (ou todas quando o campo está vazio); um nome que não está na lista é criado tal como você escreveu. **Horizonte** é uma lista (mês, trimestre, semestre, ano): escolher um preenche **Fim** a partir de **Início** (um trimestre desde 1º de setembro termina em 30 de novembro) quando Fim está vazio ou foi preenchido assim, e uma data que você digitou fica quieta. Um objetivo novo não tem horizonte nem datas até você defini-los, e escolher **Sem horizonte** tira as datas que um horizonte preencheu. **Responsável** é um membro, como numa tarefa: é salvo como `assignee: "[[Ana López]]"` e aparece como avatar no cartão, na página do objetivo e no Gantt. O Layout pode agrupar os objetivos por horizonte. A capa é a chave de frontmatter `cover`: um wikilink para uma imagem do cofre, ou uma URL `https://`. Aparece no cartão e na página do objetivo. Arraste a prévia da capa no diálogo para escolher que parte da imagem se vê; a escolha é salva como `cover-position` (por exemplo `"30% 70%"`) e usada no cartão e na página do objetivo, e uma imagem diferente volta a começar centrada. O texto longo vive na nota markdown. Renomear um objetivo reescreve `🧭 [[…]]` nas linhas de tarefa e `goal:` nos registros de hábito. Uma capa enviada ou colada é copiada para `files`, dentro da pasta de objetivos.

**Objetivos** na barra lateral mostra primeiro os objetivos **Em foco** (até três, marcados `focus: true`; com um foco posto, os outros objetivos ativos recuam), e depois o resto agrupado por área. Os que estão em pausa ficam atenuados. Os concluídos e abandonados ficam num bloco fechado. Abra um objetivo para ver as tarefas, com **Adicionar tarefa** no fim da lista (cria a linha no projeto que você escolhe, já ligada) e **Associar existente** ao lado. Essa busca lista tarefas que ainda não estão neste objetivo, primeiro as abertas sem objetivo; clique uma para escrever `🧭` na linha, e o quadro continua aberto para poder associar várias. Depois vêm os hábitos, com a sequência e o cumprimento de 30 dias. Os dois ícones no alto à direita da página de um objetivo abrem a nota no Obsidian (o markdown) e editam o objetivo.

![A página Objetivos: objetivos em foco, com barras de progresso, e objetivos pausados](screenshots/goals.webp)

A página de Objetivos mostra os cartões numa grade: uma coluna num telefone em pé, duas ou três em paisagem ou num painel largo. O botão **Layout** (no alto à direita, como nas visões de tarefas) os agrupa por área, estado, horizonte ou responsável, ou não agrupa, os ordena por nome, data de fim, data de início ou progresso em qualquer direção (ou **Manual**: cada cartão tem então uma alça para arrastá-lo ao lado de outro cartão da mesma seção, e a ordem é lembrada, também no Gantt), fixa o número de colunas (ou deixa automático) e filtra para uma área ou um responsável (também **Eu** e **Sem responsável**). A escolha é lembrada. O primeiro botão do menu muda **Cartões** para **Gantt**: cada objetivo vira uma barra do seu `start` até o seu `end` (um objetivo com uma só data é uma barra de um dia, um sem datas é listado sob *Sem data*), a parte preenchida da barra é o progresso, e uma barra depois do fim que não está feita fica vermelha. A linha do tempo usa o mesmo agrupamento, ordem e filtros, tem escalas de dia, semana e mês e um botão **Hoje**, e você pode arrastar uma barra para mover o objetivo ou arrastar uma borda para mudar `start` ou `end` na nota. Clique uma barra ou um nome para abrir o objetivo. Agrupados por estado, cada objetivo é listado sob Ativo, Em pausa, Concluído ou Abandonado; senão, os objetivos são os ativos. Os objetivos em pausa, concluídos e abandonados ficam ocultos; **Mostrar em pausa (N)**, **Mostrar concluídos (N)** e **Mostrar abandonados (N)** sob os objetivos (nos cartões e no Gantt) os listam, cada um na sua seção, e **Ocultar** os guarda de novo. A escolha é lembrada.

Os **resultados-chave** são listados na página do objetivo: marque um, clique para reformulá-lo, arraste a caixa para mudar a ordem, tire-o, ou pressione **Adicionar resultado-chave** embaixo e digite um novo. São guardados como caixas sob um título `## Key results` na nota, então você também pode editá-los ali. O botão **ⓘ** ao lado do título das páginas de Objetivos e Hábitos, e ao lado de *Resultados-chave* na página de um objetivo, abre uma explicação curta de como resultados-chave, tarefas e hábitos diferem.

![A página de um objetivo com sua capa, resultados-chave e tarefas vinculadas](screenshots/goal-detail.webp)

Os resultados-chave são o título do objetivo (a barra mais grossa, com uma porcentagem mais marcada ao lado). Embaixo, como duas barras finas, cada objetivo mostra mais duas medidas quando tem algo para contar: **Tarefas** (feitas de entre todas as tarefas do objetivo, deixando de fora hábitos e canceladas) e **Hábitos** (o cumprimento médio de 30 dias dos hábitos). Uma terceira, **Tempo**, mostra quanto do tempo entre `start` e `end` passou e quanto resta (objetivos ativos com as duas datas). Abaixo de um mês conta dias; a partir de um mês diz meses e dias (`restam 3 meses e 12 dias`), e a partir de um ano, anos e meses. Quando o cartão é estreito demais para isso, volta ao número de dias. Uma marca pequena na barra de resultados-chave aponta o mesmo ponto, então um preenchimento que para antes da marca está atrás do calendário. O preenchimento toma a cor dessa distância: verde a 10 pontos do calendário ou à frente, laranja até 25 pontos atrás, e vermelho além disso ou quando a data de fim passou sem terminar. Tarefas e hábitos usam as mesmas cores contra o mesmo ponto, e também o preenchimento do Gantt; a barra de tempo fica cinza. Só os resultados-chave são o *progresso* com que o Layout ordena e com que o Gantt preenche as barras.

**Progresso** é a parte de resultados-chave feita: as caixas sob esse título (`[x]` feito, `[-]` descartado e não contado). Uma aberta que termina em `(3/5)` conta como três quintos. As tarefas não o movem. Um objetivo sem resultados-chave não mostra porcentagem, e no lugar fica o cumprimento de 30 dias dos hábitos.

**Decisões.** Um objetivo ativo que termina em 30 dias (ou que já terminou) mostra quando. Se além disso está abaixo de 60 % feito, ou passado o fim, o cartão diz isso e oferece **Pausar** e **Deixar ir**. Um objetivo está *sem movimento* quando não tem nenhuma tarefa com data em 21 dias, nenhuma terminada nesse tempo e nenhuma entrada no `## Review log` (`- **2026-11-12:** …`) nos últimos 45 dias; recebe os mesmos dois botões.

**Áreas.** Uma nota na pasta de objetivos com `type: area` e uma linha `direction:` mostra essa linha sob o nome da área. O nome da nota é a área, salvo se puser `area:`.

A mesma ficha está na linha, no diálogo da tarefa, em adicionar tarefa rápida (`~`) e na barra de seleção. **Agrupar** por objetivo, e filtrar com `goal`, `!goal` ou `goal:`. **Visão geral** acrescenta uma faixa da semana corrente: cada objetivo ativo, as tarefas e hábitos com data que apontam para ele, e depois as tarefas com data que não apontam para nenhum. Um objetivo ativo sem nada esta semana é a pista. Marcar um hábito não move o `progresso`.

## Arquivar projetos

Um projeto é uma nota na pasta de projetos (crie um com o **+** ao lado de **Meus projetos**, ou acrescente uma nota ali). Ponha `status: done` ou `status: archived` no frontmatter (ou use o botão de arquivar no cabeçalho do projeto) e ele sai da barra lateral, e as tarefas deixam de aparecer em Hoje, Em breve, etiquetas e filtros. Nada é apagado: o projeto continua acessível em **Filtros e etiquetas → Projetos arquivados**, pela busca e por **Concluídas**. Tire a propriedade (ou pressione **Restaurar projeto**) para trazê-lo de volta. Outros valores como `wip` ou `todo` são ignorados.

## Reordenar a barra lateral

Os projetos, e os filtros e etiquetas fixados na barra lateral, começam em ordem alfabética. Arraste uma linha com o mouse para pô-la antes ou depois de outra, ou abra o menu **⋯** (um toque longo) e escolha **Subir** / **Descer**. Os projetos só se movem entre os irmãos: para mudar o pai de um projeto use **Mover para…**. Os filtros salvos também podem ser movidos em **Filtros e etiquetas → Filtros personalizados**. A ordem é lembrada em cada dispositivo; o que você ainda não moveu segue a ordem alfabética.

## Cores de projeto

Abra o menu **⋯** de um projeto na barra lateral e escolha **Editar**. O diálogo muda o nome e a descrição, e embaixo **Cor** usa o mesmo seletor de um filtro personalizado: o destaque, vermelho, laranja, azul e cinza, mais framboesa, amarelo, oliva, verde, menta, verde-azulado, céu, azul, violeta, uva, rosa e taupe. **Cor personalizada** escolhe qualquer cor. Uma cor personalizada é salva e mostrada como **Minhas cores** em todos os seletores (projetos, etiquetas, filtros, membros e calendários); clique com o botão direito para tirar uma, ou administre-as em **Configurações → Cores salvas**. A cor fica na nota do projeto (`color: berry`, ou `color: "#e5527a"`), então viaja com o cofre. Os nomes já em uso (`accent`, `p1`, `p2`, `p3`, `gray`) ficam como estão. **Padrão** a tira. A cor é escrita quando você salva o diálogo.

O nome é o projeto. Os subprojetos ficam embaixo (`parent:` segue), os registros de hábito conservam o projeto, e o layout salvo, a ordem da barra lateral e as consultas de filtro que o nomeiam também. As tarefas são linhas da nota, então se movem com ela. Um nome que outro projeto já tem é recusado. `\ / : * ? " < > | # ^ [ ]` não podem fazer parte de um nome.

A descrição de um projeto é o parágrafo simples sob `# Tasks`, o mesmo tipo de parágrafo que uma seção guarda sob o título. Aparece sob o título do projeto; clique para editar. Um projeto novo pode começar com uma.

## Subprojetos

Um projeto pode ficar dentro de outro. Abra o menu **⋯** de um projeto na barra lateral e escolha **Novo subprojeto…**, ou **Mover para…** para pôr um projeto existente sob outro (ou devolvê-lo ao **Nível superior**). A hierarquia vive na nota do projeto, como um link no frontmatter:

```yaml
---
parent: "[[Web launch]]"
---
```

Você também pode escrever essa propriedade à mão. O aninhamento é só organizativo: os subprojetos são indentados sob o pai na barra lateral, que tem um chevron para dobrá-los e um contador que soma as tarefas abertas de tudo que está abaixo. Um subprojeto mostra um caminho acima do título. Abrir um pai mostra **só as próprias tarefas**, nunca as dos subprojetos.

- **Arquivar** um projeto arquiva também os subprojetos abaixo dele. O aviso de um subprojeto arquivado assim oferece restaurar o projeto de cima.
- **Excluir** um projeto sobe os subprojetos para o pai (ou para o nível superior); só a própria nota e as tarefas vão para o lixo.
- Um projeto não pode ser colocado sob si mesmo nem sob um dos próprios subprojetos. Se uma nota aponta para um pai que não existe, o projeto é mostrado no nível superior.

## Seções

As seções são títulos do nível 2 para baixo (`##`, `###`, …). Um título de nível 1 não agrupa tarefas; uma nota de projeto nova começa com `# Tasks`, e o parágrafo sob esse título é a descrição do projeto. As tarefas sob um título pertencem a essa seção até o título seguinte. No cabeçalho da seção você pode adicionar uma, renomeá-la e editar a descrição, que é o parágrafo simples sob o título. Mova-a para cima ou para baixo entre seções do mesmo nível (no quadro, para a esquerda ou para a direita), ou arraste o cabeçalho. Excluir uma seção tira o título. As tarefas ficam no projeto.

Sem outro agrupamento, o quadro usa essas seções como colunas.

## Etiquetas

Uma etiqueta é um `#nome` na linha da tarefa. **Filtros e etiquetas** as lista. Fixe uma na barra lateral para ter a contagem de tarefas abertas, e tinja-a com a mesma paleta de um projeto, ou com uma cor personalizada.

**Renomear** reescreve a etiqueta em cada tarefa. Se o nome novo já existe, as tarefas passam para essa etiqueta. A fixação, os filtros salvos e a cor seguem o nome novo. Uma cor que o destino já tem é conservada.

## Filtros personalizados

Crie os seus filtros em **Filtros e etiquetas → Filtros personalizados → +**, com uma consulta no estilo do Todoist. Fixe um filtro na barra lateral para ter um contador ao vivo. As palavras-chave da consulta são sempre inglês; as fichas de sugestão sob o campo são mostradas no seu idioma e inserem o termo em inglês ao clicar.

![O diálogo de novo filtro, com a consulta, as sugestões e a cor](screenshots/filters.webp)

Um filtro é uma nota na pasta de filtros (**Configurações → Pasta de filtros**, `Obdoist/filters` por padrão), uma nota por filtro:

```yaml
---
type: filter
id: k7m2pqa1
query: "p1 & (today | overdue)"
color: p1
---
Descrição opcional para a equipe.
```

O nome da nota é o nome do filtro (uma propriedade `name` só é adicionada quando o nome contém um caractere que um nome de arquivo não admite). `id` é estável: renomeie a nota e a fixação, a ordem e o layout que vão pelo `id` ficam. Você pode criar ou editar um filtro no diálogo ou à mão na nota; uma nota sem `type: filter`, um `id` e uma `query` (uma que o Sync ainda não terminou de entregar) é ignorada. Renomear um projeto, uma etiqueta ou um membro reescreve as consultas que o nomeiam, no mesmo passo de desfazer.

Como os filtros são notas, um cofre compartilhado com o Obsidian Sync os compartilha, e duas pessoas que editam filtros diferentes não se atropelam (o Sync funde notas, mas substitui um arquivo de configurações inteiro). Se duas notas acabam com o mesmo `id` (o Sync conserva as duas quando dois dispositivos mudam o mesmo arquivo), o Obdoist usa a editada mais recentemente e diz qual ignorou. O que é pessoal fica no `data.json` do plugin em cada dispositivo: se um filtro está fixado na barra lateral (um filtro que outra pessoa fez começa sem fixar), a ordem da barra, o layout de um filtro e o filtro que escolhe as tarefas para a sincronização de calendário.

Os filtros salvos por uma versão anterior em `data.json` viram notas na primeira vez que esta versão inicia. Um filtro que já tem uma nota com o seu `id` não é escrito de novo, e o `data.json` só os solta quando cada nota está no lugar.

| Tipo              | Termos                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Data (`⏳`)       | `today`, `tomorrow`, `overdue`, `no date`, `7 days` (ou `next 7 days`), `date:`, `before:`, `after:` (ISO ou linguagem natural) |
| Prazo (`📅`)      | `deadline` (ou `with deadline`), `no deadline`, `overdue deadline`, `deadline:`, `deadline-before:`, `deadline-after:`        |
| Prioridade        | `p1` … `p4`                                                                                                                    |
| Etiquetas / projetos | `#etiqueta`, `/projeto`, `/"com espaços"`, `*` no fim como curinga, `/inbox`                                               |
| Pessoas           | `assigned`, `unassigned`, `assigned: ana` (uma palavra do nome; ponha entre aspas os nomes com espaços), `assigned: me`      |
| Objetivos         | `goal` (tem um), `!goal` (nenhum), `goal: nome` (uma palavra da nota)                                                         |
| Estado            | `in progress`, `blocked`, `recurring`, `subtask`, `time` (tem hora), `description`, `completed`, `cancelled`                 |
| Texto             | `"uma frase"`, `search: palavra`                                                                                              |
| Operadores        | `&` / `and`, `\|` / `or`, `!` / `not`, parênteses                                                                             |

Exemplos: `p1 & (today | overdue)` · `#work & !blocked` · `/"Web launch" & after: friday` · `deadline & overdue deadline` · `7 days & p1 | p2` (o E ata mais forte que o OU).

Os filtros só devolvem tarefas abertas, salvo se a consulta contém `completed` ou `cancelled`.

## Clientes de IA

O Obdoist pode responder a um cliente de IA (Cursor, Claude e qualquer outro que fale MCP) com as mesmas operações de tarefas do aplicativo: hoje, atrasadas, concluir, pular um hábito, adicionar um comentário. Não entrega a nota ao modelo para reescrever.

Fica desligado até **Configurações → Acesso para IA** estar ativo. Esse ajuste está no aplicativo de mesa. O Obdoist escuta então só neste computador, com um token. **Copiar configuração** põe o endereço e o token na área de transferência; cole isso uma vez nos ajustes MCP do cliente de IA. O aplicativo tem de estar aberto. Feche o Obsidian e o cliente não tem a quem chamar.

O nome do servidor inclui o nome do cofre, e cada cofre guarda a própria porta. Abra dois cofres e adicione uma entrada MCP por cofre, usando o bloco copiado desse cofre. Eles não editam as notas um do outro. Se as duas entradas estão ativas no mesmo chat, escolha o servidor cujo nome coincide com o cofre que você quer.

## Rede e privacidade

**Rede.** O Obdoist entra na internet em dois casos, ambos opcionais e desligados até você configurá-los: os links ICS que você adiciona em **Configurações → Calendários**, baixados do endereço que você deu, e `https://connect.obdoist.com` quando você entra numa conta Obdoist Pro (a agenda de lembretes e, se você ligar, a [sincronização de calendário](#sincronização-de-calendário-obdoist-pro) descrita acima). Nada mais sai do dispositivo.

Os lembretes com o Obsidian aberto ficam no dispositivo. O Obdoist Pro, pago pela Paddle, é opcional: com uma conta conectada o plugin pode enviar uma agenda de 48 horas com títulos, horas e projetos para que um servidor separado os mande por e-mail quando o aplicativo está fechado. Caminhos de arquivo, texto das notas e comentários ficam no cofre. Os nomes das suas notas de membro e a propriedade `email` também sobem, para que a página Vaults da sua conta liste seus membros e preencha o endereço ao convidá-los; ninguém recebe e-mail até você apertar Convidar. Uma conta pode ser conectada de vários cofres: cada cofre guarda um id aleatório nas próprias configurações e o servidor substitui só os lembretes daquele cofre, então abrir um segundo cofre não apaga o primeiro.

## Nota de apoio

Quando um hábito chega a uma sequência de 7 dias previstos, ou depois de 50 tarefas concluídas, o Obdoist mostra uma nota de apoio dentro da visão, com links para [GitHub Sponsors](https://github.com/sponsors/christenbc) e [Buy Me a Coffee](https://buymeacoffee.com/christen.bc). Fechá-la, ou seguir qualquer um dos links, tira a nota e ela não volta. As configurações mostram sempre a mesma nota no fim.

## Desenvolvimento

```bash
npm install
npm run build   # verificação de tipos e empacotamento para main.js
npm test        # vitest
npm run dev     # modo de observação (junto ao plugin Hot Reload)
```

Copie `main.js`, `manifest.json` e `styles.css` para `<vault>/.obsidian/plugins/obdoist/`.
