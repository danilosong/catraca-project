## Context

Wave 6, depois do merge da F06 na main. Todos os dados já existem (`Ticket.status`, `priceCents`, `checkedInAt`, `Event.status`, `capacity`). Requisitos em `specs/painel-do-evento`. Esta change também fecha a entrega: roteiro oficial, README e artefatos (seções 9 e 10 do PRD).

## Goals / Non-Goals

**Goals:**
- Uma única consulta agregada, consistente (mesmo snapshot), para os seis indicadores.
- Roteiro oficial reproduzível, com automação dos passos que não exigem interação humana.

**Non-Goals:**
- Gráficos, histórico temporal, exportação ou atualização em tempo real (recarregar basta).

## Decisions

### D1. Agregação em uma query
```sql
SELECT
  COUNT(*) FILTER (WHERE status = 'CONFIRMED')                          AS confirmed,
  COUNT(*) FILTER (WHERE status = 'PENDING')                            AS pending,
  COUNT(*) FILTER (WHERE status = 'CONFIRMED' AND "checkedInAt" IS NOT NULL) AS checkins,
  COALESCE(SUM("priceCents") FILTER (WHERE status = 'CONFIRMED'), 0)    AS revenue_cents,
  COUNT(*) FILTER (WHERE status = 'REFUNDED')                           AS refunded
FROM "Ticket" WHERE "eventId" = $1
```
Vagas = `status = CANCELLED ? 0 : max(0, capacity − confirmed − pending)`, calculadas na mesma leitura e com a mesma regra de `getAvailability` (F03), com teste garantindo que as duas concordam. Como as transições de status são atômicas (F03 D3, F04 D1), essa leitura nunca vê estado intermediário.
*Alternativa:* contadores desnormalizados no `Event`. Rejeitada porque podem divergir e a consulta é barata para pequenos eventos.

### D2. Receita em centavos, formatada só na UI
`Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`. Os testes comparam centavos.

### D3. Autorização
`getEventDashboard(user, eventId)` começa com `getOwnedEvent` (F02 D4). `<Dashboard>` é um Server Component na página-hub (seção reservada na F02 D6).

### D4. Roteiro oficial
`scripts/official-flow.mjs` automatiza os passos 1–17 que dependem só de HTTP e banco (usa a API de parceiros, Playwright para as ações de UI e os atrasos padrão do gateway). Leva alguns minutos por causa dos 45 s de espera. A checagem do passo 18 (artefatos, PRs, integridade dos relatórios via `git log --follow`) é feita por `scripts/check-artifacts.mjs`. Os dois são documentados no README e no `AGENTS.md`. O roteiro manual continua sendo o aceite oficial.

## Risks / Trade-offs

- [O roteiro automatizado é lento e frágil a tempos] → ele fica fora dos gates (`npm run official-flow` separado), e os gates usam atrasos reduzidos.
- [Relatórios alterados depois do commit de criação] → `check-artifacts.mjs` falha se o `git log` de um relatório tiver mais de um commit.
