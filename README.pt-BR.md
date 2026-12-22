<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.png">
    <img alt="Obdoist" width="290" src="docs/brand/lockup-light.png">
  </picture>
</p>

[English](README.md) · [Español](README.es.md) · [Deutsch](README.de.md) · [Français](README.fr.md)

# Obdoist

**Gestão de tarefas no estilo do Todoist para o Obsidian, sobre Markdown simples.** Caixa de entrada, Hoje, Em breve, projetos, etiquetas, hábitos e objetivos, em lista, quadro, calendário e Gantt. Cada tarefa continua sendo uma linha das suas notas.

![A caixa de entrada do Obdoist, com a barra lateral, os filtros fixados e os projetos](docs/screenshots/hero-inbox.webp)

## Por que o Obdoist

- **Suas tarefas ficam nas suas notas.** Cada uma é uma linha de Markdown no seu cofre. Se você parar de usar o plugin, elas continuam lá, legíveis.
- **Fala o formato do Obsidian Tasks.** Datas, prioridades, repetição e dependências usam os mesmos emojis, então as linhas que você já tem funcionam como estão.
- **Tarefas, hábitos e objetivos num só lugar.** O que você faz hoje, o que você repete e para que serve tudo isso, ligados entre si.
- **No computador e no celular.** A interface se adapta ao telefone, com gestos de toque.
- **Local e sem conta.** Nada sai do seu dispositivo sem que você configure.

## O que você pode fazer

### Adicionar uma tarefa do jeito que você falaria

Digite `Ligar para Ana amanhã 17:00 p1 #trabalho @web` e o Obdoist tira daí a data, a hora, a prioridade, a etiqueta e o projeto. Na nota fica uma linha comum:

```markdown
- [ ] Ligar para Ana #trabalho ⏰ 17:00 🔺 ➕ 2026-11-10 ⏳ 2026-11-11
```

![A adição rápida lendo a data, a prioridade, a etiqueta, o projeto e a subtarefa do texto digitado](docs/screenshots/add-task.webp)

### Ver o mesmo trabalho de quatro maneiras

Agrupe, ordene e filtre qualquer visão, e arraste as tarefas para mudar a data ou a ordem.

| Lista | Quadro |
| --- | --- |
| ![Um projeto no layout de lista, agrupado por seção](docs/screenshots/layout-list.webp) | ![Um projeto no layout de quadro, uma coluna por seção](docs/screenshots/layout-board.webp) |
| **Calendário** | **Gantt** |
| ![Um projeto no calendário semanal, com tarefas com horário](docs/screenshots/layout-calendar-week.webp) | ![Um projeto no layout Gantt, com setas de dependência](docs/screenshots/layout-gantt.webp) |

### Manter seus hábitos

Cada tarefa recorrente é um hábito, com sua sequência, sua taxa de conclusão e seu mapa de calor de 12 meses. Também pode ser flexível: três vezes por semana, nos dias que forem melhores para você.

![A página Hábitos, com os dias recentes de cada hábito](docs/screenshots/habits.webp)

### Avançar nos seus objetivos

Dê a um objetivo seus resultados-chave, vincule tarefas e hábitos a ele e veja se você está adiantado ou atrasado em relação ao calendário.

![A página de um objetivo com sua capa, resultados-chave e tarefas vinculadas](docs/screenshots/goal-detail.webp)

### E também

- **Visão geral**: o que está atrasado, quais projetos correm risco e se a semana cabe.
- **Filtros personalizados** com consultas como as do Todoist, por exemplo `p1 & (today | overdue)`, fixados na barra lateral.
- **Subtarefas, dependências, seções e subprojetos** para o trabalho que precisa de estrutura.
- **Membros**: atribua tarefas e assine comentários num cofre compartilhado.
- **Lembretes** enquanto o Obsidian está aberto.
- **Seus outros calendários** (Google, Outlook, Apple ou qualquer link ICS) ao lado das suas tarefas, só para leitura.
- **Notas e arquivos** anexados a uma tarefa quando uma linha não basta.
- **Edição em lote**, e **Desfazer** para cada alteração feita pelo plugin.
- **Acesso para IA** (só no computador, desligado por padrão): um servidor local deixa o Claude, o Cursor ou outro cliente MCP consultar e editar suas tarefas.
- Em português do Brasil, inglês, espanhol, alemão e francês.

## Começar

Você precisa do Obsidian 1.11.4 ou posterior.

1. Em **Configurações → Plugins da comunidade**, procure **Tasks by Obdoist**, instale e ative.
2. Execute o comando **Abrir tarefas**, ou clique no ícone do Obdoist na barra de ícones do Obsidian.
3. Adicione sua primeira tarefa.

O Obdoist só lê as tarefas da própria pasta (`Obdoist`, se você não mudar), então as caixas do resto do seu cofre não se misturam. Para trazer uma nota com tarefas, mova-a para `Obdoist/projects` e ela vira um projeto.

## Documentação

O **[guia do Obdoist](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md)** explica tudo em detalhe. Por onde começar:

- [Onde ficam as tarefas](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#onde-ficam-as-tarefas) e a [sintaxe das tarefas](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#sintaxe-das-tarefas)
- [Layout](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#layout) e [filtros personalizados](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#filtros-personalizados)
- [Hábitos](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#hábitos) e [objetivos](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#objetivos)
- [Conectar um cliente de IA](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#clientes-de-ia)
- [Compilar o plugin](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#desenvolvimento)

## Rede, privacidade e pagamentos

O Obdoist entra na internet em dois casos, ambos opcionais e desligados até você configurá-los:

- **Calendários assinados.** Os links ICS que você adiciona são baixados diretamente do endereço deles.
- **Obdoist Pro (em breve).** Uma conta opcional, 36 € por ano pela Paddle, para receber lembretes por e-mail com o Obsidian fechado e sincronizar nos dois sentidos com o Google Calendar ou o Outlook. Quando você entra na conta, `https://connect.obdoist.com` recebe os títulos, as horas e os projetos dos lembretes das próximas 48 horas, os nomes e o `email` das suas notas de membro e, se você ligar a sincronização de calendário, o título, o início, a duração, os lembretes, a prioridade e a repetição das tarefas sincronizadas, e se estão feitas. Caminhos de arquivo, texto das notas e comentários ficam no seu cofre.

Os detalhes estão no [guia](https://github.com/christenbc/Obdoist/blob/main/docs/guide.pt-BR.md#rede-e-privacidade).

## Apoiar o Obdoist

Se o Obdoist ajuda você, dá para apoiar o desenvolvimento:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-If%20it%20changed%20your%20days-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/christen.bc) [![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/christenbc)

O plugin mostra esse pedido uma única vez dentro da visão, depois de uma sequência de hábito de 7 dias ou de 50 tarefas concluídas, e sempre no fim das configurações.

## Aviso

O Obdoist é um projeto independente. Inspira-se na forma como o Todoist organiza as tarefas, mas não é afiliado à Doist nem ao Todoist, nem é endossado ou patrocinado por eles. «Todoist» é uma marca do seu titular e é mencionada aqui só para descrever a inspiração. Este plugin não contém código, logotipos nem outros ativos do Todoist.

## Licença

O `main.js` incluído incorpora [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0), que lê os arquivos ICS; o código está nesse endereço.

[PolyForm Shield 1.0.0](LICENSE). Você pode usar o Obdoist, também no trabalho, e pode lê-lo, mudá-lo e propor mudanças. Você não pode oferecer um produto que concorra com o Obdoist, ou com um produto oferecido usando-o, pago ou grátis.

Aviso obrigatório: Copyright (c) 2026 Christen Blom-Dahl
