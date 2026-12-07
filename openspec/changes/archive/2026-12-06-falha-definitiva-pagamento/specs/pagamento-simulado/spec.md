## ADDED Requirements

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
