## Context

Repositório vazio exceto pelo PRD (`docs/PRD_Catraca.md`) e pela configuração OpenSpec. Motivação em `proposal.md`; requisitos em `specs/ambiente-local` e `specs/autenticacao-e-papeis`. Restrições do PRD: avaliador tem apenas Linux/macOS, Docker, Git e Node.js LTS; runtimes extras só em container; F02–F07 serão construídas sobre esta base, com F04 e F05 em paralelo (wave 4), então os pontos de extensão definidos aqui precisam ser estáveis.

## Goals / Non-Goals

**Goals:**
- Fluxo `up` → uso → `down` → `up` determinístico e idempotente, coberto por teste automatizado.
- Sessão e papéis expostos por uma API interna pequena e estável (`getSession`, `requireUser`, `requireRole`) que F02–F07 consomem sem alteração.
- Esqueleto de gates (lint, typecheck, unit, integração, E2E) em que cada feature só adiciona testes.

**Non-Goals:**
- Modelos de evento, ingresso, pagamento e check-in (F02+).
- Rotas `/api/partner/*` — só o modelo e a seed da chave.
- Recuperação de senha, verificação de e-mail, OAuth.

## Decisions

### D1. Next.js full-stack único, Node no host, Postgres em container
Web (App Router, Server Components/Actions) e API (Route Handlers em `app/api/**`) no mesmo processo Next.js, porta **3000**. PostgreSQL 16 via `docker-compose.yml`, porta **5432**. O app roda com Node no host (já exigido pelo PRD) — não em container — para que `up` seja rápido e os testes E2E rodem contra o mesmo processo.
*Alternativas:* app também em container (build mais lento, hot-reload pior, Playwright precisaria de rede do compose); API separada NestJS (dois processos e contrato duplicado sem ganho no MVP).
*Endereços:* web `http://localhost:3000`, API `http://localhost:3000/api`, saúde `GET /api/health` → `{"status":"ok","db":"ok"}`.

### D2. Comandos oficiais como scripts npm orquestrados por scripts Node
- `npm run up` → `scripts/up.mjs`: `npm ci` (se `node_modules` ausente) → `docker compose up -d --wait db` → `prisma migrate deploy` → `prisma db seed` → `next build` → inicia `next start` em background com PID em `.run/web.pid` e log em `.run/web.log` → aguarda `/api/health` (timeout 120 s) → imprime endereços e credenciais.
- `npm run down` → `scripts/down.mjs`: mata o processo pelo PID (e pela porta 3000 como fallback) → `docker compose down --remove-orphans` → verifica que 3000 e 5432 estão livres; idempotente.
- `npm run gates` → `scripts/gates.mjs`: `lint` → `typecheck` → `vitest run` (unit + integração contra o banco do compose, em schema `test` separado) → `playwright test` (sobe o app em porta 3100 via `webServer` se necessário).
Scripts em Node (`.mjs`) em vez de shell para funcionar igual em Linux/macOS sem dependências extras. Usar `next start` (build de produção) garante comportamento igual ao avaliado; `npm run dev` fica disponível só para desenvolvimento.
*Alternativa:* Makefile — exige `make` e é menos portátil para quem lê o README.

### D3. Configuração com padrões versionados
`.env.example` versionado; `src/server/env.ts` valida variáveis com zod e aplica padrões de desenvolvimento quando ausentes (`DATABASE_URL`, `SESSION_SECRET`, `PARTNER_API_KEY`). Assim o clone limpo sobe sem criar `.env` (cenário "Subida sem arquivo de ambiente").

### D4. Sessões no banco com cookie opaco
Tabela `Session` (`id` = token aleatório de 32 bytes base64url armazenado como hash SHA-256, `userId`, `expiresAt`). Cookie `catraca_session` HttpOnly, SameSite=Lax, Secure apenas em produção, validade 7 dias. Logout apaga a linha — invalida o cookie no servidor (cenário Logout).
*Alternativas:* JWT stateless (não permite invalidar no logout sem blacklist); NextAuth/Auth.js (overhead de configuração para credenciais simples e adaptadores; menos controle sobre o papel). Lucia está descontinuado.
Senhas com `bcryptjs` (custo 10) — puro JS, sem binários nativos.

### D5. Modelo de dados inicial (Prisma 7)
Prisma 7 com `prisma.config.ts` (schema, migrations, seed `tsx prisma/seed.ts`), generator `prisma-client` com saída em `src/generated/prisma` e client instanciado com o driver adapter `@prisma/adapter-pg`.
```
enum Role { ORGANIZER PARTICIPANT }
User      { id cuid, name, email unique (sempre lower-case), passwordHash, role, createdAt }
Session   { id (hash do token), userId -> User, expiresAt, createdAt }
PartnerApiKey { id cuid, name, keyHash unique, active bool, createdAt }
```
IDs são `cuid` (strings, alinhado ao contrato da API de parceiros). E-mail normalizado para minúsculas na escrita garante unicidade case-insensitive.

### D6. Autorização em duas camadas
1. `proxy.ts` (antigo middleware, renomeado no Next 16): para `/gestao/**` e `/meus-ingressos/**`, sem cookie → redirect `/entrar?next=…`. O proxy não consulta o banco, só filtra ausência de sessão.
2. `src/server/auth/guards.ts`: `requireRole('ORGANIZER')` chamado no topo de toda página, Server Action e Route Handler da área. Participante autenticado recebe página `/acesso-negado` (páginas) ou `403 {"error":"forbidden"}` (rotas). Esta é a barreira real; F02 adiciona a checagem de propriedade sobre ela.

### D7. Seed idempotente por `upsert`
`prisma/seed.ts` faz `upsert` por e-mail para `organizador.a@catraca.local`, `organizador.b@catraca.local`, `participante@catraca.local` (senha `catraca123`) e `upsert` da chave por `keyHash` de `catraca-partner-test-key`. A senha é re-hash apenas se não confere, mantendo as credenciais documentadas. Teste de integração roda a seed duas vezes e confere contagens.

### D8. Estrutura de pastas e testes
```
app/            páginas (/, /entrar, /cadastro, /gestao, /acesso-negado) e app/api/health
src/server/     env, db (Prisma client), auth (session, password, guards)
prisma/         schema, migrations, seed.ts
scripts/        up.mjs, down.mjs, gates.mjs
tests/unit      Vitest
tests/integration  Vitest + Postgres (seed, sessão, guards)
tests/e2e       Playwright (cadastro, login/logout, bloqueio de /gestao)
docs/           PRD, tracking.md, contracts/, reports/
```
O `AGENTS.md` mapeia esses caminhos; `CLAUDE.md` contém só `@AGENTS.md`.

### D9. Mapa de verificação de F01
| Critério | Verificação |
|---|---|
| AC-01.1 | `tests/e2e/environment` + roteiro manual: `npm run up` em clone limpo, `curl /api/health`, `npm run down` e checagem de portas/containers, `npm run up` de novo; teste de integração de seed repetida |
| AC-01.2 | `tests/e2e/auth.spec.ts` (cadastro, login/logout de seed, papel participante), `tests/e2e/access.spec.ts` (visitante e participante bloqueados em `/gestao`), integração de guards (403) |
| AC-01.3 | `npm run gates` código 0; checagem de que `AGENTS.md` lista os três comandos e que os caminhos do mapa existem (`tests/unit/agents-md.test.ts`) |
O contrato formal (`docs/contracts/F01.md`) é gerado a partir desta tabela.

## Risks / Trade-offs

- [Porta 3000 ou 5432 ocupada na máquina do avaliador] → `up` detecta e falha com mensagem clara; portas configuráveis por `WEB_PORT`/`DB_PORT` com padrão documentado.
- [Processo `next start` órfão após crash] → `down` mata por PID e, se o PID estiver obsoleto, pela porta; verifica no final.
- [`next build` deixa o `up` lento (~1 min)] → aceito em troca de paridade com produção; build é reaproveitado se não houver mudanças (`.next` presente e hash de fontes igual).
- [Testes de integração poluindo dados da seed] → schema Postgres separado (`?schema=test`) resetado no início da suíte.
- [Proxy só verifica presença de cookie] → toda autorização real fica nos guards server-side; teste cobre participante chamando ação de organizador diretamente.

## Migration Plan

Primeira entrega; sem dados existentes. Rollback = reverter o merge da branch `feat/f01-ambiente-e-acesso`.
