## 1. Modelo e domínio

- [ ] 1.1 Adicionar enum `EventStatus` e modelo `Event` (D1) com migração; verificar com `prisma migrate deploy` em banco limpo e após a migração da F01
- [ ] 1.2 Implementar `eventInputSchema` (D3) com conversão de reais para centavos; verificar com testes unitários: início passado, lotação 0 e fracionária, preço 0, negativo e com 3 casas, e `"100,50"` → 10050
- [ ] 1.3 Implementar os serviços de `src/server/events` (D5), incluindo `getOwnedEvent` com `notFound()`; verificar com testes de integração de propriedade (A acessa, B recebe not found) e de filtro "à venda"
- [ ] 1.4 Criar o hook `assertCapacityChange` sem efeito, documentado para a F03; verificar que o typecheck passa

## 2. Gestão

- [ ] 2.1 Criar a lista `/gestao` com os eventos do organizador e o estado de cada um; verificar por E2E que A não vê eventos de B
- [ ] 2.2 Criar `/gestao/eventos/novo` com formulário e Server Action de criação; verificar por E2E que a criação válida resulta em rascunho e que início ontem é rejeitado
- [ ] 2.3 Criar a página-hub `/gestao/eventos/[id]` com dados e ações por estado (D6); verificar que o rascunho mostra editar e publicar
- [ ] 2.4 Criar a edição `/gestao/eventos/[id]/editar` e a ação de publicar; verificar por E2E a edição válida, a inválida e a publicação
- [ ] 2.5 Bloquear acesso de não proprietário em páginas e ações; verificar com E2E de CX-01 (B, participante e visitante pela URL direta, sem dados exibidos) e com teste de integração da ação de B sobre o evento de A

## 3. Vitrine

- [ ] 3.1 Criar a vitrine `/` com eventos à venda ordenados por início; verificar que o rascunho não aparece e o publicado aparece
- [ ] 3.2 Criar o detalhe público `/eventos/[id]` com a área de compra reservada; verificar 404 para rascunho e para ID inexistente

## 4. Contrato, tracking e handoff

- [ ] 4.1 Escrever `docs/contracts/F02.md` mapeando AC-02.1, AC-02.2, AC-02.3 e CX-01 a testes ou passos verificáveis; verificar que todos os critérios estão mapeados
- [ ] 4.2 Documentar em `docs/handoff/F02.md` os serviços de D5 e o hook `assertCapacityChange` para a F03; verificar que os nomes correspondem ao código
- [ ] 4.3 Atualizar `docs/tracking.md` (F02) e o mapa no `AGENTS.md`/README; verificar `npm run gates` com código 0
