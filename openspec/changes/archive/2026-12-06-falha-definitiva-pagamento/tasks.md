## 1. Modelo e gateway simulado

- [x] 1.1 Criar a migração do D6 (enums `DeclineReason` e `PaymentJobState`, `Ticket.declineReason`, `PaymentJob.state`/`uncertainFailures`/`lastError`, tabela `GatewayCharge`) com o backfill; verificar em banco limpo e sobre um banco com jobs abandonados pela regra antiga (vão para `RECONCILING`)
- [x] 1.2 Implementar `scripts/gateway-sim.mjs` (D1) com `charge`, `getChargeStatus` e hook de falhas (antes e depois de gravar a cobrança); verificar com testes unitários dos dois pontos de injeção e dos quatro estados de `getChargeStatus`
- [x] 1.3 Fazer a recusa normal do gateway gravar `declineReason = GATEWAY_DECLINED`; verificar com teste de integração

## 2. Worker

- [x] 2.1 Classificar as falhas (D2) e registrar `attempts`, `uncertainFailures` e `lastError`; na quinta falha, mover o job para `EXHAUSTED_DEFINITIVE` ou `RECONCILING`; verificar com testes de integração para 4 e 5 falhas definitivas e para 5 falhas com uma incerta
- [x] 2.2 Implementar a transação de esgotamento (D3); verificar que a quinta falha definitiva, num evento de lotação 1, recusa com `RETRIES_EXHAUSTED` e deixa exatamente 1 vaga
- [x] 2.3 Implementar a reconciliação (D4); verificar os quatro resultados (`approved` confirma; `declined` recusa com `GATEWAY_DECLINED`; `not_found` recusa com `RETRIES_EXHAUSTED`; `unknown` mantém pendente e reagenda)
- [x] 2.4 Verificar a idempotência: reprocessar o mesmo job (inclusive com dois workers concorrentes e após reinício) não altera vagas nem ingresso fora de `PENDING`
- [x] 2.5 Verificar o cancelamento concorrente (D5) nas duas ordens, de forma determinística (segurando o lock do evento): cancelamento primeiro resulta em `CANCELLED` sem motivo e 0 vagas; esgotamento primeiro resulta em `DECLINED` mantido após o cancelamento

## 3. Contrato e documentação

- [x] 3.1 Verificar que UI, API de parceiros (`status: "declined"`, sem motivo) e painel não mudam para um ingresso recusado por `RETRIES_EXHAUSTED`
- [x] 3.2 Atualizar `docs/handoff/F03.md` e a seção do gateway assíncrono no README; escrever `docs/contracts/falha-definitiva-pagamento.md` mapeando cada requisito a uma verificação
- [x] 3.3 Rodar `npm run gates` com código 0 e `npm run check-artifacts -- --strict`
