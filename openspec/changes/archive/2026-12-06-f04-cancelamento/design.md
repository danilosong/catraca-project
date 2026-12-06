## Context

Wave 4, em paralelo com a F05, a partir do mesmo commit base pós-F03. Usa `withEventLock`, a transição condicional do worker e o estado `CANCELLED` já existente (F02 D1, F03 D2/D3). Requisitos em `specs/cancelamento-de-evento`.

## Goals / Non-Goals

**Goals:**
- Cancelamento atômico em relação a compras e respostas do gateway.
- Nenhuma alteração em arquivos da F05, para que os dois PRs se integrem sem conflito.

**Non-Goals:**
- Mudanças na API de parceiros. Ela já filtra por `PUBLISHED` e `getTicket` já retorna o status atual.
- Estorno real ou notificação (fora de escopo no PRD).

## Decisions

### D1. Cancelamento síncrono em uma única transação
`cancelEvent(user, eventId)`: `getOwnedEvent` → `withEventLock(eventId)` → exige `status = PUBLISHED` → `UPDATE Event SET status = CANCELLED, cancelledAt = now()` → `UPDATE Ticket SET status = REFUNDED WHERE eventId AND status = CONFIRMED` → `UPDATE Ticket SET status = CANCELLED WHERE eventId AND status = PENDING`, tudo no mesmo commit. O prazo de 10 s do PRD fica cumprido com folga (as transições são instantâneas) e não existe janela intermediária em que o evento esteja cancelado com ingressos ainda confirmados.
*Alternativa:* job assíncrono de transição (o PRD permite até 10 s). Rejeitada porque cria um estado intermediário observável e outra fila sem necessidade.

### D2. Por que a corrida é segura
O worker (F03 D3) pega o mesmo lock do evento antes de aplicar `UPDATE … WHERE status = 'PENDING'`. As duas transações são serializadas pelo lock:
- worker primeiro → ingresso CONFIRMED → cancelamento o transforma em REFUNDED;
- cancelamento primeiro → ingresso CANCELLED → o `UPDATE` condicional do worker afeta 0 linhas.
Nenhuma ordem termina em CONFIRMED. Compras usam o mesmo lock e reavaliam `status = PUBLISHED`, então nenhuma compra entra depois do cancelamento.

### D3. Bloqueios de estado nas ações existentes
`updateEvent` e `publishEvent` (F02) passam a rejeitar `CANCELLED` com o erro de domínio `EventCancelledError`. A página-hub esconde editar, publicar e cancelar e mostra o selo "Evento cancelado". O botão de cancelar pede confirmação (diálogo) por ser irreversível.

### D4. Fronteira de arquivos na wave 4
F04 altera: `src/server/events/cancel.ts`, `src/server/events/*` (só guards de estado), `app/gestao/eventos/[id]/**` e os testes `tests/**/cancel*`. F05 altera: `src/server/partner/**`, `app/api/partner/**` e `middleware` só se necessário, nunca `src/server/events`. O contrato comum é `docs/handoff/F03.md`. Branch: `feat/f04-cancelamento`, em worktree separada.

## Risks / Trade-offs

- [Evento com muitos ingressos deixa a transação longa] → no escopo de pequenos eventos são poucos milhares de linhas no máximo, e são dois `UPDATE` em lote.
- [CX-17 só pode ser verificado depois do merge da F05] → registrado no contrato como dependência pós-merge. Teste E2E `cx17.spec.ts` incluído no PR que chegar por último ou na main.
