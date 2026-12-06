## 1. Painel

- [x] 1.1 Implementar `getEventDashboard` (D1, D3); verificar com testes de integração de cada indicador, incluindo evento cancelado com vagas 0 e concordância com `getAvailability`
- [x] 1.2 Implementar `<Dashboard>` na página-hub com a receita formatada em BRL (D2); verificar por E2E que B não vê números pela URL direta (CX-11)
- [x] 1.3 Escrever E2E do cenário AC-07.2/CX-19 (uma compra da vitrine e duas da API, R$ 100, R$ 100 e R$ 150), seguido de check-in e repetição (CX-14); verificar 3/0/0/0/R$ 350/0 e depois 1 check-in com 3 confirmados
- [x] 1.4 Escrever E2E de AC-07.3/CX-13 (cancelamento com confirmado e pendente 0003); verificar 0/0/0/0/R$ 0/1 mantido 45 s após a compra lenta
- [x] 1.5 Estender o E2E de concorrência da F05 para conferir o painel (AC-07.4); verificar 5 confirmados e 0 vagas em até 10 s nas duas rodadas
- [x] 1.6 Escrever o teste de CX-12 (pendente ocupa vaga sem somar receita) e mapeá-lo no contrato

## 2. Fechamento da entrega

- [ ] 2.1 Implementar `scripts/official-flow.mjs` e `scripts/check-artifacts.mjs` (D4); verificar que os dois passam na main
- [ ] 2.2 Completar o README: pré-requisitos, comandos, endereços, credenciais, chave de parceiro, mapa do PRD e dos artefatos, links dos PRs paralelos e justificativas de stack, concorrência, gateway assíncrono e isolamento do avaliador; verificar com `check-artifacts.mjs`
- [ ] 2.3 Escrever `docs/contracts/F07.md` mapeando AC-07.1 a AC-07.4, CX-11 a CX-14 e CX-19; verificar que todos estão mapeados
- [ ] 2.4 Executar os 18 passos do roteiro oficial em clone limpo da main e registrar a evidência; verificar que todos passam e que `docs/tracking.md` mostra F01 a F07 concluídas com relatórios existentes
