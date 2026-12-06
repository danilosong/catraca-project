## 1. Preparação da wave paralela

- [x] 1.1 Criar a branch `feat/f04-cancelamento` em worktree própria a partir do commit base pós-F03 (o mesmo da F05) e fazer o primeiro commit antes do último commit do PR da F05; verificar pelos timestamps de commit dos dois PRs
- [x] 1.2 Revisar `docs/handoff/F03.md` e a fronteira de arquivos (D4); verificar que nenhuma tarefa abaixo toca em `src/server/partner` ou `app/api/partner`

## 2. Domínio

- [x] 2.1 Implementar `cancelEvent` (D1) com `withEventLock`; verificar com teste de integração: confirmado vira estornado (inclusive com check-in), pendente vira cancelado, recusado não muda e disponibilidade fica 0
- [x] 2.2 Bloquear `updateEvent`, `publishEvent` e `purchaseTicket` para eventos cancelados (D3); verificar com testes de integração de cada operação
- [x] 2.3 Escrever testes de corrida (D2): resposta tardia de aprovação e de recusa após o cancelamento e aprovação concorrente com o cancelamento em laço (50 iterações); verificar que nenhum ingresso termina confirmado e que as vagas continuam 0

## 3. Interface de gestão

- [x] 3.1 Adicionar o botão "Cancelar evento" com confirmação na página-hub, só para evento publicado; verificar por E2E que o proprietário cancela e que B recebe "não encontrado" (CX-04)
- [x] 3.2 Exibir o evento cancelado em modo consulta, sem editar, publicar ou cancelar; verificar por E2E que ele continua na lista de gestão de A e fora da vitrine (CX-16)
- [x] 3.3 Escrever E2E de CX-05: compra confirmada e pendente (0003), cancelamento, estornado e cancelado em "Meus ingressos" em até 10 s e ainda cancelado após 45 s da compra lenta

## 4. Contrato e integração

- [x] 4.1 Escrever `docs/contracts/F04.md` mapeando AC-04.1 a AC-04.3, CX-04, CX-05 e CX-16, e registrando CX-17 como verificação pós-merge junto da F05; verificar que todos estão mapeados
- [ ] 4.2 Abrir o PR de `feat/f04-cancelamento`, registrar o link no README e atualizar `docs/tracking.md`; verificar `npm run gates` com código 0 na branch
