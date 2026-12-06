# cancelamento-de-evento Specification

## Purpose
Permite ao organizador proprietário cancelar de forma irreversível um evento publicado e garante efeitos consistentes sobre disponibilidade, vendas e ingressos de todos os canais, inclusive com respostas do gateway que chegam depois (PRD F04: AC-04.1, AC-04.2, AC-04.3, CX-04, CX-05, CX-16, CX-17).

## Requirements

### Requirement: Cancelamento pelo proprietário
Somente o organizador proprietário SHALL poder cancelar, pela página de gestão, um evento no estado publicado. O cancelamento MUST ser irreversível. Tentativas de outros usuários MUST ser rejeitadas sem alterar o evento.

#### Scenario: Proprietário cancela evento publicado
- **WHEN** o organizador A confirma o cancelamento de seu evento publicado
- **THEN** o evento passa ao estado cancelado e a gestão exibe que ele está cancelado

#### Scenario: Outro organizador tenta cancelar
- **WHEN** o organizador B envia a ação de cancelar para o evento de A
- **THEN** a ação é rejeitada como evento não encontrado e o evento continua publicado

#### Scenario: Cancelar rascunho
- **WHEN** o proprietário tenta cancelar um evento em rascunho
- **THEN** a ação não está disponível e, se enviada diretamente, é rejeitada

### Requirement: Efeitos imediatos do cancelamento
A partir do cancelamento, o evento SHALL deixar de aparecer na vitrine e na listagem da API de parceiros, ter zero vagas disponíveis e rejeitar novas compras em qualquer canal. A gestão MUST impedir edição e republicação. O evento cancelado SHALL continuar visível ao proprietário na lista e na URL de gestão, para consulta.

#### Scenario: Evento some dos canais de venda
- **WHEN** um evento é cancelado
- **THEN** ele não aparece na vitrine nem em `GET /api/partner/events`, e sua disponibilidade é 0

#### Scenario: Compra após cancelamento
- **WHEN** alguém tenta comprar um ingresso do evento cancelado pela vitrine ou pela API
- **THEN** a compra é rejeitada (na API, `404 event_not_available`) e nenhum ingresso é criado

#### Scenario: Edição e republicação bloqueadas
- **WHEN** o proprietário tenta editar ou publicar o evento cancelado, pela interface ou por ação direta
- **THEN** a operação é rejeitada e o evento permanece cancelado e inalterado

#### Scenario: Consulta pelo proprietário
- **WHEN** o proprietário abre a URL de gestão do evento cancelado
- **THEN** vê os dados do evento e a indicação de cancelado, sem ações de edição ou publicação

### Requirement: Transição dos ingressos no cancelamento
Em até 10 segundos do cancelamento, todos os ingressos confirmados do evento SHALL passar a estornados (inclusive os que já fizeram check-in) e todos os pendentes SHALL passar a cancelados, em todos os canais. Ingressos recusados MUST manter o status.

#### Scenario: Confirmado e pendente
- **WHEN** um evento com um ingresso confirmado e um pendente (final 0003) é cancelado
- **THEN** em até 10 segundos o confirmado está estornado e o pendente está cancelado, visíveis em "Meus ingressos" e na consulta da API

#### Scenario: Recusado mantém status
- **WHEN** um evento com um ingresso recusado é cancelado
- **THEN** o ingresso continua recusado

### Requirement: Cancelamento prevalece sobre o gateway
Uma resposta do gateway que chega depois do cancelamento MUST NOT alterar ingressos cancelados ou estornados, reabrir vagas ou permitir entrada. Se o processamento de pagamento e o cancelamento ocorrerem próximos entre si, o estado final SHALL ser o definido pelas regras de cancelamento, e o evento MUST NOT voltar a aceitar vendas ou entrada.

#### Scenario: Aprovação tardia
- **WHEN** um ingresso pendente com final 0003 é cancelado pelo cancelamento do evento e o gateway aprova 35 segundos depois da compra
- **THEN** 45 segundos após a compra o ingresso continua cancelado e as vagas disponíveis continuam 0

#### Scenario: Corrida entre aprovação e cancelamento
- **WHEN** o gateway aprova um ingresso no mesmo instante em que o evento é cancelado
- **THEN** o estado final do ingresso é estornado (se a aprovação foi aplicada antes) ou cancelado (se o cancelamento veio antes), e nunca confirmado
