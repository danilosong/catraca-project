## Why

Com os estados finais de evento e ingresso definidos (F03, F04) e ingressos vindos dos dois canais (F05), o organizador precisa validar a entrada no dia do evento. F06 (wave 5) registra a entrada uma única vez, com mensagens exatas e uma ordem de verificação fixa (seção 5 do PRD).

## What Changes

- Campo de check-in na página de gestão do próprio evento: o organizador informa um código e recebe a mensagem da primeira condição verdadeira da tabela do PRD (AC-06.1, CX-08, CX-09).
- Registro único de entrada como atributo separado do status: o ingresso confirmado continua confirmado e só ganha `checkedIn` (AC-06.2).
- Evento cancelado nunca libera entrada. A UI substitui o campo por "Evento cancelado" (AC-06.3, CX-10).
- Vale para ingressos da vitrine e da API, e a consulta do parceiro passa a mostrar `checkedIn: true` (CX-18).

## Capabilities

### New Capabilities
- `check-in`: validação do código, ordem de verificação, mensagens e registro único de entrada.

### Modified Capabilities
<!-- Nenhuma. `checkedIn` na API já é derivado de `checkedInAt` (F03/F05). -->

## Impact

- **Código**: `checkInTicket` em `src/server/checkin`, seção `<CheckInPanel>` na página-hub de gestão.
- **Dados**: usa `Ticket.checkedInAt`, que já existe (F03). Sem migração.
- **Depende de**: F02 (gestão e autorização), F03 (ingresso por código e lock), F04 (estado cancelado), F05 (ingressos da API para CX-18).
