# eventos Specification

## Purpose
Permite que organizadores criem, editem e publiquem os próprios eventos e garante que cada evento e sua URL de gestão sejam visíveis e operáveis apenas pelo organizador proprietário (PRD F02: AC-02.1, AC-02.2, AC-02.3, CX-01).

## Requirements

### Requirement: Validação de dados do evento
Na criação e na edição, o sistema SHALL exigir nome não vazio, data e hora de início estritamente no futuro, local não vazio, lotação inteira maior ou igual a 1 e preço em reais maior que zero, com no máximo duas casas decimais. Valores fora desses limites MUST ser rejeitados sem alterar dados.

#### Scenario: Criação válida
- **WHEN** o organizador A cria um evento com início no próximo mês, lotação 2 e preço R$ 100,00
- **THEN** o evento é criado com preço de 10000 centavos e A é o proprietário

#### Scenario: Início no passado
- **WHEN** o organizador tenta criar um evento com início ontem
- **THEN** a criação é rejeitada com mensagem no campo de data e nenhum evento é gravado

#### Scenario: Lotação ou preço fora dos limites
- **WHEN** o organizador informa lotação 0, lotação fracionária, preço 0 ou preço negativo
- **THEN** a operação é rejeitada com mensagem no campo correspondente

#### Scenario: Edição com dados inválidos
- **WHEN** o proprietário edita um evento e informa início no passado
- **THEN** a edição é rejeitada e os dados anteriores permanecem

### Requirement: Estados do evento
Todo evento SHALL nascer em rascunho. O proprietário SHALL poder publicar um evento em rascunho. Os estados possíveis são rascunho, publicado e cancelado, e um evento cancelado MUST NOT voltar a rascunho ou publicado.

#### Scenario: Evento nasce em rascunho
- **WHEN** um evento é criado
- **THEN** seu estado é rascunho e ele não aparece na vitrine

#### Scenario: Publicação
- **WHEN** o proprietário publica um evento em rascunho
- **THEN** o estado passa a publicado e o evento aparece na vitrine

#### Scenario: Publicação de evento cujo início já passou
- **WHEN** o proprietário tenta publicar um rascunho cuja data de início já passou
- **THEN** a publicação é rejeitada com mensagem informando que o início já passou e o evento continua em rascunho

#### Scenario: Publicação de evento cancelado
- **WHEN** alguém tenta publicar um evento cancelado
- **THEN** a operação é rejeitada e o estado permanece cancelado

### Requirement: Gestão por URL própria
Cada evento SHALL ter uma URL de gestão própria que exibe seus dados e as ações disponíveis para o estado atual (editar e publicar nesta feature; cancelar, check-in e painel quando as features correspondentes forem integradas). A lista de gestão SHALL mostrar ao organizador apenas os próprios eventos.

#### Scenario: Lista de gestão do proprietário
- **WHEN** o organizador A abre a lista de gestão
- **THEN** vê todos os seus eventos, em qualquer estado, com link para a URL de gestão de cada um, e nenhum evento do organizador B

#### Scenario: Ações conforme estado
- **WHEN** o proprietário abre a gestão de um evento em rascunho
- **THEN** vê as ações editar e publicar

### Requirement: Autorização por proprietário
Toda leitura e toda ação na gestão de um evento SHALL ser permitida apenas ao organizador proprietário. Para qualquer outro solicitante, a resposta MUST ser idêntica à de evento inexistente e MUST NOT expor nome, números nem ingressos do evento.

#### Scenario: Outro organizador pela URL direta
- **WHEN** o organizador B abre a URL de gestão de um evento de A
- **THEN** recebe a página de "evento não encontrado" (HTTP 404) sem nenhum dado do evento

#### Scenario: Outro organizador chama ação diretamente
- **WHEN** B envia uma ação de editar ou publicar para o evento de A
- **THEN** a ação é rejeitada e o evento permanece inalterado

#### Scenario: Participante ou visitante pela URL direta
- **WHEN** o participante de seed ou um visitante abre a URL de gestão de um evento de A
- **THEN** o participante recebe acesso negado e o visitante é redirecionado ao login, sem dados do evento

### Requirement: Lotação respeita a ocupação
A edição de um evento SHALL rejeitar lotação menor que a ocupação atual (pendentes mais confirmados) e SHALL aceitar qualquer aumento válido. A verificação MUST ser consistente com compras simultâneas.

#### Scenario: Redução abaixo da ocupação
- **WHEN** o proprietário tenta reduzir para 1 a lotação de um evento com 2 vagas ocupadas
- **THEN** a edição é rejeitada com mensagem informando a ocupação atual

#### Scenario: Aumento de lotação
- **WHEN** o proprietário aumenta a lotação de 2 para 3 num evento com 2 vagas ocupadas
- **THEN** a edição é aceita e a disponibilidade passa a 1
