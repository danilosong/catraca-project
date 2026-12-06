## Why

Com eventos publicados na vitrine (F02), falta o núcleo do negócio: vender ingressos sem passar da lotação e processar o pagamento de forma assíncrona. F03 (wave 3) define a compra compartilhada entre vitrine e API, a contagem de vagas e as transições de status. F04, F05, F06 e F07 dependem disso.

## What Changes

- Compra pela vitrine por participante autenticado: um ingresso por solicitação, cartão de 16 dígitos validado antes de criar o ingresso, que nasce **pendente** e ocupa uma vaga (AC-03.1).
- Vagas: ocupação = pendentes + confirmados. Disponibilidade = lotação − ocupação, ou zero se o evento estiver cancelado. A ocupação nunca passa da lotação, nem com compras concorrentes (AC-03.2 / R07).
- "Ingressos esgotados" na vitrine, tanto na ação de compra quanto na resposta à tentativa (AC-03.2).
- Gateway simulado assíncrono que segue a tabela da seção 5 do PRD: aprovação confirma o ingresso, recusa libera a vaga (AC-03.3).
- Código único por ingresso e página "Meus ingressos" com evento, status e código das compras da própria conta (AC-03.4, CX-02).
- Preço da compra guardado no ingresso. A edição do evento rejeita lotação menor que a ocupação (AC-03.5, CX-03, CX-15).
- Serviço de compra e consulta compartilhado (`purchaseTicket`, `getTicket`, `getAvailability`), documentado no handoff antes da wave 4.

## Capabilities

### New Capabilities
- `ingressos`: compra, reserva de vagas com concorrência, código, consulta e "Meus ingressos".
- `pagamento-simulado`: gateway simulado com prazos e resultados por final de cartão, e transições de status.

### Modified Capabilities
- `eventos`: a edição passa a rejeitar lotação menor que a ocupação (requisito novo adicionado à capacidade criada na F02).

## Impact

- **Modelos**: `Ticket`, `PaymentJob` e enums `TicketStatus` e `SalesChannel`.
- **Processo novo**: worker do gateway (`npm run worker`), iniciado e encerrado por `up`/`down`.
- **Páginas**: área de compra em `/eventos/[id]` e `/meus-ingressos`.
- **Contrato para a wave 4**: `src/server/tickets` e `docs/handoff/F03.md`.
