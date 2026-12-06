# autenticacao-e-papeis Specification

## Purpose
Define como pessoas se identificam na Catraca — cadastro público de participante, entrada, saída e sessão — e como os papéis de visitante, participante e organizador limitam o acesso às áreas do sistema (PRD F01: AC-01.2, regra R13).

## Requirements

### Requirement: Cadastro público cria apenas participante
O sistema SHALL oferecer cadastro público que solicita nome, e-mail e senha e cria uma conta sempre com papel participante. Não SHALL existir caminho público para criar organizador. E-mail MUST ser único (comparação sem diferenciar maiúsculas e minúsculas) e a senha MUST ser armazenada apenas de forma derivada (hash), nunca em texto puro.

#### Scenario: Cadastro válido
- **WHEN** um visitante envia nome, e-mail válido ainda não cadastrado e senha com pelo menos 8 caracteres
- **THEN** uma conta com papel participante é criada e o visitante passa a estar autenticado como esse participante

#### Scenario: Campos inválidos ou ausentes
- **WHEN** o cadastro é enviado sem nome, com e-mail malformado ou com senha com menos de 8 caracteres
- **THEN** nenhuma conta é criada e o formulário indica o campo inválido

#### Scenario: E-mail já cadastrado
- **WHEN** o cadastro usa um e-mail já existente, inclusive com variação de maiúsculas
- **THEN** nenhuma conta é criada e uma mensagem informa que o e-mail já está em uso

#### Scenario: Tentativa de escolher papel
- **WHEN** a requisição de cadastro inclui um campo indicando papel organizador
- **THEN** o campo é ignorado e a conta criada é de participante

### Requirement: Entrada e saída
O sistema SHALL permitir que participantes e organizadores entrem com e-mail e senha e saiam encerrando a sessão. Credenciais inválidas MUST ser rejeitadas com mensagem genérica que não revela se o e-mail existe.

#### Scenario: Login de participante
- **WHEN** o participante de seed informa e-mail e senha corretos
- **THEN** uma sessão é criada e a interface exibe que ele está autenticado

#### Scenario: Login de organizador
- **WHEN** um organizador de seed informa e-mail e senha corretos
- **THEN** uma sessão é criada e ele consegue abrir a área de organizador

#### Scenario: Credenciais inválidas
- **WHEN** alguém informa senha errada ou e-mail inexistente
- **THEN** nenhuma sessão é criada e a mesma mensagem genérica de credenciais inválidas é exibida nos dois casos

#### Scenario: Logout
- **WHEN** um usuário autenticado sai
- **THEN** a sessão é invalidada no servidor e páginas que exigem autenticação deixam de ser acessíveis com o cookie anterior

### Requirement: Identidade de sessão
O sistema SHALL associar cada requisição autenticada a exatamente um usuário e seu papel, derivados do servidor e nunca de dados enviados pelo cliente além do identificador opaco de sessão. O cookie de sessão MUST ser HttpOnly e SameSite.

#### Scenario: Identidade disponível no servidor
- **WHEN** um usuário autenticado acessa qualquer página ou rota
- **THEN** o servidor identifica seu ID, nome, e-mail e papel a partir da sessão

#### Scenario: Sessão adulterada
- **WHEN** a requisição traz um cookie de sessão inexistente, expirado ou alterado
- **THEN** a requisição é tratada como de visitante

### Requirement: Área de organizador restrita por papel
A área de organizador SHALL ser acessível somente a usuários com papel organizador. Visitantes e participantes MUST ser impedidos tanto nas páginas quanto nas ações de servidor e rotas dessa área, sem que nenhum dado da área seja exposto.

#### Scenario: Visitante acessa área de organizador
- **WHEN** um visitante sem sessão abre uma URL da área de organizador
- **THEN** é redirecionado para a página de login e nenhum dado da área é exibido

#### Scenario: Participante acessa área de organizador
- **WHEN** o participante de seed autenticado abre uma URL da área de organizador ou chama uma ação dessa área
- **THEN** recebe resposta de acesso negado (página de acesso negado ou HTTP 403) e nenhum dado da área é exibido

#### Scenario: Organizador acessa área de organizador
- **WHEN** um organizador autenticado abre a área de organizador
- **THEN** a página é exibida

### Requirement: Área de participante exige sessão
Páginas e ações exclusivas de participante (como "Meus ingressos", entregue em F03) SHALL exigir sessão com papel participante.

#### Scenario: Visitante acessa área de participante
- **WHEN** um visitante abre uma página exclusiva de participante
- **THEN** é redirecionado para o login

#### Scenario: Participante acessa área de participante
- **WHEN** o participante autenticado abre uma página exclusiva de participante
- **THEN** a página é exibida
