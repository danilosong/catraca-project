## Why

A Catraca ainda não tem código: nenhuma das features F02–F07 do PRD (`docs/PRD_Catraca.md`) pode começar sem um ambiente local reproduzível, contas de seed e um mecanismo de sessão com papéis. F01 é a única feature da wave 1 e fornece a base consumida por F02 (sessão e papéis) e F03 (identidade do participante), além dos comandos que o avaliador usa nos passos 1 e 17 do roteiro oficial.

## What Changes

- Monorepo Next.js (App Router, TypeScript) com Prisma e PostgreSQL orquestrados por Docker Compose; o worker do gateway é apenas reservado na estrutura (implementado em F03).
- Três comandos oficiais na raiz: **subir** (`npm run up`), **derrubar** (`npm run down`) e **gates** (`npm run gates`). `up` em clone limpo instala, migra, executa a seed e deixa web e API acessíveis sem configuração adicional; `down` encerra containers e libera as portas do projeto; subir de novo funciona.
- Seed idempotente: dois organizadores (A e B), um participante e a chave de parceiro de teste. Pode ser executada repetidas vezes sem erro nem duplicação.
- Cadastro público que cria apenas participante (nome, e-mail, senha), login, logout e sessão com identidade e papel.
- Controle de acesso por papel: visitante e participante não acessam a área de organizador (`/gestao`), e rotas de participante exigem sessão.
- Gates: lint, typecheck e testes automatizados (Vitest unit/integração e Playwright E2E) por um único comando que passa na `main`.
- `AGENTS.md` na raiz com regras, os três comandos e o mapa dos artefatos; `CLAUDE.md` apenas aponta para ele. README inicial com pré-requisitos, comandos, endereços e credenciais da seed.
- Arquivo de tracking das features (`docs/tracking.md`) iniciado com F01–F07.

## Capabilities

### New Capabilities
- `ambiente-local`: subida/descida por comando único, seed idempotente, gates de qualidade e documentação de agentes (AC-01.1, AC-01.3).
- `autenticacao-e-papeis`: cadastro público de participante, login/logout, sessão com identidade e papel, e bloqueio da área de organizador para visitantes e participantes (AC-01.2 / R13).

### Modified Capabilities
<!-- Nenhuma: não há specs existentes em openspec/specs/. -->

## Impact

- **Código novo**: toda a estrutura do repositório (`app/`, `src/`, `prisma/`, `scripts/`, `tests/`, `docker-compose.yml`).
- **Dependências**: Next.js, React, Prisma, PostgreSQL 16 (container), bcryptjs, zod, Vitest, Playwright, ESLint.
- **Portas**: web/API em `3000`, PostgreSQL em `5432` exposto apenas para desenvolvimento — documentadas no README e liberadas por `down`.
- **Contratos para features seguintes**: modelo `User` com `role` (`ORGANIZER` | `PARTICIPANT`), helpers `getSession()`, `requireRole()` e o middleware de proteção de `/gestao`, consumidos por F02 e F03; modelo `PartnerApiKey` consumido por F05.
- **Fora de escopo**: eventos, ingressos, gateway, API de parceiros (apenas a chave é semeada), cadastro público de organizador.
