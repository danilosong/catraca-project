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
