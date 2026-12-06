# ambiente-local Specification

## Purpose
Garante que qualquer pessoa ou agente, a partir de um clone limpo, sobe, derruba e valida a Catraca localmente com comandos únicos, dados de seed previsíveis e gates automatizados (PRD F01: AC-01.1 e AC-01.3).

## Requirements

### Requirement: Subida do ambiente por comando único
O projeto SHALL oferecer um único comando de subida, documentado no README e no `AGENTS.md`, que em um clone limpo (exigindo apenas Linux/macOS, Docker, Git e Node.js LTS) deixa a aplicação web e a API acessíveis com o banco migrado e a seed carregada, sem nenhuma configuração manual adicional. Runtimes além do Node.js MUST rodar em containers.

#### Scenario: Subida em clone limpo
- **WHEN** o avaliador clona o repositório em uma pasta vazia e executa o comando de subida
- **THEN** o comando termina com sucesso, a página inicial web responde HTTP 200 no endereço documentado e um endpoint de saúde da API responde HTTP 200
- **AND** é possível entrar com qualquer uma das credenciais de seed documentadas

#### Scenario: Subida sem arquivo de ambiente
- **WHEN** não existe arquivo de variáveis de ambiente local no clone
- **THEN** o comando de subida usa valores padrão versionados e sobe normalmente

### Requirement: Descida completa do ambiente
O projeto SHALL oferecer um único comando de descida que encerra todos os processos e containers iniciados pelo projeto e libera todas as portas usadas pelo produto.

#### Scenario: Derrubar ambiente em execução
- **WHEN** o ambiente está em execução e o avaliador executa o comando de descida
- **THEN** nenhuma porta documentada do produto (web, API e banco) aceita conexões
- **AND** não há containers do projeto em execução

#### Scenario: Derrubar ambiente já parado
- **WHEN** o comando de descida é executado com o ambiente já parado
- **THEN** o comando termina sem erro

#### Scenario: Subir novamente após derrubar
- **WHEN** o avaliador executa a descida e em seguida a subida
- **THEN** web e API voltam a responder e as credenciais de seed continuam válidas

### Requirement: Seed idempotente
A seed SHALL criar dois organizadores (A e B), um participante e uma chave de parceiro de teste, com credenciais fixas documentadas no README. Executar a seed novamente MUST terminar sem erro e sem duplicar contas ou chaves.

#### Scenario: Seed inicial
- **WHEN** a seed roda em um banco vazio
- **THEN** existem exatamente dois usuários com papel organizador, um com papel participante e uma chave de parceiro ativa correspondente à documentada

#### Scenario: Seed repetida
- **WHEN** a seed é executada uma segunda vez sobre o mesmo banco
- **THEN** o comando termina com código 0
- **AND** o número de contas de seed e de chaves de parceiro permanece o mesmo e as credenciais documentadas continuam funcionando

### Requirement: Gates automatizados por comando único
O projeto SHALL oferecer um único comando de gates que executa verificações estáticas e os testes automatizados (unitários, integração e ponta a ponta) e retorna código de saída diferente de zero quando qualquer verificação falha. Na `main`, o comando MUST passar.

#### Scenario: Gates passam na main
- **WHEN** o comando de gates é executado na `main` com o ambiente disponível
- **THEN** todas as verificações passam e o comando retorna código 0

#### Scenario: Gate detecta regressão
- **WHEN** uma alteração quebra um teste automatizado
- **THEN** o comando de gates retorna código diferente de zero e identifica o teste que falhou

### Requirement: Documentação para agentes
O repositório SHALL conter `AGENTS.md` na raiz com as regras de trabalho dos agentes, os três comandos oficiais (subir, derrubar, gates) e o mapa dos artefatos (PRD, specs e changes OpenSpec, contratos, relatórios de avaliação, tracking). Arquivos de instrução específicos de ferramenta, se existirem, MUST apenas apontar para o `AGENTS.md`.

#### Scenario: Conteúdo do AGENTS.md
- **WHEN** o avaliador abre `AGENTS.md`
- **THEN** encontra as regras, os comandos de subir, derrubar e gates, e os caminhos de cada artefato, e todos os caminhos listados existem no repositório

#### Scenario: Arquivo específico de ferramenta
- **WHEN** existe um arquivo de instruções de ferramenta (por exemplo `CLAUDE.md`)
- **THEN** ele referencia o `AGENTS.md` como fonte das regras e não duplica regras divergentes
