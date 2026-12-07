# Relatório de avaliação independente — Change falha-definitiva-pagamento (esgotamento de tentativas do worker)

- Change: falha-definitiva-pagamento (capability `pagamento-simulado`; sem ID de feature)
- Data/hora: 2026-12-06T23:35:29-03:00
- Commit: fe5488b
- Branch: feat/falha-definitiva-pagamento
- Ferramenta: Claude Code (subagente avaliador com contexto vazio)
- Modelo: Claude Sonnet
- Ambiente: Linux 7.0.0-44-generic; Docker; portas padrão (3000, 3100, 5432), projeto compose `catraca` (volume e containers anteriores removidos; outros projetos não tocados)
- Contrato: docs/contracts/falha-definitiva-pagamento.md

Clone limpo em /tmp/claude-1000/s/542367797987/scratchpad/eval-pag (HEAD conferido em fe5488b). O primeiro comando foi `npm run up` (sem npm ci/install): código 0 em ~28 s, health `{"status":"ok","db":"ok","worker":"ok"}`.

## Verificações do contrato

| ID | Comando/ação | Evidência | Resultado |
|---|---|---|---|
| V01 | `vitest run tests/unit/gateway-sim.test.ts` | 1 arquivo, 8 testes passaram | APROVADO |
| V02 | `vitest run tests/integration/migration-backfill.test.ts` | 1 teste passou | APROVADO |
| V03 | `vitest run tests/integration/worker-falha-definitiva.test.ts` | 19 testes passaram | APROVADO |
| V04 | `vitest run tests/integration/motivo-recusa-interno.test.ts` | 4 testes passaram | APROVADO |
| V05 | `vitest run worker.test.ts cancel.test.ts tickets.test.ts` | 3 arquivos, 37 testes passaram | APROVADO |
| V06 | `vitest run` (completo) | 27 arquivos, 246 testes passaram | APROVADO |
| V07 | `npm run gates` a partir do ambiente derrubado | rc=0; lint, typecheck, banco, migrate+seed, vitest (246), next build, playwright browsers e playwright (47 passed, 4,7 min) OK; "GATES: OK" | APROVADO |
| V08 | `npm run check-artifacts -- --strict` (antes do relatório) | "219 verificações ok, 0 falhas", código 0 | APROVADO |
| V09 | UI (Playwright/chromium): ver "Verificações ad hoc na interface" | 0001 confirmado em 3,7 s; 0002 recusado | APROVADO |
| Fluxo oficial | `node scripts/official-flow.mjs` (estrito) | 18/18 passos OK, "ROTEIRO: OK (18/18)", ~8 min; inclui `check-artifacts --strict` com código 0 | APROVADO |

## Verificações ad hoc (script Node próprio no banco do `npm run up`)

Worker de produção parado (processo encerrado) e eventos próprios; script usa `processNextJob`, `MAX_ATTEMPTS`, `charge` e `getChargeStatus` via faults de `scripts/worker-core.mjs` e `scripts/gateway-sim.mjs`, contra `postgresql://catraca:catraca@localhost:5432/catraca`. Cada passo forçava o job a vencer; resultado: "ADHOC: TUDO OK" (todas as checagens abaixo OK).

| Cenário | Evidência | Resultado |
|---|---|---|
| Lotação 1, ingresso pendente, 5 falhas definitivas | Falhas 1–4: ingresso `PENDING`, job `QUEUED`. 5a: job `EXHAUSTED_DEFINITIVE`, ingresso ainda `PENDING`. Passo seguinte: `DECLINED` com `declineReason = RETRIES_EXHAUSTED`, vagas = 1, job `DONE` com `processedAt` | APROVADO |
| Reprocessar | `processNextJob` sem job vencido: nada; estado e vagas intactos. Replay forçado (job devolvido a `EXHAUSTED_DEFINITIVE` com outro comprador `PENDING` na vaga): `applied=false`, ingresso original `DECLINED`, outro ingresso segue `PENDING` sem motivo, vagas 0 (nada liberado a mais) | APROVADO |
| 5 falhas com 1 incerta | Job `RECONCILING`, `uncertainFailures=1`, ingresso `PENDING`, vaga ocupada | APROVADO |
| Reconciliação com cobrança aprovada | Cobrança gravada (timeout depois do envio) + 4 falhas definitivas: `RECONCILING` com 1 `GatewayCharge`; reconciliação confirma (`CONFIRMED`, sem motivo) | APROVADO |
| Reconciliação com cobrança inexistente | Timeout sem chegar ao gateway: reconciliação recusa com `RETRIES_EXHAUSTED`, vaga liberada | APROVADO |
| Reconciliação `declined` / `unknown` | `declined`: recusa com `GATEWAY_DECLINED`. `unknown` por 12 rodadas: segue `RECONCILING`, ingresso `PENDING`, vaga ocupada (sem limite de rodadas) | APROVADO |
| Cancelamento do evento antes de aplicar o esgotamento | Job em `EXHAUSTED_DEFINITIVE`, depois cancelamento (mesmos UPDATEs de `cancelEvent`): processamento deixa o ingresso `CANCELLED`, `declineReason` nulo, 0 vagas ocupadas, `applied=false`. Variante com evento `CANCELLED` e ingresso ainda `PENDING`: esgotamento não aplica | APROVADO |
| Motivo interno não exposto na API de parceiros | `GET /api/partner/tickets/{id}` de ingresso com `RETRIES_EXHAUSTED`: 200, `{"ticketId","code","eventId","status":"declined","checkedIn":false}`, sem motivo | APROVADO |

## Verificações ad hoc na interface (Playwright/chromium, sem faults)

| Cenário | Evidência | Resultado |
|---|---|---|
| "Meus ingressos" e painel com ingresso `RETRIES_EXHAUSTED` | "Meus ingressos" mostra "recusado"; HTML sem RETRIES/EXHAUSTED/esgot/declineReason/GATEWAY_DECLINED. Painel do evento: 0 confirmados, 0 pendentes, vagas 2 (= lotação), receita R$ 0,00, HTML sem motivo | APROVADO |
| Final 0001 | Confirmado 3,7 s depois do clique em comprar (inclui navegação) | APROVADO |
| Final 0002 | Recusado; painel: 1 confirmado, 0 pendentes, vagas 2 (recusa libera a vaga) | APROVADO |
| Cancelamento com 1 confirmado (0001) e 1 pendente (0003) | Antes: painel 1 confirmado, 1 pendente, vagas 1. Depois de cancelar: estornado e cancelado já na primeira leitura (< 1 s, dentro dos 10 s); mantidos aos 46 s. Painel final: 0 confirmados, 0 pendentes, vagas 0, estornados 1 | APROVADO |

## Critério -> veredito

| Requisito ou critério | Verificações | Veredito |
|---|---|---|
| Quinta falha definitiva libera exatamente uma vaga | V03, ad hoc | APROVADO |
| Menos de cinco falhas | V03, ad hoc | APROVADO |
| Motivo não exposto | V04, ad hoc (API, "Meus ingressos", painel) | APROVADO |
| Recusa do gateway registra o motivo | V03, V05, ad hoc | APROVADO |
| Resultado incerto e reconciliação | V01, V03, ad hoc | APROVADO |
| Cancelamento concorrente prevalece | V03, ad hoc | APROVADO |
| Esgotamento idempotente | V03, ad hoc (replay forçado) | APROVADO |
| Backfill da migração (D6) | V02 | APROVADO |
| R08 | V03, V05, V09 | APROVADO |
| R11 e AC-04.3 | V03, V05 | APROVADO |
| AC-04.2 | V03, V05, ad hoc | APROVADO |
| AC-03.3 | V07, V09 | APROVADO |

## Operação

Gates executados com o ambiente derrubado; depois `check-artifacts --strict` e `official-flow` (estrito). O working tree do clone ficou limpo (`git status` sem alterações) antes deste relatório. Os scripts ad hoc ficaram fora do repositório. Ao final, `npm run down` no clone.

## Observações e limitações

- Falhas só existem por injeção (hook `faults`); o ambiente real não as produz. A corrida com `cancelEvent` foi coberta pelos testes determinísticos (V03); no script ad hoc o cancelamento foi feito com os mesmos UPDATEs de `cancelEvent` (não pela interface), e a interface cancelou só no cenário sem faults.
- O ingresso do participante com `RETRIES_EXHAUSTED` foi criado por SQL (com falhas injetadas por script) para conferir "Meus ingressos" e painel; o tempo de 3,7 s do 0001 inclui polling com navegação.
- Para o script ad hoc, o worker de produção foi encerrado e reiniciado com `npm run up` em seguida.
- A aceitação do nome `PAG-...` pelo `check-artifacts --strict` foi verificada depois da criação deste arquivo (resultado na resposta do avaliador, fora deste relatório imutável).
