## Context

Construída sobre F01 (sessão do participante) e F02 (`Event`, `getEventForSale`, hook `assertCapacityChange`). Requisitos nas specs `ingressos`, `pagamento-simulado` e `eventos`. Esta é a principal decisão técnica do MVP: o controle de concorrência (R03, R05, R07) e o gateway assíncrono, que o README precisa justificar. Os serviços daqui são o contrato da wave 4.

## Goals / Non-Goals

**Goals:**
- Nunca vender além da lotação, provado por teste com 30 compras simultâneas.
- Um único serviço de compra para os dois canais, já preparado para a F05.
- Pagamentos assíncronos persistidos, que sobrevivem a reinício.

**Non-Goals:**
- Rotas HTTP de parceiros (F05) e cancelamento (F04). Esta feature só deixa os pontos de extensão.

## Decisions

### D1. Modelo
```
enum TicketStatus { PENDING CONFIRMED DECLINED CANCELLED REFUNDED }
enum SalesChannel { STOREFRONT PARTNER_API }
Ticket { id cuid, code char(8) unique, eventId -> Event, channel, userId? -> User,
         buyerEmail, priceCents, status default PENDING, checkedInAt?, createdAt, updatedAt }
PaymentJob { id cuid, ticketId unique -> Ticket, cardLast4, outcome (APPROVE|DECLINE),
             dueAt timestamptz, processedAt?, attempts int }
index Ticket(eventId, status), index Ticket(userId), index PaymentJob(processedAt, dueAt)
```
`userId` só é preenchido no canal STOREFRONT, para que compras da API não apareçam em "Meus ingressos". O número completo do cartão nunca é guardado: o resultado e o prazo são decididos no momento da compra e gravados no job. `checkedInAt` já existe aqui para a F06 e não altera o status.

### D2. Concorrência: lock de linha no evento + contagem derivada
`purchaseTicket` roda em uma transação: `SELECT … FROM "Event" WHERE id = $1 FOR UPDATE` → valida `status = PUBLISHED` → `COUNT(*) WHERE status IN (PENDING, CONFIRMED)` → se `count >= capacity` → `SoldOutError` → senão, faz o `INSERT` do Ticket e do PaymentJob. Toda escrita que mexe em vagas segue o mesmo padrão: edição de lotação (via `assertCapacityChange`), recusa e cancelamento (F04) pegam o lock do evento primeiro. A ocupação é sempre derivada, sem contador separado que possa divergir.
*Alternativas:* contador atômico com `UPDATE … WHERE occupied < capacity` (mais rápido, mas precisa ser mantido em sincronia em cada transição); isolamento SERIALIZABLE com retry (mais complexo e gera falhas que precisam ser tratadas). Para eventos pequenos, o lock por evento tem contenção desprezível.

### D3. Gateway assíncrono: fila em tabela + worker com `SKIP LOCKED`
`scripts/worker.mjs` (`npm run worker`), iniciado e parado por `up` e `down` com PID em `.run/worker.pid`, faz polling a cada 250 ms: `SELECT … FROM "PaymentJob" WHERE processedAt IS NULL AND dueAt <= now() ORDER BY dueAt LIMIT 20 FOR UPDATE SKIP LOCKED`. Para cada job, numa transação: lock do evento → `UPDATE "Ticket" SET status = $novo WHERE id = $1 AND status = 'PENDING'` (condicional: resposta tardia vira no-op) → marca `processedAt`. O prazo é sorteado na compra dentro da faixa da tabela (2–5 s ou 30–40 s) e multiplicado por `GATEWAY_DELAY_SCALE` (padrão 1; nos testes, 0.01).
*Alternativas:* `setTimeout` em memória (perde jobs no reinício); BullMQ/Redis (mais um container sem ganho no MVP). O polling de 250 ms cabe na janela de 2–5 s.

### D4. Código do ingresso
8 caracteres do alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (sem caracteres ambíguos), gerados com `crypto.randomInt`, com retry em violação de unicidade. O código `ZZZZZZZZ`, usado como inválido no passo 10 do roteiro, fica reservado: o gerador nunca o produz.

### D5. Serviços expostos (handoff para a wave 4)
```
purchaseTicket({ eventId, channel, userId?, buyerEmail, cardNumber })
  -> { ticketId, code, status: 'pending' }
  throws InvalidCardError | EventNotAvailableError | SoldOutError
getTicket(ticketId) -> { ticketId, code, eventId, status, checkedIn } | null
getAvailability(eventId) -> { capacity, occupied, available }   // 0 se CANCELLED
listUserTickets(userId)
withEventLock(eventId, fn)   // helper de transação + FOR UPDATE, reutilizado por F04 e F06
```
A ordem dos erros (cartão → evento → vaga) segue a ordem da API do PRD, então a F05 só traduz para HTTP. `docs/handoff/F03.md` registra isso antes da wave 4.

### D6. UI de compra
O formulário em `/eventos/[id]` faz uma Server Action. Em `SoldOutError`, renderiza "Ingressos esgotados". Em sucesso, redireciona para `/meus-ingressos`. "Meus ingressos" é renderizada no servidor e só se atualiza ao recarregar a página (o PRD não pede tempo real).

## Risks / Trade-offs

- [O lock por evento serializa compras do mesmo evento] → aceitável para pequenos eventos. 30 compras simultâneas terminam em milissegundos.
- [Pool de conexões esgotado por 30 requisições simultâneas] → `connection_limit` do Prisma ajustado (por exemplo, 20) e timeout de transação de 10 s, cobertos pelo teste de concorrência.
- [O worker parar sem ninguém perceber] → `/api/health` informa o último heartbeat do worker, e `up` espera o worker estar saudável.
- [Atrasos de teste mascararem bugs de tempo] → um teste E2E usa os atrasos padrão para o final 0001 (≤ 5 s).
