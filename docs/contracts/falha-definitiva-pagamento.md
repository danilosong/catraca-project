# Contrato falha-definitiva-pagamento — Esgotamento de tentativas do worker

Requisitos da capability `pagamento-simulado` (change `openspec/changes/archive/2026-12-06-falha-definitiva-pagamento`, specs em `specs/pagamento-simulado/spec.md`) e critérios do PRD que não mudam: R08, R11, AC-03.3, AC-04.2 e AC-04.3 (PRD seção 4). Handoff: `docs/handoff/F03.md` (seção "Esgotamento de tentativas"). Este contrato não tem ID de feature (F01 a F07): não entra no `tracking.md` nem no mapa de `check-artifacts`.

## Pré-requisitos

- Os mesmos da F01 a F06 (`docs/contracts/F06.md`): Docker com `docker compose`, Git, Node.js LTS 22.12+, 24 ou 26 (ou mais recente), clone limpo do commit avaliado, portas **3000**, **3100** e **5432** livres (ou `WEB_PORT`, `E2E_PORT` e `DB_PORT`), internet para `npm ci`, imagem `postgres:16-alpine` e Chromium do Playwright.
- Contas de seed (senha `catraca123`): `organizador.a@catraca.local`, `participante@catraca.local`. Chave de parceiro de teste: `catraca-partner-test-key`.
- Para a verificação manual (V09): `npm run up` concluído (inclui o worker do gateway); ao final, `npm run down`. Cartões: `...0001` aprova em 2–5 s, `...0002` recusa em 2–5 s.
- As falhas só existem por injeção nos testes de integração (hook `faults` de `scripts/gateway-sim.mjs`); o ambiente real não as produz. Os testes de corrida seguram o lock do evento e esperam as sessões bloqueadas em `pg_stat_activity`: são determinísticos, sem `sleep` de ordenação.

## Verificações

| ID | Comando ou ação | Resultado esperado |
|---|---|---|
| V01 | `npx vitest run tests/unit/gateway-sim.test.ts` | Passa: `charge` grava e é idempotente; falha antes de gravar é definitiva e não deixa cobrança; falha depois de gravar é incerta e deixa a cobrança; erro de banco é incerto; `getChargeStatus` devolve `approved`, `declined`, `not_found` e `unknown`. |
| V02 | `npx vitest run tests/integration/migration-backfill.test.ts` | Passa: sobre um banco no estado anterior à change, o job abandonado pela regra antiga (5 falhas, ingresso `PENDING`) vira `RECONCILING` (vencido, sem `processedAt`); jobs processados e abandonados com ingresso fora de `PENDING` viram `DONE`; jobs na fila seguem `QUEUED`. As migrações também aplicam em banco limpo (global setup do vitest). |
| V03 | `npx vitest run tests/integration/worker-falha-definitiva.test.ts` | Passa: recusa normal grava `GATEWAY_DECLINED`; 4 falhas definitivas mantêm o ingresso pendente; 5 definitivas levam a `EXHAUSTED_DEFINITIVE`; 5 com uma incerta levam a `RECONCILING` sem liberar a vaga; **a quinta falha definitiva, em evento de lotação 1, deixa o ingresso `DECLINED` com `RETRIES_EXHAUSTED` e exatamente 1 vaga, e reprocessar (inclusive o replay forçado do esgotamento com outro comprador na vaga) não libera outra**; reconciliação com os quatro resultados (`approved` confirma, `declined` recusa com `GATEWAY_DECLINED`, `not_found` recusa com `RETRIES_EXHAUSTED`, `unknown` mantém pendente e reagenda por 10 rodadas sem limite); dois workers e reinício aplicam cada esgotamento uma vez; ingresso fora de `PENDING` não muda; corrida com `cancelEvent` nas duas ordens (cancelamento primeiro: `CANCELLED` sem motivo e 0 vagas; esgotamento primeiro: `DECLINED` mantido) e na reconciliação aprovada (cancelamento primeiro: `CANCELLED`; reconciliação primeiro: `CONFIRMED` e depois `REFUNDED`). |
| V04 | `npx vitest run tests/integration/motivo-recusa-interno.test.ts` | Passa: para ingresso recusado por `RETRIES_EXHAUSTED`, a API de parceiros devolve `status: "declined"` com as chaves exatas e sem motivo; `getTicket` e "Meus ingressos" não expõem o motivo; o painel não conta nem ocupa vaga e não traz o motivo; `app/` e `src/` não referenciam o motivo (só o `omit` em `listUserTickets`). |
| V05 | `npx vitest run tests/integration/worker.test.ts tests/integration/cancel.test.ts tests/integration/tickets.test.ts` | Passa: o comportamento sem falhas é o de antes (aprovação confirma, recusa libera, prazo não vencido não processa, resposta tardia é no-op, dois workers processam uma vez; corrida de 50 iterações com o cancelamento). O único teste alterado é o do job envenenado: erro de banco depois de o gateway responder é incerto, então a quinta falha leva a `RECONCILING` (antes, ao abandono). |
| V06 | `npx vitest run` | Passa tudo (unit + integração de F01 a F07 e desta change). |
| V07 | `npm run gates` a partir do ambiente derrubado | Código 0 em lint, typecheck, vitest e Playwright; os E2E existentes não mudam (inclui o final 0001 confirmado em até 5 s). |
| V08 | `npm run check-artifacts -- --strict` | Código 0. |
| V09 | Com `npm run up`, como participante comprar um ingresso com `...0001` e depois outro com `...0002` | O primeiro fica "confirmado" em menos de 5 s e o segundo "recusado" em 2–5 s; nenhuma tela mostra motivo (AC-03.3, R08). |

## Mapeamento requisito → verificações

| Requisito ou critério | Verificações | Observação |
|---|---|---|
| Falha técnica definitiva: cenário "Quinta falha definitiva libera exatamente uma vaga" | V03 | Teste "CRITÉRIO PRINCIPAL". Esgotamento sob o lock do evento, na mesma transação da recusa. |
| Falha técnica definitiva: cenário "Menos de cinco falhas" | V03 | |
| Falha técnica definitiva: cenário "Motivo não exposto" | V04 | Painel e UI incluídos. |
| Falha técnica definitiva: cenário "Recusa do gateway registra o motivo" | V03, V05 | `GATEWAY_DECLINED`. |
| Resultado incerto: cenários "Timeout com cobrança aprovada", "Timeout sem cobrança no gateway" e "Gateway sem resposta conclusiva" | V01, V03 | Reconciliação sem limite de tentativas; na dúvida, incerta. |
| Cancelamento concorrente prevalece | V03 | As duas ordens da corrida, determinísticas. |
| Esgotamento idempotente: cenários "Reprocessar o mesmo pagamento" e "Ingresso que já saiu de pendente" | V03 | Inclui dois workers e reinício. |
| Backfill da migração (design D6) | V02 | |
| R08 (aprovação confirma; recusa libera a vaga) | V03, V05, V09 | A reconciliação aprovada confirma. |
| R11 (cancelamento prevalece) e AC-04.3 (pagamento e cancelamento próximos: vale a regra de cancelamento) | V03, V05 | A corrida determinística cobre o esgotamento e a reconciliação. |
| AC-04.2 (recusados mantêm o status no cancelamento; respostas tardias não alteram cancelados ou estornados) | V03, V05 | Esgotamento primeiro: `DECLINED` mantido; ingresso fora de `PENDING` não muda. |
| AC-03.3 (final 0001 confirmado em até 5 s; recusa libera a vaga) | V07, V09 | Sem faults o fluxo e os prazos não mudam. |
