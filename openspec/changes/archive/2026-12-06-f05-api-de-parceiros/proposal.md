## Why

Parceiros precisam vender ingressos da Catraca pelos próprios canais, disputando a mesma lotação e seguindo o mesmo ciclo de vida da vitrine. F05 é a outra metade da wave 4 paralela, desenvolvida em branch e worktree próprias ao mesmo tempo que a F04, com um contrato HTTP fixo (seção 6 do PRD).

## What Changes

- Autenticação por `X-Api-Key` em todas as rotas: chave ausente ou inválida retorna `401 {"error":"unauthorized"}` antes de qualquer outra validação (AC-05.1).
- `GET /api/partner/events`: eventos publicados e não cancelados, com o saldo real de vagas (AC-05.2, CX-06).
- `POST /api/partner/events/{eventId}/purchases`: compra que nasce pendente, sem vínculo com conta de participante, validada na ordem `422 invalid_request` → `404 event_not_available` → `409 sold_out` (AC-05.1, AC-05.2).
- `GET /api/partner/tickets/{ticketId}`: consulta de ingresso de qualquer canal, `404 ticket_not_found` se não existir.
- Garantia de concorrência: 30 compras simultâneas em lotação 5 resultam em exatamente 5 respostas `202` e 25 `409` (AC-05.3), com um script de carga reutilizável no passo 15 do roteiro.
- Verificação de CX-17 depois do merge com a F04, incluída no relatório final da F05.

## Capabilities

### New Capabilities
- `api-parceiros`: contrato HTTP fixo de listagem, compra e consulta autenticadas por chave.

### Modified Capabilities
<!-- Nenhuma. Reutiliza os serviços de eventos e ingressos sem alterar seus requisitos. -->

## Impact

- **Código**: `app/api/partner/**`, `src/server/partner/**` (autenticação por chave e mapeamento de erros) e `scripts/partner-load.mjs`.
- **Pontos de extensão acordados para a wave 4**: só lê `listEventsForSale`, `getAvailability`, `purchaseTicket` e `getTicket` (handoff F03). Não altera `src/server/events`.
- **Depende de**: F02 (eventos à venda), F03 (compra, vagas, consulta), F01 (chave de seed).
