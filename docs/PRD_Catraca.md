# PRD — Catraca
**Versão 1.2 · MVP local · Desafio Full Cycle — Desenvolvimento em modo agente**

## 1. Problema, objetivo e sucesso

A Catraca vende ingressos para pequenos eventos. Visitantes encontram eventos à venda, participantes compram ingressos e organizadores gerenciam vendas e entrada. Parceiros também vendem pela API. Os dois canais compartilham a mesma lotação e o mesmo ciclo de vida de ingressos.

O MVP estará pronto quando o fluxo oficial funcionar ponta a ponta na `main`, a partir de um clone limpo, e os artefatos comprovarem implementação por agentes, avaliação independente de cada feature e integração de uma wave paralela. Todo requisito deste documento é obrigatório para a entrega. As decisões técnicas ficam nas specs.

Fonte: [Desafio Catraca na Full Cycle](https://plataforma.fullcycle.com.br/courses/a091b0fe-a5c6-4287-a3d3-1ec61defcfd3/420/224/266/conteudos?projeto=70&fase=311)

## 2. Atores e jornadas

| Ator | Jornada |
|---|---|
| Visitante | Consulta a vitrine sem login. Pode criar uma conta de participante. |
| Participante | Cadastra nome, e-mail e senha, entra, compra um ingresso por vez, consulta seus ingressos e sai. |
| Organizador | Entra com conta da seed, cria e publica eventos próprios, edita, cancela, faz check-in e acompanha o painel pela URL de gestão de cada evento. |
| Parceiro | Usa a chave de teste para listar eventos, comprar um ingresso e consultar um ingresso de qualquer canal. A compra via API não é vinculada a conta de participante. |
| Avaliador | Sobe o sistema local, usa as credenciais da seed, executa o fluxo oficial e confere os artefatos e PRs. |

### Permissões por ação

| Ação | Quem pode executar | Regra observável |
|---|---|---|
| Ver a vitrine | Qualquer visitante | Só lista eventos publicados e não cancelados. Evento esgotado pode aparecer com a compra indisponível. |
| Comprar na vitrine e ver “Meus ingressos” | Participante autenticado | Uma unidade por compra. A lista é da própria conta e a venda da API não aparece nela, ainda que use o mesmo e-mail. |
| Criar, editar, publicar e cancelar evento | Organizador | Cada operação respeita a propriedade e o estado do evento. |
| Consultar gestão, painel e registrar check-in | Organizador proprietário | O acesso por URL direta e as ações associadas aplicam a mesma regra de propriedade da lista de gestão. |
| Listar, comprar e consultar pela API de parceiros | Cliente com chave válida | A consulta pode acessar ingresso de qualquer canal. A listagem e a compra respeitam publicação e cancelamento. |

## 3. Features e interfaces entre elas

| ID | Feature | Provides | Consumes |
|---|---|---|---|
| F01 | Ambiente e acesso | Ambiente local, seed, autenticação, papéis, identidade de sessão e gates | — |
| F02 | Eventos e vitrine | Cadastro, publicação, evento dono da URL de gestão, autorização por proprietário, vitrine e estado de publicação | F01: sessão e papéis |
| F03 | Ingressos, vagas e pagamento | Compra compartilhada, consulta de ingresso, preço da compra, contagem de vagas e transições assíncronas | F01: identidade do participante. F02: preço, lotação, visibilidade e gestão de eventos |
| F04 | Cancelamento | Cancelamento irreversível e efeitos sobre disponibilidade e ingressos | F02: autorização e estado do evento. F03: transições e processamento assíncrono de ingressos |
| F05 | API de parceiros | Listagem, compra e consulta autenticadas, com contrato HTTP fixo | F02: eventos publicáveis na vitrine. F03: compra, vagas e consulta compartilhadas |
| F06 | Check-in | Validação do código, registro único de entrada e mensagens de resultado | F02: página de gestão e autorização. F03: ingresso por código e estado. F04: bloqueio de entrada após cancelamento |
| F07 | Painel | Indicadores de vendas e operação por evento | F02: gestão e autorização. F03: ingressos, vagas e preço histórico. F04: estornos e disponibilidade após cancelamento. F06: registro de entrada |

### Grafo de dependências

A seta vai da feature provedora para a consumidora. As arestas e os critérios correspondentes também estão na seção 7.

```mermaid
flowchart TD
  F01["F01 Ambiente e acesso"] --> F02["F02 Eventos e vitrine"] & F03["F03 Ingressos e pagamento"]
  F02 --> F03 & F04["F04 Cancelamento"] & F05["F05 API de parceiros"] & F06["F06 Check-in"] & F07["F07 Painel"]
  F03 --> F04 & F05 & F06 & F07
  F04 --> F06 & F07
  F06 --> F07
```

| Wave | Features | Resultado esperado |
|---|---|---|
| 1 | F01 | Ambiente reproduzível e acesso por papel |
| 2 | F02 | Organizador publica e visitante encontra o evento |
| 3 | F03 | Compra e pagamento simulado funcionam na vitrine |
| 4 | F04, F05 | **Wave paralela obrigatória.** Uma branch implementa cancelamento e outra implementa API de parceiros. Ambas partem da mesma base após F03 e usam o estado de evento e os serviços de compra e consulta acordados nas specs. |
| 5 | F06 | Check-in usa os estados finais de evento e ingresso |
| 6 | F07 | Painel consolidado e validação integrada na main |

Critérios de integração que dependem de duas features da mesma wave são aceitos no commit que reúne as duas. Os demais podem ser avaliados na branch da feature ou na main, conforme as dependências disponíveis.

Antes da wave 4, o handoff de F02 e F03 deve identificar os serviços que consultam eventos à venda, registram compras e consultam ingressos. A API pode ser desenvolvida contra esses contratos na mesma base em que o cancelamento é desenvolvido. CX-17 é verificado após os dois merges, e o relatório final de F05 precisa incluir esse resultado.

Na wave 4, cada agente trabalha na própria branch e worktree, ou ambiente equivalente. Combine antes quais pontos de extensão cada branch usa. F04 altera o estado pelo fluxo de gestão e F05 consulta esse estado pelos serviços comuns. Depois dos merges, valide CX-17 para confirmar o efeito do cancelamento pela API. A prova de paralelismo é a lista de commits dos PRs. O primeiro commit de cada PR deve ser anterior ao último commit do outro. Mantenha os links no README.

## 4. Critérios de aceite por feature

### F01 — Ambiente e acesso

- **AC-01.1** — Em um clone limpo, um único comando deixa web e API acessíveis com seed carregada. Um comando derruba portas e containers iniciados pelo projeto. Subir novamente funciona e a seed pode ser executada de novo sem erro ou duplicação das contas.
- **AC-01.2 (R13)** — A seed disponibiliza dois organizadores e um participante. Cadastro público cria apenas participante e solicita nome, e-mail e senha. Participante consegue entrar e sair. Visitante e participante não têm acesso à área de organizador.
- **AC-01.3** — Um comando roda os gates com testes automatizados e passa na main. O `AGENTS.md` na raiz contém as regras, os três comandos e o mapa dos artefatos. Arquivos específicos de ferramenta, se existirem, apontam para ele.

### F02 — Eventos e vitrine

- **AC-02.1 (R01)** — Criar e editar valida nome, data e hora de início futura, local, lotação inteira ≥ 1 e preço em reais > 0. Datas passadas e valores fora dos limites são rejeitados.
- **AC-02.2 (R02)** — Todo evento nasce em rascunho. A vitrine pública mostra apenas eventos publicados e não cancelados.
- **AC-02.3 (R04, R13)** — Cada evento tem URL própria de gestão, ponto de acesso para editar, publicar e, conforme as features forem integradas, cancelar, realizar check-in e ver o painel. A lista de gestão e a URL direta só expõem dados ao organizador proprietário. O acesso por outro organizador, participante ou visitante não exibe nome, números nem ingressos do evento.

### F03 — Ingressos, vagas e pagamento

- **AC-03.1 (R02, R05, R06)** — Participante compra um ingresso por solicitação em evento publicado e não cancelado. A compra retorna antes do gateway, nasce pendente e ocupa uma vaga. Vagas ocupadas são pendentes mais confirmados. Disponibilidade é lotação menos ocupação, ou zero se cancelado.
- **AC-03.2 (R07)** — A vitrine exibe **Ingressos esgotados** se a lotação estiver preenchida, na ação de compra ou na resposta à tentativa. A ocupação nunca ultrapassa a lotação sob solicitações concorrentes.
- **AC-03.3 (R06, R08)** — Cartão com valor diferente de 16 dígitos é rejeitado antes de criar ingresso. O gateway padrão segue a tabela da seção 5 sem exigir chave real. Na vitrine, a compra com final 0001 deve poder ser observada como pendente e, em até 5 segundos, como confirmada. Aprovação confirma o ingresso e mantém a vaga ocupada. Recusa muda o status e libera a vaga.
- **AC-03.4 (R09)** — Cada ingresso tem código único. Em “Meus ingressos”, o participante vê evento, status e código das próprias compras. Recarregar a página é suficiente para atualizar o estado.
- **AC-03.5 (R03)** — Cada ingresso preserva o preço vigente na compra. Edição rejeita lotação menor que a ocupação e aceita aumento válido.

### F04 — Cancelamento

- **AC-04.1 (R02, R05, R11, R13)** — Pela página de gestão, o proprietário cancela um evento publicado. A ação é irreversível e tira o evento da vitrine e da API, deixa zero vagas disponíveis, bloqueia compras e impede editar ou republicar.
- **AC-04.2 (R11)** — Em até 10 segundos do cancelamento, confirmados passam a estornados e pendentes a cancelados. Ingressos já recusados mantêm o status. Respostas tardias de aprovação ou recusa não alteram ingressos cancelados ou estornados.
- **AC-04.3 (R11)** — Se processamento de pagamento e cancelamento ocorrerem próximos entre si, o estado final segue as regras de cancelamento. O evento não volta a aceitar vendas ou entrada.

### F05 — API de parceiros

- **AC-05.1** — As três rotas seguem a seção 6, inclusive campos, valores, códigos HTTP e prioridade dos erros. Ausência de chave ou chave inválida retorna `401 unauthorized` em cada rota, antes das demais validações.
- **AC-05.2 (R02, R05, R06, R08, R09)** — Parceiro lista eventos publicados e não cancelados com saldo real de vagas, compra um ingresso que nasce pendente e consulta um ingresso de qualquer canal. A compra por API não cria vínculo com conta de participante.
- **AC-05.3 (R07)** — Em duas rodadas de 30 compras simultâneas pela API, cada rodada em evento novo de lotação 5, o resultado é exatamente **5 respostas 202 e 25 respostas 409** com `sold_out` para as recusas. Em até 10 segundos, todos os cinco ingressos aceitos com cartão final 0001 estão confirmados e as vagas disponíveis são zero.

### F06 — Check-in

- **AC-06.1 (R04, R09, R10, R13)** — Pela gestão do próprio evento, o organizador informa um código. A primeira condição verdadeira na tabela da seção 5 determina a mensagem exata. Vale para ingressos dos dois canais.
- **AC-06.2 (R10)** — Entrada liberada registra o check-in uma única vez. Repetir código válido de ingresso já utilizado retorna a mensagem correspondente. O check-in é um atributo separado do status e não altera um ingresso confirmado para outro status.
- **AC-06.3 (R10, R11)** — Evento cancelado não libera entrada. A UI pode substituir o campo por **Evento cancelado**. Se mantiver o campo, aplica a ordem completa da seção 5.

### F07 — Painel

- **AC-07.1 (R04, R05, R12, R13)** — A página de gestão mostra ao proprietário os seis indicadores definidos na seção 5, somando vendas da vitrine e da API.
- **AC-07.2 (R03, R12)** — Com dois ingressos confirmados vendidos a R$ 100 e um a R$ 150 em evento de lotação 3, o painel mostra 3 confirmados, 0 pendentes, 0 check-ins, 0 vagas, R$ 350 de receita e 0 estornados. Após a primeira entrada válida, há 1 check-in e o total de confirmados continua 3.
- **AC-07.3 (R11, R12)** — Após cancelar um evento com um confirmado e um pendente, o painel mostra 0 confirmados, 0 pendentes, 0 check-ins, 0 vagas, R$ 0 de receita e 1 estornado. Uma resposta tardia do gateway mantém esses valores.
- **AC-07.4 (R07, R12)** — Depois de cada rodada de AC-05.3, em até 10 segundos o painel do evento mostra 5 confirmados e 0 vagas disponíveis.

## 5. Regras compartilhadas

### Ingressos e pagamento

| Rótulo na interface | Valor na API | Significado |
|---|---|---|
| pendente | `pending` | Compra criada, aguardando o gateway |
| confirmado | `confirmed` | Pagamento aprovado |
| recusado | `declined` | Pagamento recusado |
| cancelado | `cancelled` | Estava pendente quando o evento foi cancelado |
| estornado | `refunded` | Estava confirmado quando o evento foi cancelado |

| Final do cartão de 16 dígitos | Resultado do simulador padrão | Prazo |
|---|---|---|
| 0001 | Aprovação | 2 a 5 segundos |
| 0002 | Recusa | 2 a 5 segundos |
| 0003 | Aprovação | 30 a 40 segundos |
| 0004 | Recusa | 30 a 40 segundos |
| Qualquer outro | Recusa | 2 a 5 segundos |

Vitrine e API compartilham a reserva de vagas. A estratégia de concorrência precisa garantir R03, R05 e R07. A escolha do mecanismo e sua prova ficam na spec e no contrato das features envolvidas.

O ambiente de testes pode usar atrasos menores. A configuração padrão preserva os prazos acima.

### Efeito das transições

| Ação aceita | Estado após a ação | Efeito na vaga e no painel |
|---|---|---|
| Compra em evento à venda com vaga | Ingresso pendente e check-in ainda não registrado | Ocupa uma vaga imediatamente. Soma um pendente e zero à receita. |
| Gateway aprova ingresso pendente | Confirmado | Mantém a vaga ocupada. Sai de pendentes, entra em confirmados e soma o preço da compra à receita. |
| Gateway recusa ingresso pendente | Recusado | Libera uma vaga. Sai de pendentes sem somar receita. |
| Check-in válido | Confirmado, com check-in registrado | Mantém a vaga, a receita e o total de confirmados. Soma um check-in. |
| Cancelamento do evento | Pendentes viram cancelados e confirmados viram estornados, inclusive se já utilizados. Recusados mantêm o estado. | Disponibilidade zero desde o cancelamento. Após as transições, pendentes, confirmados, check-ins e receita zeram. Estornados refletem os confirmados atingidos. |
| Resposta do gateway depois do cancelamento | Estado do ingresso preservado conforme R11 | A resposta tardia não reabre vaga, não recompõe receita e não permite check-in. |

### Ordem do check-in

| Ordem | Condição | Mensagem exata |
|---|---|---|
| 1 | Código inexistente ou de outro evento | Ingresso inválido para este evento |
| 2 | Evento cancelado | Evento cancelado |
| 3 | Ingresso não confirmado | Ingresso não confirmado |
| 4 | Ingresso já utilizado | Ingresso já utilizado |
| 5 | Nenhuma condição anterior se aplica | Entrada liberada |

### Indicadores por evento

| Indicador | Definição |
|---|---|
| Confirmados | Ingressos com status confirmado, inclusive os que passaram pelo check-in |
| Pendentes | Ingressos com status pendente |
| Check-ins | Ingressos confirmados com check-in registrado |
| Vagas disponíveis | Lotação menos pendentes e confirmados, zero em evento cancelado |
| Receita | Soma dos preços registrados na compra dos ingressos atualmente confirmados |
| Estornados | Ingressos com status estornado |

## 6. Contrato fixo da API de parceiros

Todas as rotas exigem `X-Api-Key`. IDs são strings. Erros usam o formato JSON `{"error":"código"}`. Chave ausente ou inválida sempre retorna `401` com `unauthorized`.

| Método e rota | Requisição | Resposta de sucesso |
|---|---|---|
| `GET /api/partner/events` | Sem corpo | `200` com array de objetos contendo `id`, `name`, `startsAt` (data e hora ISO 8601), `priceCents` (inteiro) e `availableSeats` (inteiro) |
| `POST /api/partner/events/{eventId}/purchases` | JSON com `buyerEmail` (e-mail válido) e `cardNumber` (string de 16 dígitos) | `202` com `ticketId`, `code` e `status: "pending"` |
| `GET /api/partner/tickets/{ticketId}` | Sem corpo | `200` com `ticketId`, `code`, `eventId`, `status` e `checkedIn` (booleano) |

Na compra, depois da chave, verificar na ordem abaixo.

1. Corpo inválido, campo ausente, e-mail malformado ou cartão inválido → `422 invalid_request`.
2. Evento inexistente, em rascunho ou cancelado → `404 event_not_available`.
3. Evento sem vaga → `409 sold_out`.

Na consulta de ingresso inexistente retornar `404 ticket_not_found`.

## 7. Critérios de integração entre features

CX-01 a CX-14 cobrem todas as arestas do grafo. CX-15 a CX-19 verificam efeitos adicionais na gestão e entre canais. A coluna “Contrato” indica onde cada verificação deve entrar no mapeamento de aceite.

| ID | Provedor → consumidor | Verificação observável | Contrato |
|---|---|---|---|
| CX-01 | F01 → F02 | Organizador A cria e abre seu evento. B, participante e visitante não veem dados desse evento pela URL direta. B também não o vê na lista de gestão. (R13) | F02 |
| CX-02 | F01 → F03 | Dois participantes cadastrados compram ingressos. Cada sessão vê apenas os próprios ingressos em “Meus ingressos”. (R09) | F03 |
| CX-03 | F02 → F03 | Evento em rascunho não aceita compra. Ao publicar, uma compra pode ser criada e usa o preço vigente. (R02, R03) | F03 |
| CX-04 | F02 → F04 | Só o proprietário consegue cancelar pela gestão. Depois disso, o evento some da vitrine e a gestão bloqueia edição e republicação. (R02, R04, R11, R13) | F04 |
| CX-05 | F03 → F04 | Cancele um evento com compra confirmada e compra pendente com cartão final 0003. Verifique em “Meus ingressos” o estorno e o cancelamento em até 10 segundos e consulte novamente após 45 segundos da compra lenta. (R11) | F04 |
| CX-06 | F02 → F05 | Listagem da API exclui rascunhos e inclui evento publicado com o ID, nome, início e preço cadastrados. (R02) | F05 |
| CX-07 | F03 → F05 | Em evento com uma vaga, uma compra pendente pela API ocupa a vaga da vitrine. Quando o gateway recusa, a API mostra `declined` e a vaga volta nos dois canais. (R05–R08) | F05 |
| CX-08 | F02 → F06 | O proprietário abre o campo de check-in pela URL de gestão. Outro organizador não consegue consultar dados nem registrar entrada nesse evento. (R04, R13) | F06 |
| CX-09 | F03 → F06 | Código de outro evento resulta em ingresso inválido. Código de ingresso recusado resulta em ingresso não confirmado. Código confirmado válido libera entrada uma única vez. (R09, R10) | F06 |
| CX-10 | F04 → F06 | Após cancelamento, o código de um ingresso antes confirmado resulta em “Evento cancelado”, ou a UI substitui o campo por essa mensagem. (R10, R11) | F06 |
| CX-11 | F02 → F07 | Cada URL de gestão mostra apenas o painel daquele evento ao seu proprietário. Outro organizador não vê números pela URL direta. (R04, R13) | F07 |
| CX-12 | F03 → F07 | Com duas vendas confirmadas a R$ 100 e uma a R$ 150, a receita fica em R$ 350. Uma pendência ocupa vaga sem somar receita. (R03, R05, R12) | F07 |
| CX-13 | F04 → F07 | Após cancelar evento com um confirmado e um pendente, o painel apresenta os números de AC-07.3, inclusive após a resposta tardia do gateway. (R11, R12) | F07 |
| CX-14 | F06 → F07 | O primeiro check-in válido incrementa check-ins em um. A tentativa repetida não incrementa e o total de confirmados permanece igual. (R10, R12) | F07 |
| CX-15 | F03 → F02 | Ocupação inclui pendentes e confirmados. Pela gestão, editar lotação abaixo desse total é rejeitado e aumentar é aceito. (R03, R05) | F03 |
| CX-16 | F04 → F02 | Um evento cancelado permanece acessível ao proprietário para consulta na gestão e fica fora da vitrine. (R02, R04, R11) | F04 |
| CX-17 | F04 → F05 | Cancele evento com duas compras da API, uma confirmada e uma pendente. A listagem deixa de mostrar o evento, nova compra recebe `404 event_not_available` e a consulta mostra `refunded` e `cancelled`, inclusive após a resposta tardia. (R11) | F05 |
| CX-18 | F05 → F06 | Ingresso confirmado comprado na API permite check-in. A consulta do parceiro retorna `confirmed` e `checkedIn: true`. (R09, R10) | F06 |
| CX-19 | F05 → F07 | Use uma compra da vitrine e duas da API no cenário AC-07.2. Os três ingressos aparecem nos totais e na receita do painel. (R12) | F07 |

CX-15 e CX-16 verificam o comportamento da interface de gestão quando recebe os efeitos de F03 e F04. Essas verificações entram nos contratos de F03 e F04 e são executadas depois que a feature que produz o efeito estiver disponível. As dependências de implementação são as do grafo e da tabela de waves.

## 8. Rastreabilidade do brief

| Regra | Critérios principais |
|---|---|
| R01 | AC-02.1 |
| R02 | AC-02.2, AC-03.1, AC-04.1, CX-06 |
| R03 | AC-03.5, AC-07.2, CX-15 |
| R04 | AC-02.3, AC-06.1, AC-07.1 |
| R05 | AC-03.1, AC-07.1, CX-07 |
| R06 | AC-03.1, AC-05.2 |
| R07 | AC-03.2, AC-05.3 |
| R08 | AC-03.3, CX-07 |
| R09 | AC-03.4, AC-05.2, AC-06.1 |
| R10 | AC-06.1–AC-06.3 |
| R11 | AC-04.1–AC-04.3, CX-05, CX-17 |
| R12 | AC-07.1–AC-07.3, CX-19 |
| R13 | AC-01.2, AC-02.3, CX-01, CX-08, CX-11 |

## 9. Aceite da entrega e processo de avaliação

1. **Especificação.** Para cada feature, gerar uma spec com decisões técnicas, um plano em etapas e um contrato. O contrato declara pré-requisitos, verificações por comando ou efeito observável, e mapeia cada critério AC e CX atribuído a pelo menos um item verificável. A elaboração das specs, dos planos e dos contratos ocorre a partir deste PRD. Use o PRD como fonte para os artefatos do OpenSpec. Para critérios que só podem ser exercitados após um merge da wave, registre a dependência e execute a avaliação após a integração.
2. **Implementação.** Usar Codex, Claude Code, Gemini CLI ou Cursor, na ordem das waves. Integrar F04 e F05 por PRs com sobreposição comprovada pelo histórico de commits. O ambiente de avaliação dispõe de Linux/macOS, Docker, Git e Node.js LTS (em dezembro de 2026: 22.12+, 24 ou 26; o Node 20 saiu de suporte em abril de 2026 e não roda o Vitest dos gates; versões mais novas que a 26 também são aceitas). Runtimes adicionais devem rodar em containers. No Windows, desenvolver via WSL.
3. **Avaliação independente.** Após implementar, um agente diferente do implementador, em sessão separada ou como subagente novo com contexto vazio recebe o contrato, o ambiente e o commit a avaliar. Cada execução cria relatório com data, commit, ferramenta, modelo, veredito por item e evidência (saída de comando, resposta HTTP ou screenshot). Corrigir falhas e avaliar de novo em novo relatório. Cada relatório fica intacto após o commit que o criou. O mais recente de cada feature deve aprovar todos os itens. O relatório pode avaliar um commit na branch ou na main e atesta apenas aquele commit. O fluxo oficial na main deve detectar regressões introduzidas depois da avaliação.
4. **Estado.** Manter um arquivo de tracking com ID, status e caminho do relatório mais recente por feature. Na entrega, todas as features estão concluídas e todos os caminhos existem.
5. **Verificação final.** Em clone limpo da main, executar os 18 passos do fluxo oficial. Os passos de produto, ambiente e API precisam passar com a configuração padrão, incluindo duas baterias de concorrência, espera pelo gateway lento, testes automatizados, teardown e nova subida. Conferir também PRD, contratos, relatórios, tracking e PRs.
6. **Submissão.** Um projeto por repositório público no GitHub, com a entrega na main. README inclui pré-requisitos, comandos de subir/derrubar/gates, endereços web/API, credenciais dos dois organizadores e do participante de seed, chave de parceiro, mapa do PRD e demais artefatos, links dos PRs paralelos e justificativas da stack, do controle de concorrência, do gateway assíncrono e do isolamento do avaliador. Enviar a URL completa com `https://` na área de entrega.

## 10. Roteiro de validação da main

Use as URLs web e API e a chave de parceiro do README. Use as contas da seed para os dois organizadores e para a verificação de acesso. E1 a E5 são eventos novos, com início no futuro. Os cartões abaixo são números de teste do simulador e os tempos são medidos a partir da compra.

| Passo oficial | Ação e resultado esperado | Critérios |
|---|---|---|
| 1 | Clone em pasta vazia e execute o comando de subida. Web e API ficam disponíveis e a seed carrega sem configuração adicional. | AC-01.1 |
| 2 | Como A, crie E1 com início no próximo mês, lotação 2 e preço R$ 100. Deixe em rascunho. Fora da sessão, confira que E1 está ausente da vitrine e de `GET /api/partner/events`. | AC-02.1, AC-02.2, CX-06 |
| 3 | Tente criar um evento com início ontem. A criação é rejeitada. | AC-02.1 |
| 4 | Publique E1. Ele aparece nos dois canais com `availableSeats: 2` e `priceCents: 10000` na API. | AC-02.2, CX-03, CX-06 |
| 5 | Cadastre novo participante e compre E1 pela vitrine com `4000000000000001`. “Meus ingressos” mostra evento, código C1 e status pendente. Em até 5 s, atualizar a página mostra confirmado. | AC-03.1, AC-03.3, AC-03.4 |
| 6 | Compre E1 pela API com `4000000000000004`. O retorno é `202` com status `pending`, ID T2 e código C2. A listagem passa a mostrar 0 vagas. | AC-05.1, AC-05.2, CX-07 |
| 7 | Antes de completar 30 s da compra de T2, tente comprar E1 pela API com final 0001. A resposta é `409 sold_out`. A vitrine mostra “Ingressos esgotados”. | AC-03.2, AC-05.1, CX-07 |
| 8 | Após 45 s da compra de T2, consulte o ingresso. O status é `declined` e E1 tem 1 vaga. Compre novamente pela API com final 0001. O ingresso T3 se confirma em até 5 s. | AC-03.3, AC-05.2, CX-07 |
| 9 | Como A, tente reduzir a lotação de E1 para 1 e confirme a rejeição. Ajuste a lotação para 3 e o preço para R$ 150. Compre T4 pela API com final 0001. Depois da confirmação, o painel deve mostrar 3 confirmados, 0 pendentes, 0 check-ins, 0 vagas, R$ 350 de receita e 0 estornados. | AC-03.5, AC-07.2, CX-12, CX-15, CX-19 |
| 10 | No check-in de E1, use C1, C1 novamente, C2 e `ZZZZZZZZ`. A sequência é “Entrada liberada”, “Ingresso já utilizado”, “Ingresso não confirmado” e “Ingresso inválido para este evento”. O painel passa a 1 check-in. Guarde a URL de gestão de E1. | AC-06.1, AC-06.2, CX-09, CX-14 |
| 11 | Como B, confirme que E1 não aparece na lista de gestão e que abrir a URL guardada não revela dados de E1. Como B, crie e publique E2 (1 vaga, R$ 20) e compre por API com final 0001, anotando o código C3. Repita o acesso direto à gestão de E1 como participante da seed e fora da sessão. Como A, informe C3 na gestão de E1 e obtenha “Ingresso inválido para este evento”. | AC-02.3, AC-06.1, CX-01, CX-08, CX-09, CX-11 |
| 12 | Como A, publique E3 (5 vagas, R$ 50). Compre T5 por API com final 0003 e logo depois T6 com final 0001, guardando o código C6. Espere T6 confirmar e cancele E3 antes de completar 30 s da compra de T5. | AC-04.1, AC-04.2, CX-05, CX-17 |
| 13 | E3 some da vitrine e da API. Nova compra retorna `404 event_not_available` e a gestão bloqueia edição. Em até 10 s do cancelamento, T6 está `refunded` e T5 está `cancelled`. | AC-04.1, AC-04.2, CX-04, CX-17 |
| 14 | Após 45 s da compra de T5, ele continua `cancelled`. C6 não libera entrada e a gestão exibe “Evento cancelado”. O painel mostra 0 confirmados, 0 pendentes, 0 check-ins, 0 vagas, R$ 0 de receita e 1 estornado. | AC-04.2, AC-06.3, AC-07.3, CX-10, CX-13 |
| 15 | Publique E4 (5 vagas, R$ 10) e dispare 30 compras simultâneas via API com final 0001. Conte exatamente 5 respostas `202` e 25 respostas `409`. Em até 10 s, o painel exibe 5 confirmados e 0 vagas. Repita com E5 novo, com as mesmas condições e resultados. | AC-05.3, AC-07.4 |
| 16 | Em cada rota da API, teste chave ausente e inválida. Ambas retornam `401 unauthorized`. Envie compra com `cardNumber: "123"` para receber `422 invalid_request`. Consulte ID inexistente para receber `404 ticket_not_found`. | AC-05.1 |
| 17 | Rode os gates e confirme que passam. Derrube o ambiente e confirme que nenhuma porta usada pelo produto responde e que o projeto não tem containers em execução. Suba de novo e valide as credenciais da seed. | AC-01.1, AC-01.2, AC-01.3 |
| 18 | Confira os artefatos pelo mapa do README. Valide IDs e dependências do PRD, mapeamento dos contratos, relatórios completos e intactos, tracking coerente, `AGENTS.md` e PRs mergeados com commits sobrepostos. Para verificar a integridade de cada relatório, o histórico de commits do seu caminho deve apontar apenas o commit de criação. | Seção 9 |

O roteiro oficial é o aceite integrado da entrega. Um resultado positivo nos relatórios por feature não dispensa nenhum passo do fluxo final.

## 11. Fora de escopo

- Deploy e ambientes além do local.
- Gateway real, e-mail e notificações.
- App mobile e avaliação de design visual.
- Cadastro público de organizador.
- Compra de múltiplos ingressos, mapa de assentos, transferência ou cancelamento de ingresso pelo participante.
- Atualização em tempo real. Recarregar a página atende ao MVP.
- Regras específicas de fuso horário. A escolha fica na spec, preservando a validação de início no futuro.
