## Why

O organizador precisa acompanhar vendas e operação de cada evento em um só lugar. F07 (wave 6) consolida os efeitos de todas as features anteriores (vendas dos dois canais, preço histórico, cancelamento e check-in) em seis indicadores, e fecha o MVP com a validação integrada na main.

## What Changes

- Painel na página de gestão de cada evento, visível só ao proprietário, com os seis indicadores da seção 5 do PRD: confirmados, pendentes, check-ins, vagas disponíveis, receita e estornados (AC-07.1, CX-11).
- Receita calculada pelo preço registrado em cada ingresso confirmado, somando vitrine e API (AC-07.2, CX-12, CX-19).
- Valores corretos após o cancelamento e respostas tardias do gateway (AC-07.3, CX-13) e após check-in (CX-14).
- Consistência com a bateria de concorrência: 5 confirmados e 0 vagas em até 10 s (AC-07.4).
- Validação final: os 18 passos do roteiro oficial executados em clone limpo da main e o fechamento de README, tracking, contratos e links dos PRs.

## Capabilities

### New Capabilities
- `painel-do-evento`: indicadores de vendas e operação por evento, com autorização por proprietário.

### Modified Capabilities
<!-- Nenhuma. -->

## Impact

- **Código**: `getEventDashboard` em `src/server/dashboard`, seção `<Dashboard>` na página-hub, script `scripts/official-flow.mjs` para os passos automatizáveis do roteiro.
- **Dados**: consulta agregada sobre `Ticket` e `Event`. Sem migração.
- **Depende de**: F02, F03, F04, F05 e F06 integradas na main.
