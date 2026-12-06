## Why

O organizador precisa poder cancelar um evento publicado com efeitos consistentes sobre vagas, vendas e ingressos já vendidos, inclusive quando o cancelamento disputa com respostas do gateway (R11). F04 é metade da wave 4 paralela obrigatória e é desenvolvida em branch e worktree próprias, ao mesmo tempo que a F05.

## What Changes

- Ação **Cancelar evento** na página de gestão, disponível só para o proprietário e só para evento publicado. É irreversível (AC-04.1, CX-04).
- Efeitos imediatos: o evento sai da vitrine e da API, a disponibilidade fica em zero, novas compras são bloqueadas e a edição e a republicação também (AC-04.1).
- Transições dos ingressos: confirmados viram **estornados** (inclusive os já utilizados), pendentes viram **cancelados** e recusados não mudam. Tudo em até 10 s (AC-04.2).
- Respostas tardias do gateway não alteram ingressos cancelados ou estornados, e corridas entre pagamento e cancelamento terminam no estado das regras de cancelamento (AC-04.3, CX-05).
- Evento cancelado continua acessível ao proprietário na gestão, só para consulta (CX-16).
- Verificação de CX-17 (efeito do cancelamento na API) depois do merge da F05.

## Capabilities

### New Capabilities
- `cancelamento-de-evento`: ação de cancelar, efeitos em vagas, vitrine e ingressos, e tratamento de corrida com o gateway.

### Modified Capabilities
<!-- Nenhuma. Os efeitos na vitrine e nas vagas já decorrem do estado CANCELLED definido em F02 e F03. -->

## Impact

- **Código**: `cancelEvent` em `src/server/events`, ação na página-hub de gestão e bloqueios de edição e publicação para `CANCELLED`.
- **Pontos de extensão acordados para a wave 4**: só escreve `Event.status`, `Event.cancelledAt` e `Ticket.status`, sempre via `withEventLock` (F03). Não toca em `src/server/partner` nem em `app/api/partner` (área da F05).
- **Depende de**: F02 (autorização, estado), F03 (`withEventLock`, transição condicional, fila de pagamento).
