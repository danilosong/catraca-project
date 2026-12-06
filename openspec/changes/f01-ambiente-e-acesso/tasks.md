## 1. Fundação do repositório

- [x] 1.1 Criar app Next.js (App Router, TypeScript strict) com ESLint e `.gitignore` (inclui `.env`, `.run/`, `.next/`); verificar com `npm run build` sem erros
- [x] 1.2 Adicionar `docker-compose.yml` com PostgreSQL 16 (porta `DB_PORT`, padrão 5432, healthcheck) e `.env.example`; verificar com `docker compose up -d --wait db` e status healthy
- [x] 1.3 Implementar `src/server/env.ts` com validação zod e padrões de desenvolvimento (D3); verificar com teste unitário que carrega a config sem `.env`
- [x] 1.4 Configurar Prisma com modelos `User`, `Session`, `PartnerApiKey` e enum `Role` (D5) e gerar a migração inicial; verificar com `prisma migrate deploy` em banco vazio
- [x] 1.5 Criar `GET /api/health` que consulta o banco e retorna `{"status":"ok","db":"ok"}`; verificar com `curl -i http://localhost:3000/api/health` → 200

## 2. Seed idempotente

- [x] 2.1 Implementar `prisma/seed.ts` com `upsert` de organizador A, organizador B, participante e chave de parceiro (D7); verificar rodando a seed e contando 2 organizadores, 1 participante e 1 chave ativa
- [x] 2.2 Escrever teste de integração que executa a seed duas vezes e confirma código 0, contagens inalteradas e login válido com as senhas documentadas

## 3. Comandos oficiais

- [x] 3.1 Implementar `scripts/up.mjs` e `npm run up` (D2), incluindo detecção de porta ocupada; verificar em clone limpo que web e `/api/health` respondem 200 sem criar `.env`
- [x] 3.2 Implementar `scripts/down.mjs` e `npm run down` (PID + fallback por porta + `docker compose down --remove-orphans`); verificar que as portas 3000 e 5432 recusam conexão, `docker compose ps` vazio e segunda execução sem erro
- [ ] 3.3 Verificar o ciclo `up` → `down` → `up` e o login com credenciais de seed após a segunda subida

## 4. Autenticação e sessão

- [ ] 4.1 Implementar hash/verificação de senha com bcryptjs e testes unitários (hash ≠ senha, verificação correta e incorreta)
- [ ] 4.2 Implementar sessões em banco com cookie `catraca_session` HttpOnly/SameSite=Lax e `getSession()` (D4); verificar com teste de integração que cookie inexistente, expirado ou adulterado resulta em visitante
- [ ] 4.3 Criar página e Server Action de cadastro (`/cadastro`) com validação zod (nome, e-mail, senha ≥ 8), e-mail em minúsculas e papel sempre `PARTICIPANT`; verificar com testes de cadastro válido, inválido, e-mail duplicado (com maiúsculas) e campo `role` ignorado
- [ ] 4.4 Criar página e Server Action de login (`/entrar`) com mensagem genérica para credenciais inválidas e redirecionamento por `next`; verificar login de organizador e de participante e a mesma mensagem para senha errada e e-mail inexistente
- [ ] 4.5 Implementar logout que apaga a sessão no servidor; verificar que o cookie anterior deixa de acessar páginas protegidas
- [ ] 4.6 Exibir na navegação o usuário autenticado e os links conforme o papel (Entrar/Cadastrar, Sair, Gestão); verificar visualmente via E2E

## 5. Autorização por papel

- [ ] 5.1 Implementar `requireUser()` e `requireRole()` (D6) retornando redirect para login, página `/acesso-negado` ou `403 {"error":"forbidden"}` em rotas; verificar com testes de integração para visitante, participante e organizador
- [ ] 5.2 Adicionar `proxy.ts` (convenção do Next 16 que substitui o middleware) protegendo `/gestao/**` e `/meus-ingressos/**` contra ausência de sessão; verificar redirect para `/entrar?next=…`
- [ ] 5.3 Criar página `/gestao` placeholder protegida por `requireRole('ORGANIZER')` e `/meus-ingressos` placeholder protegida por `requireRole('PARTICIPANT')`; verificar que o participante recebe acesso negado em `/gestao` sem nenhum dado exposto

## 6. Gates e testes E2E

- [ ] 6.1 Configurar Vitest (projetos unit e integração, schema `test` resetado por suíte) e Playwright (`webServer` em porta 3100); verificar que `npx vitest run` e `npx playwright test` executam
- [ ] 6.2 Escrever `tests/e2e/auth.spec.ts` (cadastro → participante autenticado; login/logout dos três usuários de seed) e `tests/e2e/access.spec.ts` (visitante e participante bloqueados em `/gestao`, organizador acessa); verificar que passam
- [ ] 6.3 Implementar `scripts/gates.mjs` e `npm run gates` (lint → typecheck → vitest → playwright) com código de saída não zero em falha; verificar que passa e que um teste quebrado propositalmente faz o comando falhar

## 7. Documentação e artefatos

- [ ] 7.1 Escrever `AGENTS.md` com regras, os três comandos e o mapa de artefatos (PRD, `openspec/`, `docs/contracts/`, `docs/reports/`, `docs/tracking.md`) e `CLAUDE.md` apontando para ele; verificar com `tests/unit/agents-md.test.ts` que os comandos estão presentes e os caminhos existem
- [ ] 7.2 Escrever README com pré-requisitos, comandos, endereços web/API, portas, credenciais dos dois organizadores e do participante, chave de parceiro e mapa do PRD; verificar que os valores conferem com a seed e o `.env.example`
- [ ] 7.3 Criar `docs/tracking.md` (F01–F07 com ID, status e caminho do relatório) e `docs/contracts/F01.md` mapeando AC-01.1, AC-01.2 e AC-01.3 a verificações (tabela D9); verificar que todo critério de F01 tem ao menos um item verificável

## 8. Verificação integrada

- [ ] 8.1 Em um clone limpo em pasta temporária, executar `npm run up`, login com as três contas de seed, `npm run gates`, `npm run down` (portas e containers livres) e `npm run up` novamente; registrar as saídas como evidência para a avaliação independente de F01
