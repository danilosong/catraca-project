## Why

Com o ambiente e os papéis da F01 prontos, o organizador ainda não consegue criar nada para vender. F02 (wave 2 do PRD) entrega o cadastro de eventos, a publicação, a página de gestão com autorização por proprietário e a vitrine pública. F03 a F07 dependem dela para preço, lotação, visibilidade e a URL de gestão.

## What Changes

- Cadastro e edição de eventos pelo organizador, validando nome, início no futuro, local, lotação inteira ≥ 1 e preço em reais > 0 (AC-02.1 / R01).
- Ciclo de publicação: todo evento nasce em rascunho e pode ser publicado (AC-02.2 / R02). O estado `cancelado` já existe no modelo, mas só a F04 tem uma ação que o produz.
- Lista de gestão com os eventos do organizador e uma URL própria por evento (`/gestao/eventos/{id}`), que é o ponto de acesso para editar e publicar e, mais tarde, para cancelar, fazer check-in e ver o painel (AC-02.3 / R04, R13).
- Autorização por proprietário: outro organizador, participante ou visitante não vê nome, números nem ingressos do evento, nem pela lista nem pela URL direta (CX-01).
- Vitrine pública sem login, com eventos publicados e não cancelados. Também entra uma página de detalhe com a área de compra reservada para a F03.
- Serviço de domínio `events` com consultas reutilizáveis (`listEventsForSale`, `getEventForSale`, `getOwnedEvent`), consumidas por F03, F04 e F05.

## Capabilities

### New Capabilities
- `eventos`: cadastro, validação, edição, estados (rascunho, publicado, cancelado), gestão e autorização por proprietário.
- `vitrine`: listagem pública e detalhe de eventos à venda.

### Modified Capabilities
<!-- Nenhuma. As capacidades de F01 não mudam. -->

## Impact

- **Modelo**: `Event` (organizerId, name, startsAt, venue, capacity, priceCents, status, publishedAt, cancelledAt).
- **Páginas**: `/` (vitrine), `/eventos/{id}`, `/gestao`, `/gestao/eventos/novo`, `/gestao/eventos/{id}`, `/gestao/eventos/{id}/editar`.
- **Contrato com features seguintes**: o enum `EventStatus` e os serviços do módulo `src/server/events` são o ponto de extensão acordado para a wave 4.
- **Depende de**: F01 (`requireRole`, sessão).
