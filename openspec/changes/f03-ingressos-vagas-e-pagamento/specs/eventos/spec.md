## ADDED Requirements

### Requirement: Lotação respeita a ocupação
A edição de um evento SHALL rejeitar lotação menor que a ocupação atual (pendentes mais confirmados) e SHALL aceitar qualquer aumento válido. A verificação MUST ser consistente com compras simultâneas.

#### Scenario: Redução abaixo da ocupação
- **WHEN** o proprietário tenta reduzir para 1 a lotação de um evento com 2 vagas ocupadas
- **THEN** a edição é rejeitada com mensagem informando a ocupação atual

#### Scenario: Aumento de lotação
- **WHEN** o proprietário aumenta a lotação de 2 para 3 num evento com 2 vagas ocupadas
- **THEN** a edição é aceita e a disponibilidade passa a 1
