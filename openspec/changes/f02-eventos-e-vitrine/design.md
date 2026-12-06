## Context

Construída sobre a F01: sessão, `requireRole` e área `/gestao` protegida. Requisitos em `specs/eventos` e `specs/vitrine`. Os serviços desta feature são consumidos por F03, F04 e F05. Na wave 4, F04 e F05 rodam em paralelo, então o estado do evento e as consultas de "à venda" precisam estar definidos aqui.

## Goals / Non-Goals

**Goals:**
- Um módulo de domínio `src/server/events` como único ponto de leitura e escrita de eventos.
- Uma checagem de propriedade reaproveitável em todas as páginas e ações da gestão.

**Non-Goals:**
- Compra, vagas e exibição de "Ingressos esgotados" (F03).
- Ação de cancelar (F04). O estado `CANCELLED` existe, mas nenhuma UI o produz.

## Decisions

### D1. Modelo `Event`
```
enum EventStatus { DRAFT PUBLISHED CANCELLED }
Event { id cuid, organizerId -> User, name, startsAt timestamptz, venue, capacity int,
        priceCents int, status EventStatus default DRAFT, publishedAt?, cancelledAt?, createdAt, updatedAt }
index (status, startsAt), index (organizerId)
```
`CANCELLED` entra já nesta migração para que F04 e F05 não editem o enum em paralelo. Preço é guardado em centavos inteiros, o mesmo formato de `priceCents` da API de parceiros.

### D2. Fuso horário
O formulário recebe data e hora locais e as interpreta em `America/Sao_Paulo` (configurável por `APP_TIMEZONE`). O banco guarda UTC (`timestamptz`) e a exibição usa o mesmo fuso. A regra "início no futuro" compara com `now()` do servidor em UTC. O PRD deixa essa escolha para a spec.

### D3. Validação com zod compartilhada
O schema `eventInputSchema` é usado pelas Server Actions de criar e editar. O preço chega como texto em reais (`"100"`, `"100,50"`), é convertido para centavos sem usar ponto flutuante e é rejeitado se tiver mais de 2 casas. A F03 estende a validação de edição com a regra de lotação ≥ ocupação, por meio de um hook `assertCapacityChange(eventId, newCapacity)` que nesta feature não faz nada e é preenchido pela F03.

### D4. Propriedade = "não encontrado"
`getOwnedEvent(eventId, user)` executa `findFirst({ where: { id, organizerId: user.id } })` e chama `notFound()` quando o resultado é nulo. Assim, o evento de outro organizador fica indistinguível de um inexistente e nada vaza. Toda página em `/gestao/eventos/[id]/**` e toda Server Action recebem o evento por essa função. Antes dela, `requireRole('ORGANIZER')` (F01) trata participante e visitante.
*Alternativa:* 403 para outro organizador. Rejeitada porque confirmaria que o ID existe.

### D5. Serviços expostos (contrato para F03–F05)
```
listEventsForSale(): Event[]                 // status = PUBLISHED, ordenado por startsAt
getEventForSale(id): Event | null            // idem, por id
getOwnedEvent(id, user): Event               // D4
listOwnedEvents(user): Event[]
createEvent(user, input) / updateEvent(user, id, input) / publishEvent(user, id)
```
A F04 muda o estado só para `CANCELLED`, e como as consultas "for sale" filtram por `PUBLISHED`, a F05 enxerga o cancelamento sem nenhuma mudança de código.

### D6. Gestão como página-hub
`/gestao/eventos/[id]` mostra os dados e uma seção por feature (`<EventActions>`, e `<CheckInPanel>` e `<Dashboard>` entram nas features futuras), o que reduz os conflitos de merge.

## Risks / Trade-offs

- [Um organizador edita um evento publicado e altera o preço] → permitido pelo PRD. A F03 garante que os ingressos guardam o preço da compra.
- [Testes ficam frágeis por causa do fuso] → os testes usam datas relativas (`now + 30 dias`) e o fuso é fixado no ambiente de teste.
