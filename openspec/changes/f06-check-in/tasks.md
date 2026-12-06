## 1. Domínio

- [ ] 1.1 Implementar `CHECKIN_MESSAGES` e `decideCheckIn` (D1, D2); verificar com testes unitários cobrindo cada uma das 5 condições e a prioridade entre elas (por exemplo, recusado + cancelado → "Evento cancelado")
- [ ] 1.2 Implementar `checkInTicket` com normalização, lock e `UPDATE` condicional; verificar com testes de integração: registro único, status confirmado preservado e duas chamadas simultâneas resultando em uma liberação e um "já utilizado"
- [ ] 1.3 Verificar com teste de integração que B (não proprietário) recebe "não encontrado" ao chamar `checkInTicket` e que nada é registrado

## 2. Interface

- [ ] 2.1 Implementar `<CheckInPanel>` na página-hub (D3), com substituição por "Evento cancelado"; verificar por E2E a sequência C1, C1, C2, `ZZZZZZZZ` do passo 10 do roteiro (CX-09)
- [ ] 2.2 Escrever E2E de CX-08 (B não acessa nem registra), CX-10 (evento cancelado mostra "Evento cancelado") e código de E2E de outro organizador resultando em inválido
- [ ] 2.3 Escrever E2E de CX-18: ingresso da API confirmado, check-in liberado e consulta do parceiro com `confirmed` e `checkedIn: true`

## 3. Contrato e tracking

- [ ] 3.1 Escrever `docs/contracts/F06.md` mapeando AC-06.1 a AC-06.3, CX-08, CX-09, CX-10 e CX-18; verificar que todos estão mapeados
- [ ] 3.2 Atualizar `docs/tracking.md` e o README; verificar `npm run gates` com código 0
