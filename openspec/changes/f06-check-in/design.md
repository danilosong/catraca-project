## Context

Wave 5, depois do merge das F04 e F05 na main. Usa `Ticket.checkedInAt` (F03 D1), `withEventLock` (F03), `getOwnedEvent` (F02) e o estado `CANCELLED` (F04). Requisitos em `specs/check-in`.

## Goals / Non-Goals

**Goals:**
- Ordem de verificação implementada como função pura e testável, separada da persistência.
- Registro único garantido pelo banco, não pela interface.

**Non-Goals:**
- Leitura de QR code, desfazer check-in, check-in offline.

## Decisions

### D1. Função pura de decisão + transação de registro
`decideCheckIn({ ticket | null, ticketEventId, eventId, eventStatus })` retorna uma das 5 mensagens, seguindo exatamente a tabela do PRD. `checkInTicket(user, eventId, rawCode)`: `getOwnedEvent` → normaliza o código (`trim().toUpperCase()`) → `withEventLock(eventId)` → busca o ticket por `code` → `decideCheckIn` → se for "Entrada liberada", `UPDATE Ticket SET checkedInAt = now() WHERE id AND status = 'CONFIRMED' AND checkedInAt IS NULL` e confirma `count = 1`, senão devolve "Ingresso já utilizado".
O lock do evento serializa o check-in com o cancelamento: um ingresso não é liberado depois que o evento foi cancelado. O `UPDATE` condicional garante o registro único mesmo fora do lock.

### D2. Mensagens como constantes compartilhadas
`CHECKIN_MESSAGES` em `src/server/checkin/messages.ts` é usado pela UI e pelos testes, para evitar divergência de texto (acentos e maiúsculas).

### D3. UI
`<CheckInPanel>` na página-hub (seção reservada na F02 D6): formulário com Server Action e `useActionState`, que mostra a última mensagem com estilo por tipo (sucesso ou erro). Se `event.status = CANCELLED`, renderiza só "Evento cancelado". Se o evento está em rascunho, o painel não aparece (não existem ingressos).

## Risks / Trade-offs

- [Lock do evento durante o check-in reduz a vazão na porta do evento] → uma operação curta por código, irrelevante para eventos pequenos.
- [Código de outro evento revelar existência] → a mensagem é a mesma de código inexistente (condição 1).
