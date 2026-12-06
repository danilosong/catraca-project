## 1. Preparação da wave paralela

- [ ] 1.1 Criar a branch `feat/f05-api-de-parceiros` em worktree própria a partir do mesmo commit base da F04 e fazer o primeiro commit antes do último commit do PR da F04; verificar pelo histórico dos dois PRs
- [x] 1.2 Revisar `docs/handoff/F03.md` e a fronteira de arquivos (D5); verificar que nenhuma tarefa toca em `src/server/events`

## 2. Autenticação e infraestrutura

- [x] 2.1 Implementar `withPartnerAuth` (D1) e o `partnerErrorMap`; verificar com teste de integração que as três rotas retornam `401 unauthorized` sem chave e com chave inválida, inclusive com corpo inválido

## 3. Rotas

- [x] 3.1 Implementar `GET /api/partner/events` (D3); verificar por teste de contrato as chaves exatas, os tipos, o rascunho excluído e `priceCents`/`availableSeats` corretos (CX-06)
- [x] 3.2 Implementar `POST /api/partner/events/{eventId}/purchases` (D2); verificar por teste de contrato `202` pendente, `422` (JSON inválido, campo ausente, e-mail malformado, `cardNumber: "123"`), `404` (inexistente, rascunho), `409`, a prioridade 422 > 404 > 409 e a ausência de `userId`
- [x] 3.3 Implementar `GET /api/partner/tickets/{ticketId}`; verificar `200` com ingresso da vitrine e da API, `checkedIn` booleano e `404 ticket_not_found`

## 4. Integração entre canais e concorrência

- [x] 4.1 Escrever E2E de CX-07: evento com 1 vaga, compra pela API com final 0004 esgota a vitrine e, após a recusa, `declined` e a vaga volta nos dois canais
- [x] 4.2 Implementar `scripts/partner-load.mjs` e o E2E de duas rodadas (D4); verificar exatamente 5×202 e 25×409 por rodada e 5 confirmados com 0 vagas em até 10 s
- [ ] 4.3 Escrever `tests/e2e/cx17.spec.ts` (pendente até a F04 estar na base) e ativá-lo após os dois merges; verificar que passa na main

## 5. Contrato e integração

- [x] 5.1 Escrever `docs/contracts/F05.md` mapeando AC-05.1 a AC-05.3, CX-06, CX-07 e CX-17 (marcado como pós-merge); verificar que todos estão mapeados
- [ ] 5.2 Documentar no README as rotas, a chave de teste e o uso de `partner-load.mjs`, abrir o PR, registrar o link e atualizar `docs/tracking.md`; verificar `npm run gates` com código 0
