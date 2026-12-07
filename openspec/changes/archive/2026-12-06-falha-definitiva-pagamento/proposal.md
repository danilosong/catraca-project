## Why

Hoje, quando o worker do gateway falha 5 vezes no mesmo `PaymentJob`, o job é abandonado (`processedAt` preenchido), mas o ingresso continua `PENDING` para sempre e segura a vaga. O PRD não trata esse caso: R08 (aprovação confirma, recusa libera a vaga) e R11 (cancelamento prevalece) continuam valendo e não mudam. Esta change define o que acontece quando o worker esgota as tentativas e o ingresso ainda está pendente, sem liberar vaga de um pagamento que pode ter sido aprovado.

## What Changes

- Cada falha do worker passa a ser classificada como **definitiva** (há certeza de que o pagamento não foi aprovado, por exemplo erro antes de o gateway receber a cobrança) ou **incerta** (por exemplo timeout depois do envio, com o gateway podendo ter aprovado).
- **Falha técnica definitiva:** na quinta tentativa, se todas as falhas do job forem definitivas, o ingresso passa de `PENDING` para `DECLINED` e a vaga é liberada na mesma transação, sob o lock do evento. O motivo interno `RETRIES_EXHAUSTED` é registrado para distinguir a falha técnica da recusa do gateway (`GATEWAY_DECLINED`).
- **Resultado incerto:** se alguma falha do job foi incerta, a vaga não é liberada pelas cinco falhas. O job entra em **reconciliação**: o worker consulta o estado da cobrança no gateway e aplica o resultado.
  - aprovado → confirma (R08);
  - recusado → recusa, com motivo `GATEWAY_DECLINED`;
  - cobrança inexistente → recusa, com motivo `RETRIES_EXHAUSTED`;
  - desconhecido → mantém pendente e tenta reconciliar de novo com backoff.
- **Cancelamento concorrente:** a mudança só é aplicada se o ingresso ainda estiver `PENDING` e o evento não estiver `CANCELLED`. Se o cancelamento vencer a corrida, prevalece R11.
- **Idempotência:** reprocessar o mesmo job não libera outra vaga nem altera um ingresso que já saiu de `PENDING`.
- O motivo interno não aparece na UI nem na API de parceiros: o status externo continua `declined` / "recusado".

## Capabilities

### New Capabilities
(nenhuma)

### Modified Capabilities
- `pagamento-simulado`: adiciona os requisitos de esgotamento de tentativas (falha definitiva, resultado incerto com reconciliação, cancelamento concorrente e idempotência) e o motivo interno da recusa.

## Impact

- **Banco:** migração com o enum `DeclineReason` (`GATEWAY_DECLINED`, `RETRIES_EXHAUSTED`) e a coluna `Ticket.declineReason` (nula). Em `PaymentJob` entram `uncertainFailures` (int), `state` (`QUEUED`, `EXHAUSTED_DEFINITIVE`, `RECONCILING`, `DONE`) e `lastError`.
- **Worker:** `scripts/worker-core.mjs` ganha a classificação de falhas, a transação de esgotamento sob o lock do evento e o passo de reconciliação. Um módulo de gateway simulado (`scripts/gateway-sim.mjs`) oferece `charge` e `getChargeStatus` com injeção de falhas para os testes.
- **Recusa normal do gateway:** passa a gravar `declineReason = GATEWAY_DECLINED`.
- **Sem mudança visível:** UI, API de parceiros, painel (recusado já não conta nem ocupa vaga) e F04 (`cancelEvent`) não mudam.
- **Testes:** integração do worker com falhas injetadas, cobrindo a corrida com cancelamento e o reprocessamento.
- **Documentação:** handoff e README (seção do gateway assíncrono) e um novo contrato de avaliação.
