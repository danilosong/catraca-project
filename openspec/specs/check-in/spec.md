# check-in Specification

## Purpose
Permite ao organizador proprietário validar a entrada de portadores de ingressos de qualquer canal, registrando cada entrada uma única vez e respondendo com mensagens exatas em ordem fixa de verificação (PRD F06: AC-06.1, AC-06.2, AC-06.3, CX-08, CX-09, CX-10, CX-18).

## Requirements

### Requirement: Check-in restrito ao proprietário
O campo de check-in SHALL estar disponível na URL de gestão do evento apenas para o organizador proprietário. Outro organizador, participante ou visitante MUST NOT consultar dados nem registrar entrada, nem pela interface nem por chamada direta da ação.

#### Scenario: Proprietário abre o check-in
- **WHEN** o organizador A abre a gestão de seu evento publicado
- **THEN** vê o campo para informar o código do ingresso

#### Scenario: Outro organizador tenta registrar entrada
- **WHEN** o organizador B abre a URL de gestão do evento de A ou envia a ação de check-in diretamente
- **THEN** recebe "não encontrado", nenhum dado é exibido e nenhuma entrada é registrada

### Requirement: Ordem de verificação e mensagens exatas
Ao receber um código, o sistema SHALL avaliar as condições na ordem abaixo e responder com a mensagem exata da primeira verdadeira, para ingressos de qualquer canal:
1. Código inexistente ou de outro evento → "Ingresso inválido para este evento"
2. Evento cancelado → "Evento cancelado"
3. Ingresso não confirmado → "Ingresso não confirmado"
4. Ingresso já utilizado → "Ingresso já utilizado"
5. Nenhuma das anteriores → "Entrada liberada"

#### Scenario: Sequência do roteiro
- **WHEN** no evento E1 o organizador informa C1 (confirmado), C1 de novo, C2 (recusado) e `ZZZZZZZZ`
- **THEN** as respostas são, em ordem, "Entrada liberada", "Ingresso já utilizado", "Ingresso não confirmado" e "Ingresso inválido para este evento"

#### Scenario: Código de outro evento
- **WHEN** o organizador A informa na gestão de E1 o código de um ingresso confirmado do evento E2
- **THEN** a resposta é "Ingresso inválido para este evento"

#### Scenario: Código com espaços ou minúsculas
- **WHEN** o código é informado com espaços nas pontas ou em minúsculas
- **THEN** ele é normalizado antes da verificação

### Requirement: Registro único de entrada
"Entrada liberada" SHALL registrar o check-in do ingresso exatamente uma vez, mesmo com tentativas simultâneas. O check-in MUST ser um atributo separado do status: um ingresso confirmado continua confirmado após a entrada.

#### Scenario: Status preservado
- **WHEN** um ingresso confirmado recebe check-in
- **THEN** o status continua confirmado e o ingresso passa a constar como utilizado

#### Scenario: Tentativas simultâneas
- **WHEN** duas validações do mesmo código confirmado chegam ao mesmo tempo
- **THEN** exatamente uma recebe "Entrada liberada" e a outra "Ingresso já utilizado"

#### Scenario: Ingresso da API
- **WHEN** um ingresso confirmado comprado pela API recebe check-in
- **THEN** a resposta é "Entrada liberada" e a consulta do parceiro retorna `status: "confirmed"` e `checkedIn: true`

### Requirement: Evento cancelado não libera entrada
Em evento cancelado, nenhum código SHALL liberar entrada. A gestão SHALL substituir o campo de check-in pela mensagem "Evento cancelado". Se a ação for chamada diretamente, a ordem completa de verificação SHALL ser aplicada.

#### Scenario: Gestão de evento cancelado
- **WHEN** o proprietário abre a gestão de um evento cancelado
- **THEN** vê "Evento cancelado" no lugar do campo de check-in

#### Scenario: Ação direta em evento cancelado
- **WHEN** a ação de check-in é enviada com o código de um ingresso antes confirmado de um evento cancelado
- **THEN** a resposta é "Evento cancelado" e nenhuma entrada é registrada
