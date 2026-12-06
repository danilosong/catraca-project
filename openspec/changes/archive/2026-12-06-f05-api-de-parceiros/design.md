## Context

Wave 4, em paralelo com a F04, a partir do mesmo commit base pós-F03. Consome o contrato de `docs/handoff/F03.md` (`purchaseTicket`, `getTicket`, `getAvailability`, `listEventsForSale`) e o modelo `PartnerApiKey` com a chave de seed da F01. Requisitos em `specs/api-parceiros`.

## Goals / Non-Goals

**Goals:**
- Contrato HTTP idêntico à seção 6 do PRD, testado campo a campo.
- Nenhuma regra de negócio duplicada: as rotas só autenticam, validam o formato e traduzem erros.

**Non-Goals:**
- Paginação, webhooks, rate limit e múltiplas chaves por parceiro.
- Cancelamento de ingresso pela API.

## Decisions

### D1. Route Handlers finos + wrapper `withPartnerAuth`
Cada rota em `app/api/partner/**/route.ts` é envolvida por `withPartnerAuth(handler)`. O wrapper lê `X-Api-Key`, calcula o SHA-256, busca `PartnerApiKey` ativa por igualdade no hash (índice único; a busca pelo hash já não vaza a chave por tempo, sem comparação adicional) e, se falhar, retorna `401 {"error":"unauthorized"}` antes de qualquer leitura do corpo. `runtime = 'nodejs'` e `dynamic = 'force-dynamic'` (sem cache).

### D2. Validação e ordem de erros
O corpo é lido com `request.text()` e passa por `JSON.parse` dentro de try → schema zod (`buyerEmail` e-mail válido, `cardNumber` `/^\d{16}$/`) → em qualquer falha, `422 invalid_request`. Depois, `purchaseTicket({ channel: PARTNER_API, userId: null, … })`, que já lança `EventNotAvailableError` → `404` e `SoldOutError` → `409` nessa ordem (F03 D5). O mapeamento fica numa tabela única `partnerErrorMap`.

### D3. Serialização
O DTO é montado explicitamente: `startsAt.toISOString()`, `status.toLowerCase()`, `checkedIn = checkedInAt != null`. Nada de spread de entidade, para não vazar campos extras. `availableSeats` vem de `getAvailability` com contagem agregada numa única query para a lista (`GROUP BY eventId`).

### D4. Concorrência e prova de carga
A garantia vem do lock por evento da F03. `scripts/partner-load.mjs --event <id> --n 30 --card 4000000000000001` dispara 30 `fetch` com `Promise.all`, imprime a contagem por status HTTP e sai com código diferente de zero se o resultado não for 5/25. Um E2E (`tests/e2e/partner-concurrency.spec.ts`) cria dois eventos novos, roda duas rodadas e espera a confirmação em até 10 s com os atrasos padrão do gateway.

### D5. Fronteira de arquivos e CX-17
F05 altera apenas `app/api/partner/**`, `src/server/partner/**`, `scripts/partner-load.mjs` e `tests/**/partner*`. Branch `feat/f05-api-de-parceiros`, em worktree separada. O teste `tests/e2e/cx17.spec.ts` é escrito na F05, marcado como pendente até a F04 existir na base, e ativado no PR que integrar por último. O resultado entra no relatório final da F05.

## Risks / Trade-offs

- [30 conexões simultâneas esgotam o pool] → mitigado pelo `connection_limit` definido na F03. O teste de carga roda no gate.
- [Diferença de formato entre a rota e o PRD] → testes de contrato comparam as chaves exatas dos objetos (`Object.keys` ordenado) e os códigos HTTP.
