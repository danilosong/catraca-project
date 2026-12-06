# Catraca

Plataforma local para venda de ingressos de pequenos eventos. Visitantes encontram eventos, participantes compram ingressos, organizadores gerenciam vendas e entrada, e parceiros vendem pela API. Os dois canais compartilham a mesma lotação e o mesmo ciclo de vida dos ingressos. O requisito completo está em [`docs/PRD_Catraca.md`](docs/PRD_Catraca.md).

Estado atual: **F01 (ambiente e acesso)**, **F02 (eventos e vitrine)** e **F03 (ingressos, vagas e pagamento)** — ambiente local, seed, cadastro/login/logout, papéis e gates; organizadores criam, editam e publicam eventos em `/gestao`, a vitrine pública (`/`, `/eventos/[id]`) lista os eventos publicados e participantes compram ingressos (pagamento simulado assíncrono) e os acompanham em `/meus-ingressos`. As demais features estão em `docs/tracking.md`.

## Pré-requisitos

- Linux ou macOS (no Windows, use WSL)
- Docker com `docker compose`
- Git
- Node.js LTS ≥ 20.9

Nada mais precisa ser instalado: o banco roda em container e não é necessário criar `.env`.

## Comandos

```bash
npm run up      # sobe banco, migrações, seed, worker do gateway, build e web (idempotente)
npm run down    # derruba web, worker e containers e confere que as portas ficaram livres
npm run gates   # lint, typecheck, vitest (unit + integração) e Playwright (E2E)
```

O primeiro `npm run gates` baixa o Chromium do Playwright (~150 MB, requer internet); nas execuções seguintes a etapa é instantânea. Para instalar antes: `npx playwright install chromium`.
Os gates não derrubam um ambiente que já estava ativo por `npm run up`; o E2E usa a porta 3100 e um build separado (`.next-gates`).

## Endereços, portas e variáveis

| O quê | Valor |
|---|---|
| Web | http://localhost:3000 |
| API | http://localhost:3000/api (saúde: http://localhost:3000/api/health → `{"status":"ok","db":"ok","worker":"ok",...}`; `worker` é `down` se o heartbeat do gateway tem mais de 5 s) |
| PostgreSQL | `localhost:5432` (usuário, senha e banco `catraca`) |
| E2E (somente gates) | http://localhost:3100 (`E2E_PORT`) |

Variáveis opcionais (padrões em `.env.example`): `WEB_PORT` (3000), `DB_PORT` (5432), `DATABASE_URL`, `APP_URL`, `SESSION_SECRET`, `PARTNER_API_KEY`, `APP_TIMEZONE` (fuso das datas de eventos, padrão `America/Sao_Paulo`), `GATEWAY_DELAY_SCALE` (multiplicador dos prazos do gateway simulado, padrão 1; só para testes). Exemplo: `WEB_PORT=3001 npm run up`. Se uma porta estiver ocupada, `up` falha com mensagem clara.

**Worktrees/ambientes paralelos:** cada um deve usar valores próprios de `COMPOSE_PROJECT_NAME` (padrão `catraca`; define containers e volume do Docker), `DB_PORT`, `WEB_PORT` e `E2E_PORT` (padrão 3100, usada só nos gates). Exemplo: `COMPOSE_PROJECT_NAME=catraca-f04 DB_PORT=5433 WEB_PORT=3001 E2E_PORT=3101 npm run gates`. Use as mesmas variáveis em `up` e `down`. Os gates falham com mensagem clara se a porta E2E estiver ocupada.

## Credenciais de seed

Senha de todas as contas: `catraca123`.

| Papel | E-mail |
|---|---|
| Organizador A | `organizador.a@catraca.local` |
| Organizador B | `organizador.b@catraca.local` |
| Participante | `participante@catraca.local` |

Chave de parceiro de teste (cabeçalho `X-Api-Key` da API de parceiros, F05): `catraca-partner-test-key`.

O cadastro público (`/cadastro`) pede nome, e-mail e senha (mínimo 8 caracteres) e cria sempre um participante.

## Mapa do PRD e dos artefatos

- PRD: [`docs/PRD_Catraca.md`](docs/PRD_Catraca.md) — critérios de aceite (seção 4) e roteiro de validação (seção 10).
- Regras para agentes e mapa completo de artefatos: [`AGENTS.md`](AGENTS.md).
- Specs e planos por feature: `openspec/changes/` (arquivadas em `openspec/changes/archive/`; specs vigentes em `openspec/specs/`).
- Contratos: `docs/contracts/` · Relatórios de avaliação: `docs/reports/` · Handoffs: `docs/handoff/` · Estado: [`docs/tracking.md`](docs/tracking.md).

## Stack e decisões

Next.js (App Router, TypeScript) full-stack + Prisma 7 + PostgreSQL 16 em container.

- **Um processo só** para web e API (Server Components/Actions e Route Handlers): menos peças para subir, um único contrato e testes E2E contra o mesmo processo avaliado.
- **PostgreSQL em Docker** garante transações e restrições reais para as features de concorrência; o app roda com Node no host, o que torna o `up` rápido.
- **Sessões em banco** com cookie opaco `catraca_session` (HttpOnly, SameSite=Lax), invalidadas no logout; senhas com bcrypt.
- **Autorização em duas camadas**: `proxy.ts` filtra ausência de sessão e os guards (`requireRole`) no servidor são a barreira real.
- Scripts de orquestração em Node (`scripts/*.mjs`) para funcionar igual em Linux e macOS sem dependências extras.

Detalhes e alternativas descartadas: `openspec/changes/archive/2026-12-06-f01-ambiente-e-acesso/design.md`.

## PRs paralelos (F04 e F05)

F04 (cancelamento) e F05 (API de parceiros) foram desenvolvidas em paralelo, em worktrees e branches próprias, a partir do mesmo commit base pós-F03 (`5e8ee75`):

| Feature | PR | Primeiro commit | Último commit antes do merge |
|---|---|---|---|
| F04 | [#5](https://github.com/danilosong/catraca-project/pull/5) | `7a88238` 2026-12-06 18:49:35 | `dde1e58` 2026-12-06 19:09:10 |
| F05 | [#4](https://github.com/danilosong/catraca-project/pull/4) | `970589a` 2026-12-06 18:50:35 | `b3cc821` 2026-12-06 19:04:39 |

O primeiro commit de cada PR é anterior ao último commit do outro. A F05 entrou primeiro; o PR da F04 integrou a `main` e ativou `tests/e2e/cx17.spec.ts` (CX-17: cancelamento refletido na API de parceiros), que passa com as duas features juntas.

## API de parceiros

Autenticação pelo cabeçalho `X-Api-Key` (chave de teste `catraca-partner-test-key`); erros no formato `{"error":"código"}`.

| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | `200` lista de eventos à venda com `availableSeats` | `401 unauthorized` |
| `POST /api/partner/events/{eventId}/purchases` (`{ "buyerEmail", "cardNumber" }`) | `202 { ticketId, code, status: "pending" }` | `401`, `422 invalid_request`, `404 event_not_available`, `409 sold_out` |
| `GET /api/partner/tickets/{ticketId}` | `200 { ticketId, code, eventId, status, checkedIn }` | `401`, `404 ticket_not_found` |

Carga concorrente: `node scripts/partner-load.mjs --event <id> [--n 30] [--expect-ok 5] [--expect-conflict 25]` dispara N compras simultâneas, imprime `{ byStatus, accepted, ok }` e sai com código 1 se a contagem divergir. Detalhes em `docs/handoff/F05.md`.

## Check-in

Na gestão do evento (`/gestao/eventos/<id>`), o organizador proprietário informa o código do ingresso (a entrada é normalizada: espaços e minúsculas) e recebe a mensagem da primeira condição verdadeira: "Ingresso inválido para este evento" (inexistente ou de outro evento), "Evento cancelado", "Ingresso não confirmado", "Ingresso já utilizado" ou "Entrada liberada". Vale para ingressos da vitrine e da API. A liberação grava `Ticket.checkedInAt` uma única vez (`UPDATE ... WHERE status = 'CONFIRMED' AND checkedInAt IS NULL` sob o lock do evento), sem alterar o status; a consulta do parceiro passa a mostrar `checkedIn: true`. Em evento cancelado a gestão mostra "Evento cancelado" no lugar do campo; outro organizador recebe 404 e nada é registrado. O código `ZZZZZZZZ` é reservado e nunca é gerado (serve como código inválido nos roteiros). Código em `src/server/checkin/` (`decide.ts` é a função pura de decisão); detalhes em `docs/handoff/F06.md`.

## Controle de concorrência

**Mecanismo:** lock de linha no evento (`SELECT ... FROM "Event" WHERE id = $1 FOR UPDATE`) dentro de uma transação, mais **ocupação derivada** por contagem (`COUNT(*)` de ingressos `PENDING` e `CONFIRMED` do evento). `purchaseTicket` trava o evento, confere se está à venda, conta a ocupação e só então insere o ingresso e o job de pagamento; a lotação é lida já com o lock, então nunca se vende além dela (R07). A mesma trava (`withEventLock`, `src/server/tickets/lock.ts`) protege toda escrita que mexe em vagas: edição de lotação (verificação e gravação na mesma transação), transição de recusa no worker e, nas próximas features, cancelamento e check-in.

**Por quê:** como a ocupação é sempre calculada a partir dos ingressos, não existe contador separado que possa divergir (recusa, estorno e cancelamento só mudam o status). O lock é por evento, então eventos diferentes não se bloqueiam, e a contenção de um mesmo evento pequeno é desprezível (30 compras simultâneas terminam em milissegundos).

**Alternativas descartadas:** contador atômico `UPDATE ... WHERE occupied < capacity` (mais rápido, mas exige manter o contador em sincronia em cada transição); isolamento `SERIALIZABLE` com retry (mais complexo e gera falhas que o chamador precisa tratar); restrição de unicidade por vaga numerada (exigiria modelar assentos).

**Prova:** `tests/integration/tickets.test.ts` dispara 30 `purchaseTicket` em paralelo para um evento de lotação 5, em duas rodadas, e exige exatamente 5 sucessos, 25 `SoldOutError` e ocupação 5; outro teste corre edição de lotação contra compra e exige que exatamente uma das duas vença. O pool do banco comporta 20 conexões (`max` em `src/server/db-url.ts`) e as transações têm `maxWait` e `timeout` de 10 s. As consultas SQL cruas respeitam o schema de teste via `search_path` da conexão (sem isso o lock cairia no schema errado e o teste de concorrência acusaria overbooking).

## Gateway de pagamento assíncrono

A compra retorna sem esperar o gateway: o ingresso nasce `PENDING` (ocupando vaga) e um registro `PaymentJob` guarda o resultado e o prazo decididos no momento da compra pela tabela da seção 5 do PRD (final do cartão → aprova/recusa e faixa de 2–5 s ou 30–40 s; qualquer outro final recusa em 2–5 s). O número completo do cartão nunca é gravado, apenas os 4 últimos dígitos.

**Fila em tabela + worker** (`scripts/worker.mjs`, `npm run worker`; iniciado por `npm run up`, encerrado por `npm run down`, com PID em `.run/worker.pid`): a cada 100 ms pega um job vencido com `SELECT ... FOR UPDATE SKIP LOCKED` numa transação, trava o evento, aplica a transição **condicional** (`UPDATE "Ticket" SET status = ... WHERE id = $1 AND status = 'PENDING'`) e marca o job como processado. Consequências: (1) uma resposta tardia para um ingresso que já não está pendente (cancelado, estornado) vira no-op, sem mexer em status, vagas nem receita; (2) como os jobs ficam no banco, sobrevivem a reinício do processo e cada ingresso recebe no máximo uma transição, mesmo com mais de um worker (`SKIP LOCKED`); (3) o worker reporta um heartbeat por segundo em `WorkerHeartbeat`, exibido em `/api/health` (`worker: "ok"|"down"`), e `npm run up` só termina quando ele está saudável. `npm run gates` sobe um worker próprio para os E2E.

**Escala de tempo:** `GATEWAY_DELAY_SCALE` multiplica os prazos sorteados (padrão 1; os testes de integração usam 0 para jobs já vencidos). Um E2E usa os atrasos padrão e exige o final 0001 confirmado em até 5 s.

**Alternativas descartadas:** `setTimeout` em memória (perde jobs no reinício); BullMQ/Redis (mais um container sem ganho no MVP). O polling de 100 ms cabe na janela: o sorteio da faixa rápida usa 2–4 s (dentro dos 2–5 s do PRD), de modo que atraso + poll + transação ficam abaixo de 5 s.

## Isolamento do avaliador

A avaliação de cada feature é feita por um agente diferente do implementador, em sessão separada ou como subagente novo **com contexto vazio**. O avaliador recebe apenas o contrato da feature (`docs/contracts/`), o ambiente (os comandos acima) e o commit a avaliar; não vê o histórico da implementação. O resultado vai para um relatório novo e imutável em `docs/reports/`.
