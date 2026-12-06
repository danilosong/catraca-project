## 1. Modelo e serviço de compra

- [x] 1.1 Adicionar `Ticket`, `PaymentJob` e os enums (D1) com migração; verificar a migração em banco limpo
- [x] 1.2 Implementar o gerador de código (D4) com retry; verificar com teste unitário de alfabeto e tamanho e teste de integração de unicidade
- [x] 1.3 Implementar `withEventLock` e `purchaseTicket` (D2, D5) com a ordem de erros cartão → evento → vaga; verificar com testes de integração: cartão de 15 dígitos não cria ingresso, rascunho é rejeitado e compra aceita fica pendente com preço vigente
- [x] 1.4 Implementar `getAvailability`, `getTicket` e `listUserTickets`; verificar que o pendente ocupa vaga e o cancelado retorna 0
- [x] 1.5 Escrever teste de concorrência com 30 `purchaseTicket` paralelos em evento de lotação 5; verificar exatamente 5 sucessos e 25 `SoldOutError`, repetindo 2 rodadas

## 2. Gateway simulado

- [x] 2.1 Implementar a regra do simulador (final do cartão → resultado e faixa de prazo) e `GATEWAY_DELAY_SCALE`; verificar com testes unitários de todos os finais e faixas
- [x] 2.2 Implementar `scripts/worker.mjs` (D3) com transição condicional; verificar com testes de integração: aprovação, recusa liberando vaga, resposta tardia sem efeito e job processado uma única vez após reinício
- [x] 2.3 Integrar o worker a `up`, `down` e `/api/health` (heartbeat); verificar que `down` encerra o worker e que o health reporta o estado

## 3. Interface

- [ ] 3.1 Implementar a área de compra em `/eventos/[id]` com "Ingressos esgotados" na ação e na resposta (D6); verificar por E2E com evento de lotação 1
- [ ] 3.2 Implementar `/meus-ingressos` com evento, status em português e código; verificar por E2E que o final 0001 aparece pendente e, recarregando, confirmado em até 5 s com atrasos padrão
- [ ] 3.3 Verificar por E2E o isolamento entre dois participantes (CX-02) e a compra após publicação usando o preço vigente (CX-03)

## 4. Regra de lotação na edição

- [ ] 4.1 Implementar `assertCapacityChange` usando `withEventLock`; verificar por E2E que reduzir abaixo da ocupação é rejeitado e aumentar é aceito (AC-03.5, CX-15)
- [ ] 4.2 Verificar que o preço do ingresso não muda após a edição do preço do evento

## 5. Contrato e handoff

- [ ] 5.1 Escrever `docs/handoff/F03.md` com os serviços de D5, os erros, `withEventLock` e a fila de pagamento, como contrato da wave 4; verificar que as assinaturas conferem com o código
- [ ] 5.2 Escrever `docs/contracts/F03.md` mapeando AC-03.1 a AC-03.5, CX-02, CX-03 e CX-15; verificar que todos estão mapeados
- [ ] 5.3 Atualizar o README com a justificativa do controle de concorrência e do gateway assíncrono e atualizar `docs/tracking.md`; verificar `npm run gates` com código 0
