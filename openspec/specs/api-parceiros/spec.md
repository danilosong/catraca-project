# api-parceiros Specification

## Purpose
Expõe a parceiros autenticados por chave um contrato HTTP fixo para listar eventos à venda, comprar ingressos e consultar ingressos de qualquer canal, compartilhando lotação e ciclo de vida com a vitrine (PRD F05: AC-05.1, AC-05.2, AC-05.3, CX-06, CX-07, CX-17; seção 6).

## Requirements

### Requirement: Autenticação por chave
Todas as rotas sob `/api/partner` SHALL exigir o cabeçalho `X-Api-Key` com uma chave de parceiro ativa. Chave ausente ou inválida MUST retornar `401` com corpo `{"error":"unauthorized"}` antes de qualquer outra validação. Todos os erros usam o formato `{"error":"<código>"}`.

#### Scenario: Chave ausente
- **WHEN** qualquer uma das três rotas é chamada sem `X-Api-Key`
- **THEN** a resposta é `401` com `{"error":"unauthorized"}`

#### Scenario: Chave inválida com corpo inválido
- **WHEN** a compra é enviada com chave inválida e `cardNumber: "123"`
- **THEN** a resposta é `401 unauthorized`, não `422`

### Requirement: Listagem de eventos à venda
`GET /api/partner/events` SHALL retornar `200` com um array de objetos `{ id, name, startsAt, priceCents, availableSeats }` contendo apenas eventos publicados, não cancelados e cujo início ainda não chegou (mesma regra da vitrine). `id` é string, `startsAt` é data e hora ISO 8601, e `priceCents` e `availableSeats` são inteiros com o saldo real de vagas de todos os canais.

#### Scenario: Rascunho excluído
- **WHEN** existe um evento em rascunho
- **THEN** ele não aparece na listagem

#### Scenario: Evento publicado com dados cadastrados
- **WHEN** o evento E1 de lotação 2 e preço R$ 100 é publicado
- **THEN** a listagem inclui E1 com o ID, nome e início cadastrados, `priceCents: 10000` e `availableSeats: 2`

#### Scenario: Evento cancelado
- **WHEN** um evento listado é cancelado
- **THEN** ele deixa de aparecer na listagem

### Requirement: Compra pela API
`POST /api/partner/events/{eventId}/purchases` com JSON `{ buyerEmail, cardNumber }` SHALL criar um ingresso pendente que ocupa uma vaga compartilhada com a vitrine e SHALL retornar `202` com `{ ticketId, code, status: "pending" }`. O ingresso MUST NOT ser vinculado a conta de participante. Depois da chave, as validações MUST seguir esta ordem: (1) corpo não JSON, campo ausente, e-mail malformado ou cartão sem exatamente 16 dígitos → `422 invalid_request`; (2) evento inexistente, em rascunho ou cancelado → `404 event_not_available`; (3) evento sem vaga → `409 sold_out`.

#### Scenario: Compra aceita
- **WHEN** a compra é enviada para E1 com vaga, e-mail válido e `4000000000000004`
- **THEN** a resposta é `202` com `ticketId`, `code` e `status: "pending"`, e a disponibilidade de E1 diminui em 1 nos dois canais

#### Scenario: Cartão inválido
- **WHEN** a compra é enviada com `cardNumber: "123"`
- **THEN** a resposta é `422` com `{"error":"invalid_request"}`

#### Scenario: Prioridade 422 sobre 404
- **WHEN** a compra tem cartão inválido e um `eventId` inexistente
- **THEN** a resposta é `422 invalid_request`

#### Scenario: Evento indisponível
- **WHEN** a compra é enviada para evento inexistente, em rascunho ou cancelado com corpo válido
- **THEN** a resposta é `404` com `{"error":"event_not_available"}`

#### Scenario: Esgotado
- **WHEN** a compra é enviada para evento publicado sem vagas com corpo válido
- **THEN** a resposta é `409` com `{"error":"sold_out"}` e a vitrine também mostra "Ingressos esgotados"

### Requirement: Consulta de ingresso
`GET /api/partner/tickets/{ticketId}` SHALL retornar `200` com `{ ticketId, code, eventId, status, checkedIn }` para ingressos de qualquer canal, com `status` em `pending`, `confirmed`, `declined`, `cancelled` ou `refunded` e `checkedIn` booleano. Ingresso inexistente MUST retornar `404 ticket_not_found`.

#### Scenario: Ingresso recusado libera vaga
- **WHEN** um ingresso comprado com final 0004 é consultado 45 segundos após a compra
- **THEN** o status é `declined` e a vaga voltou a estar disponível na vitrine e na API

#### Scenario: Ingresso da vitrine
- **WHEN** o parceiro consulta o ID de um ingresso comprado na vitrine
- **THEN** recebe `200` com os dados do ingresso

#### Scenario: Ingresso inexistente
- **WHEN** o parceiro consulta um ID inexistente
- **THEN** a resposta é `404` com `{"error":"ticket_not_found"}`

### Requirement: Concorrência na API
Compras simultâneas pela API MUST respeitar a lotação exatamente. Em duas rodadas de 30 compras simultâneas, cada uma num evento novo de lotação 5 com cartão final 0001, cada rodada SHALL produzir exatamente 5 respostas `202` e 25 respostas `409 sold_out`, e em até 10 segundos os cinco ingressos aceitos SHALL estar confirmados com zero vagas disponíveis.

#### Scenario: Rodada de 30 compras
- **WHEN** 30 compras simultâneas com final 0001 são enviadas a um evento novo de lotação 5
- **THEN** há exatamente 5 respostas `202` e 25 `409` com `sold_out`, e em até 10 s os 5 ingressos estão `confirmed` e `availableSeats` é 0

### Requirement: Efeito do cancelamento na API
Depois da integração com o cancelamento de eventos, a API SHALL refletir o cancelamento: o evento sai da listagem, novas compras recebem `404 event_not_available` e as consultas mostram `refunded` para confirmados e `cancelled` para pendentes, inclusive após respostas tardias do gateway.

#### Scenario: Cancelamento com duas compras da API
- **WHEN** um evento com uma compra da API confirmada e outra pendente (final 0003) é cancelado
- **THEN** a listagem não mostra o evento, nova compra retorna `404 event_not_available` e as consultas retornam `refunded` e `cancelled`, mantidas 45 segundos após a compra lenta
