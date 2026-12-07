# pagamento-simulado Specification

## Purpose
Simula o gateway de pagamento de forma assíncrona, com resultados e prazos determinados pelo final do cartão, e aplica as transições de status do ingresso com segurança (PRD F03: AC-03.3; seção 5).

## Requirements

### Requirement: Resultado e prazo pelo final do cartão
Na configuração padrão, sem chave real, o gateway SHALL responder conforme o final do cartão: 0001 aprova em 2 a 5 s; 0002 recusa em 2 a 5 s; 0003 aprova em 30 a 40 s; 0004 recusa em 30 a 40 s; qualquer outro final recusa em 2 a 5 s. Os prazos contam a partir da compra. O ambiente de testes MAY usar atrasos menores por configuração explícita, sem alterar o padrão.

#### Scenario: Aprovação rápida
- **WHEN** um ingresso é comprado com final 0001
- **THEN** entre 2 e 5 segundos depois ele está confirmado

#### Scenario: Recusa lenta
- **WHEN** um ingresso é comprado com final 0004
- **THEN** ele continua pendente aos 29 segundos e está recusado aos 45 segundos

#### Scenario: Final desconhecido
- **WHEN** um ingresso é comprado com final 9999
- **THEN** em até 5 segundos ele está recusado

### Requirement: Transições aplicadas só a ingressos pendentes
A aprovação SHALL mudar um ingresso de pendente para confirmado, mantendo a vaga ocupada. A recusa SHALL mudar de pendente para recusado, liberando a vaga. Uma resposta do gateway para um ingresso que não está mais pendente MUST NOT alterar o ingresso, as vagas nem a receita.

#### Scenario: Aprovação
- **WHEN** o gateway aprova um ingresso pendente
- **THEN** o ingresso fica confirmado e a vaga continua ocupada

#### Scenario: Resposta tardia
- **WHEN** o gateway responde para um ingresso que já não está pendente
- **THEN** o status do ingresso permanece o mesmo

### Requirement: Processamento resiliente
Pagamentos pendentes SHALL ser processados mesmo que o processo do gateway reinicie, e cada ingresso MUST receber no máximo uma transição do gateway.

#### Scenario: Reinício do processo
- **WHEN** o processo do gateway é reiniciado com pagamentos pendentes
- **THEN** os pagamentos são processados após o reinício, cada um uma única vez

### Requirement: Falha técnica definitiva após esgotar as tentativas
O worker SHALL tolerar até 5 falhas técnicas por pagamento. Na quinta falha, se todas as falhas do pagamento forem definitivas (há certeza de que o pagamento não foi aprovado), o ingresso SHALL passar de pendente para recusado e liberar a vaga na mesma transação, com o motivo interno `RETRIES_EXHAUSTED`. A recusa normal do gateway SHALL registrar o motivo interno `GATEWAY_DECLINED`. O motivo interno MUST NOT aparecer na UI nem na API de parceiros, onde o status continua recusado (`declined`).

#### Scenario: Quinta falha definitiva libera exatamente uma vaga
- **GIVEN** um evento com lotação 1 e um ingresso pendente que ocupa a vaga
- **WHEN** o processamento do pagamento falha 5 vezes, sempre de forma definitiva
- **THEN** o ingresso fica recusado com motivo interno `RETRIES_EXHAUSTED` e o evento passa a ter exatamente 1 vaga disponível

#### Scenario: Menos de cinco falhas
- **WHEN** o processamento falha de forma definitiva 4 vezes
- **THEN** o ingresso continua pendente, ocupando a vaga, e o pagamento será tentado de novo

#### Scenario: Motivo não exposto
- **WHEN** um parceiro consulta um ingresso recusado por `RETRIES_EXHAUSTED`
- **THEN** a resposta traz `status: "declined"`, sem o motivo interno

#### Scenario: Recusa do gateway registra o motivo
- **WHEN** o gateway recusa um ingresso pendente
- **THEN** o ingresso fica recusado com motivo interno `GATEWAY_DECLINED`

### Requirement: Resultado incerto exige reconciliação
Se ao menos uma das falhas do pagamento for incerta (o gateway pode ter aprovado, por exemplo um timeout depois do envio), as 5 falhas MUST NOT, por si só, recusar o ingresso nem liberar a vaga. O pagamento SHALL ser reconciliado com o estado da cobrança no gateway antes de qualquer liberação. Cobrança aprovada confirma o ingresso. Cobrança recusada recusa com `GATEWAY_DECLINED`. Cobrança inexistente recusa com `RETRIES_EXHAUSTED`. Estado desconhecido mantém o ingresso pendente, ocupando a vaga, e a reconciliação é tentada de novo.

#### Scenario: Timeout com cobrança aprovada
- **GIVEN** um pagamento cujas 5 falhas incluem um timeout e cuja cobrança foi aprovada no gateway
- **WHEN** a reconciliação roda
- **THEN** o ingresso fica confirmado e a vaga continua ocupada

#### Scenario: Timeout sem cobrança no gateway
- **GIVEN** um pagamento cujas 5 falhas incluem um timeout e o gateway informa que a cobrança não existe
- **WHEN** a reconciliação roda
- **THEN** o ingresso fica recusado com `RETRIES_EXHAUSTED` e a vaga é liberada

#### Scenario: Gateway sem resposta conclusiva
- **WHEN** a reconciliação não obtém o estado da cobrança
- **THEN** o ingresso continua pendente, a vaga continua ocupada e a reconciliação é tentada de novo

### Requirement: Cancelamento concorrente prevalece
A recusa por esgotamento e o resultado da reconciliação SHALL ser aplicados só se, sob o lock do evento, o ingresso ainda estiver pendente e o evento não estiver cancelado. Se o cancelamento do evento vencer a corrida, o ingresso segue as regras de cancelamento (R11) e o esgotamento não altera status, vagas nem receita.

#### Scenario: Cancelamento antes da quinta falha ser aplicada
- **GIVEN** um ingresso pendente cujo pagamento está na quinta falha definitiva
- **WHEN** o organizador cancela o evento e o cancelamento obtém o lock primeiro
- **THEN** o ingresso fica cancelado (R11), sem motivo `RETRIES_EXHAUSTED`, e o evento continua com 0 vagas

### Requirement: Esgotamento idempotente
O esgotamento de um pagamento SHALL ser aplicado no máximo uma vez. Reprocessar o mesmo pagamento, inclusive com mais de um worker ou depois de reinício, MUST NOT liberar outra vaga nem alterar um ingresso que já saiu de pendente.

#### Scenario: Reprocessar o mesmo pagamento
- **GIVEN** um pagamento cuja quinta falha definitiva já recusou o ingresso e liberou a vaga
- **WHEN** o mesmo pagamento é processado de novo
- **THEN** o ingresso continua recusado e a quantidade de vagas disponíveis não muda

#### Scenario: Ingresso que já saiu de pendente
- **GIVEN** um ingresso confirmado ou cancelado com um pagamento que acumula falhas
- **WHEN** o esgotamento é avaliado
- **THEN** o status do ingresso e as vagas não mudam
