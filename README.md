<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/hero-dark.svg">
    <img src="docs/assets/readme/hero-light.svg" alt="Catraca: venda de ingressos para pequenos eventos" width="100%">
  </picture>
</p>

<p align="center">
  <b>Visitantes encontram eventos, participantes compram, organizadores gerenciam vendas e entrada, parceiros vendem pela API.</b><br>
  Os dois canais compartilham a mesma lotação e o mesmo ciclo de vida dos ingressos.<br>
  O requisito completo está em <a href="docs/PRD_Catraca.md"><code>docs/PRD_Catraca.md</code></a>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-F01%E2%80%93F07%20conclu%C3%ADdas-16a34a?style=flat-square" alt="Status: F01 a F07 concluídas">
  <img src="https://img.shields.io/badge/testes-250%20vitest%20%2B%2047%20E2E-16a34a?style=flat-square" alt="Testes: 250 vitest e 47 E2E">
  <img src="https://img.shields.io/badge/roteiro%20oficial-18%2F18-16a34a?style=flat-square" alt="Roteiro oficial 18 de 18">
  <br>
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Prisma-7-2D3748?style=flat-square&logo=prisma&logoColor=white" alt="Prisma 7">
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16">
  <img src="https://img.shields.io/badge/Docker-compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest">
  <img src="https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white" alt="Playwright">
</p>

<p align="center">
  <a href="#como-rodar">Como rodar</a> ·
  <a href="#endereços-portas-e-variáveis">Endereços</a> ·
  <a href="#credenciais-de-seed">Credenciais</a> ·
  <a href="#mapa-do-prd-e-dos-artefatos">Artefatos</a> ·
  <a href="#fluxo-do-ingresso">Fluxo do ingresso</a> ·
  <a href="#stack-e-decisões">Decisões</a> ·
  <a href="#funcionalidades">Funcionalidades</a> ·
  <a href="#prs">PRs</a> ·
  <a href="#regras-de-entrega">Regras de entrega</a>
</p>

**Progresso do projeto** · números conferidos com [`docs/tracking.md`](docs/tracking.md) e com `npm run check-artifacts -- --strict`

```text
F01 Ambiente e acesso                 ████████████████████  100%  concluída (wave 1)
F02 Eventos e vitrine                 ████████████████████  100%  concluída (wave 2)
F03 Ingressos, vagas e pagamento      ████████████████████  100%  concluída (wave 3)
F04 Cancelamento                      ████████████████████  100%  concluída (wave 4, paralela com F05)
F05 API de parceiros                  ████████████████████  100%  concluída (wave 4, paralela com F04)
F06 Check-in                          ████████████████████  100%  concluída (wave 5)
F07 Painel                            ████████████████████  100%  concluída (wave 6)
Change complementar                   ████████████████████  100%  falha-definitiva-pagamento (concluída)
Roteiro oficial (PRD seção 10)        ████████████████████  100%  (18 de 18 passos)
Verificações de artefatos (--strict)  ████████████████████  100%  (247 ok, 0 falhas)
```

> [!NOTE]
> Estado: as sete features (F01 a F07) estão implementadas; o estado de cada uma e o relatório de avaliação mais recente ficam em [`docs/tracking.md`](docs/tracking.md). Ambiente local com seed, cadastro/login e papéis (F01); eventos e vitrine (F02); compra, vagas e pagamento simulado assíncrono (F03); cancelamento (F04); API de parceiros (F05); check-in (F06); painel de vendas e operação por evento (F07).

<table>
  <tr>
    <td width="25%" valign="top">
      <h3>🎟️ Lotação garantida</h3>
      Lock de linha por evento e ocupação derivada por contagem: 30 compras simultâneas para 5 vagas resultam em exatamente 5 ingressos (R07).
    </td>
    <td width="25%" valign="top">
      <h3>⏱️ Gateway assíncrono resiliente</h3>
      Fila em tabela com worker, <code>SKIP LOCKED</code>, falha definitiva e reconciliação quando o resultado do gateway é incerto.
    </td>
    <td width="25%" valign="top">
      <h3>❌ Cancelamento atômico</h3>
      Confirmados viram estornados e pendentes viram cancelados; respostas tardias do gateway viram no-op (R11).
    </td>
    <td width="25%" valign="top">
      <h3>🔍 Avaliação independente</h3>
      Cada feature é avaliada por um agente de contexto vazio, com relatórios imutáveis e conferência automática de artefatos.
    </td>
  </tr>
</table>

## Pré-requisitos

- Linux ou macOS (no Windows, use WSL)
- Docker com `docker compose`
- Git
- Node.js LTS 22.12+, 24 ou 26, ou mais recente (`^22.12.0 || ^24.0.0 || >=26.0.0`; validado no 26). O Node 20 não é suportado: o Vitest dos gates exige 22.12+, e `up`/`gates` param com mensagem clara em versão não suportada.

Nada mais precisa ser instalado: o banco roda em container e não é necessário criar `.env`.

## Como rodar

```bash
npm run up      # sobe banco, migrações, seed, worker do gateway, build e web (idempotente)
npm run down    # derruba web, worker e containers e confere que as portas ficaram livres
npm run gates   # lint, typecheck, vitest (unit + integração) e Playwright (E2E)

npm run official-flow    # roteiro oficial de validação (PRD seção 10), passos 1 a 17 automatizados + passo 18
npm run check-artifacts  # confere README, PRD, contratos, relatórios, tracking, AGENTS.md e PRs
```

| Comando | Efeito |
|---|---|
| `npm run up` | Sobe banco, migrações, seed, worker do gateway, build e web (idempotente) |
| `npm run down` | Derruba web, worker e containers e confere que as portas ficaram livres |
| `npm run gates` | Lint, typecheck, vitest (unit + integração) e Playwright (E2E) |
| `npm run official-flow` | Roteiro oficial de validação (PRD seção 10) |
| `npm run check-artifacts` | Confere README, PRD, contratos, relatórios, tracking, AGENTS.md e PRs |

> [!TIP]
> O primeiro `npm run gates` baixa o Chromium do Playwright (~150 MB, requer internet); nas execuções seguintes a etapa é instantânea. Para instalar antes: `npx playwright install chromium`.
> Os gates não derrubam um ambiente que já estava ativo por `npm run up`; o E2E usa a porta 3100 e um build separado (`.next-gates`).

## Endereços, portas e variáveis

| O quê | Valor |
|---|---|
| Web (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 — as rotas ficam em `$API/api/partner/...` (ex.: `curl -H "X-Api-Key: catraca-partner-test-key" http://localhost:3000/api/partner/events`) |
| Saúde | http://localhost:3000/api/health (`{"status":"ok","db":"ok","worker":"ok",...}`; `worker` é `down` se o heartbeat do gateway tem mais de 5 s) |
| PostgreSQL | `localhost:5432` (usuário, senha e banco `catraca`) |
| E2E (somente gates) | http://localhost:3100 (`E2E_PORT`) |

Variáveis opcionais (padrões em `.env.example`):

| Variável | Padrão e uso |
|---|---|
| `WEB_PORT` | 3000 |
| `DB_PORT` | 5432 |
| `DATABASE_URL`, `APP_URL`, `SESSION_SECRET`, `PARTNER_API_KEY` | valores de desenvolvimento em `.env.example` |
| `APP_TIMEZONE` | fuso das datas de eventos, padrão `America/Sao_Paulo` |
| `GATEWAY_DELAY_SCALE` | multiplicador dos prazos do gateway simulado, padrão 1; só para testes |

Exemplo: `WEB_PORT=3001 npm run up`. Se uma porta estiver ocupada, `up` falha com mensagem clara.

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

- PRD: [`docs/PRD_Catraca.md`](docs/PRD_Catraca.md) — critérios de aceite (seção 4), integração entre features (seção 7), processo de avaliação (seção 9) e roteiro de validação (seção 10).
- Regras para agentes e mapa completo de artefatos: [`AGENTS.md`](AGENTS.md).
- Brief original do desafio (fonte do PRD): [`docs/Desafio_Catraca_Full_Cycle.md`](docs/Desafio_Catraca_Full_Cycle.md).
- Estado do projeto: [`docs/tracking.md`](docs/tracking.md) · Handoffs entre features: `docs/handoff/` · Specs vigentes consolidadas: `openspec/specs/`.

Artefatos de cada feature (spec = `proposal.md` + `specs/` + `design.md`; plano = `tasks.md`; todas as changes estão arquivadas em `openspec/changes/archive/`):

| Feature | Spec e plano | Contrato | Relatório mais recente |
|---|---|---|---|
| F01 Ambiente e acesso | [`2026-12-06-f01-ambiente-e-acesso/`](openspec/changes/archive/2026-12-06-f01-ambiente-e-acesso/) | [`F01.md`](docs/contracts/F01.md) | [`F01-20261206-1548`](docs/reports/F01-20261206-1548-claude-code.md) |
| F02 Eventos e vitrine | [`2026-12-06-f02-eventos-e-vitrine/`](openspec/changes/archive/2026-12-06-f02-eventos-e-vitrine/) | [`F02.md`](docs/contracts/F02.md) | [`F02-20261206-1624`](docs/reports/F02-20261206-1624-claude-code.md) |
| F03 Ingressos, vagas e pagamento | [`2026-12-06-f03-ingressos-vagas-e-pagamento/`](openspec/changes/archive/2026-12-06-f03-ingressos-vagas-e-pagamento/) | [`F03.md`](docs/contracts/F03.md) | [`F03-20261206-1837`](docs/reports/F03-20261206-1837-claude-code.md) |
| F04 Cancelamento | [`2026-12-06-f04-cancelamento/`](openspec/changes/archive/2026-12-06-f04-cancelamento/) | [`F04.md`](docs/contracts/F04.md) | [`F04-20261206-1908`](docs/reports/F04-20261206-1908-claude-code.md) |
| F05 API de parceiros | [`2026-12-06-f05-api-de-parceiros/`](openspec/changes/archive/2026-12-06-f05-api-de-parceiros/) | [`F05.md`](docs/contracts/F05.md) | [`F05-20261206-1904`](docs/reports/F05-20261206-1904-claude-code.md) |
| F06 Check-in | [`2026-12-06-f06-check-in/`](openspec/changes/archive/2026-12-06-f06-check-in/) | [`F06.md`](docs/contracts/F06.md) | [`F06-20261206-1953`](docs/reports/F06-20261206-1953-claude-code.md) |
| F07 Painel | [`2026-12-06-f07-painel/`](openspec/changes/archive/2026-12-06-f07-painel/) | [`F07.md`](docs/contracts/F07.md) | [`F07-20261206-2104`](docs/reports/F07-20261206-2104-claude-code.md) |

## Fluxo do ingresso

```mermaid
stateDiagram-v2
    [*] --> pending: compra (vitrine ou API) ocupa vaga
    pending --> confirmed: gateway aprova
    pending --> declined: gateway recusa (libera vaga)
    pending --> cancelled: evento cancelado
    confirmed --> refunded: evento cancelado
    confirmed --> confirmed: check-in grava checkedInAt (status não muda)
    declined --> [*]
    cancelled --> [*]
    refunded --> [*]
```

Ordem das features e das waves (F04 e F05 correm em paralelo):

```mermaid
flowchart LR
    F01[F01 Ambiente e acesso] --> F02[F02 Eventos e vitrine] --> F03[F03 Ingressos, vagas e pagamento]
    F03 --> F04[F04 Cancelamento]
    F03 --> F05[F05 API de parceiros]
    F04 --> F06[F06 Check-in]
    F05 --> F06
    F06 --> F07[F07 Painel]
```

## Stack e decisões

Next.js (App Router, TypeScript) full-stack + Prisma 7 + PostgreSQL 16 em container.

- **Um processo só** para web e API (Server Components/Actions e Route Handlers): menos peças para subir, um único contrato e testes E2E contra o mesmo processo avaliado.
- **PostgreSQL em Docker** garante transações e restrições reais para as features de concorrência; o app roda com Node no host, o que torna o `up` rápido.
- **Sessões em banco** com cookie opaco `catraca_session` (HttpOnly, SameSite=Lax), invalidadas no logout; senhas com bcrypt.
- **Autorização em duas camadas**: `proxy.ts` filtra ausência de sessão e os guards (`requireRole`) no servidor são a barreira real.
- Scripts de orquestração em Node (`scripts/*.mjs`) para funcionar igual em Linux e macOS sem dependências extras.

Detalhes e alternativas descartadas: `openspec/changes/archive/2026-12-06-f01-ambiente-e-acesso/design.md`.

## Funcionalidades

### Painel do evento

Na gestão do evento (`/gestao/eventos/<id>`), a seção "Painel" mostra ao organizador proprietário seis indicadores, somando vitrine e API:

| Indicador | Significado |
|---|---|
| **Confirmados** | Inclusive os que fizeram check-in |
| **Pendentes** | Ingressos aguardando o gateway |
| **Check-ins** | Confirmados com entrada registrada |
| **Vagas disponíveis** | Lotação menos pendentes e confirmados; zero em evento cancelado |
| **Receita** | Soma, em reais, dos preços registrados na compra dos ingressos atualmente confirmados; pendente ocupa vaga mas não soma |
| **Estornados** | Ingressos estornados pelo cancelamento do evento |

Os números vêm de uma única consulta agregada (`getEventDashboard`, `src/server/dashboard/service.ts`), com a mesma regra de vagas de `getAvailability`; outro organizador recebe 404 e nenhum número. Atualize a página para ver mudanças.

### API de parceiros

Autenticação pelo cabeçalho `X-Api-Key` (chave de teste `catraca-partner-test-key`); erros no formato `{"error":"código"}`.

| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | `200` lista de eventos à venda com `availableSeats` | `401 unauthorized` |
| `POST /api/partner/events/{eventId}/purchases` (`{ "buyerEmail", "cardNumber" }`) | `202 { ticketId, code, status: "pending" }` | `401`, `422 invalid_request`, `404 event_not_available`, `409 sold_out` |
| `GET /api/partner/tickets/{ticketId}` | `200 { ticketId, code, eventId, status, checkedIn }` | `401`, `404 ticket_not_found` |

Carga concorrente: `node scripts/partner-load.mjs --event <id> [--n 30] [--expect-ok 5] [--expect-conflict 25]` dispara N compras simultâneas, imprime `{ byStatus, accepted, ok }` e sai com código 1 se a contagem divergir. Detalhes em `docs/handoff/F05.md`.

### Check-in

Na gestão do evento (`/gestao/eventos/<id>`), o organizador proprietário informa o código do ingresso (a entrada é normalizada: espaços e minúsculas) e recebe a mensagem da primeira condição verdadeira: "Ingresso inválido para este evento" (inexistente ou de outro evento), "Evento cancelado", "Ingresso não confirmado", "Ingresso já utilizado" ou "Entrada liberada". Vale para ingressos da vitrine e da API. A liberação grava `Ticket.checkedInAt` uma única vez (`UPDATE ... WHERE status = 'CONFIRMED' AND checkedInAt IS NULL` sob o lock do evento), sem alterar o status; a consulta do parceiro passa a mostrar `checkedIn: true`. Em evento cancelado a gestão mostra "Evento cancelado" no lugar do campo; outro organizador recebe 404 e nada é registrado. O código `ZZZZZZZZ` é reservado e nunca é gerado (serve como código inválido nos roteiros). Código em `src/server/checkin/` (`decide.ts` é a função pura de decisão); detalhes em `docs/handoff/F06.md`.

## Controle de concorrência

**Mecanismo:** lock de linha no evento (`SELECT ... FROM "Event" WHERE id = $1 FOR UPDATE`) dentro de uma transação, mais **ocupação derivada** por contagem (`COUNT(*)` de ingressos `PENDING` e `CONFIRMED` do evento). `purchaseTicket` trava o evento, confere se está à venda, conta a ocupação e só então insere o ingresso e o job de pagamento; a lotação é lida já com o lock, então nunca se vende além dela (R07). A mesma trava (`withEventLock`, `src/server/tickets/lock.ts`) protege toda escrita que mexe em vagas: edição de lotação (verificação e gravação na mesma transação), transição de recusa no worker e, nas próximas features, cancelamento e check-in.

**Por quê:** como a ocupação é sempre calculada a partir dos ingressos, não existe contador separado que possa divergir (recusa, estorno e cancelamento só mudam o status). O lock é por evento, então eventos diferentes não se bloqueiam, e a contenção de um mesmo evento pequeno é desprezível (30 compras simultâneas terminam em milissegundos).

**Alternativas descartadas:** contador atômico `UPDATE ... WHERE occupied < capacity` (mais rápido, mas exige manter o contador em sincronia em cada transição); isolamento `SERIALIZABLE` com retry (mais complexo e gera falhas que o chamador precisa tratar); restrição de unicidade por vaga numerada (exigiria modelar assentos).

**Prova:** `tests/integration/tickets.test.ts` dispara 30 `purchaseTicket` em paralelo para um evento de lotação 5, em duas rodadas, e exige exatamente 5 sucessos, 25 `SoldOutError` e ocupação 5; outro teste corre edição de lotação contra compra e exige que exatamente uma das duas vença. O pool do banco comporta 20 conexões (`max` em `src/server/db-url.ts`) e as transações têm `maxWait` e `timeout` de 10 s. As consultas SQL cruas respeitam o schema de teste via `search_path` da conexão (sem isso o lock cairia no schema errado e o teste de concorrência acusaria overbooking).

## Gateway de pagamento assíncrono

A compra retorna sem esperar o gateway: o ingresso nasce `PENDING` (ocupando vaga) e um registro `PaymentJob` guarda o resultado e o prazo decididos no momento da compra pela tabela da seção 5 do PRD (final do cartão → aprova/recusa e faixa de 2–5 s ou 30–40 s; qualquer outro final recusa em 2–5 s). O número completo do cartão nunca é gravado, apenas os 4 últimos dígitos.

**Fila em tabela + worker** (`scripts/worker.mjs`, `npm run worker`; iniciado por `npm run up`, encerrado por `npm run down`, com PID em `.run/worker.pid`): a cada 100 ms pega um job vencido com `SELECT ... FOR UPDATE SKIP LOCKED` numa transação, trava o evento, aplica a transição **condicional** (`UPDATE "Ticket" SET status = ... WHERE id = $1 AND status = 'PENDING'`) e marca o job como processado. Consequências: (1) uma resposta tardia para um ingresso que já não está pendente (cancelado, estornado) vira no-op, sem mexer em status, vagas nem receita; (2) como os jobs ficam no banco, sobrevivem a reinício do processo e cada ingresso recebe no máximo uma transição, mesmo com mais de um worker (`SKIP LOCKED`); (3) o worker reporta um heartbeat por segundo em `WorkerHeartbeat`, exibido em `/api/health` (`worker: "ok"|"down"`), e `npm run up` só termina quando ele está saudável. `npm run gates` sobe um worker próprio para os E2E.

**Falha técnica do worker (esgotamento de tentativas):** cada falha é classificada como definitiva (certeza de que não houve cobrança) ou incerta (o gateway pode ter aprovado; na dúvida, incerta). Na quinta falha, o job muda de estado: se todas foram definitivas, vai para esgotamento (`EXHAUSTED_DEFINITIVE`) e, no processamento seguinte do job, o ingresso pendente passa a recusado com o motivo interno `RETRIES_EXHAUSTED` e a vaga é liberada na mesma transação que conclui o job, sob o lock do evento (a recusa normal do gateway registra `GATEWAY_DECLINED`); se alguma foi incerta, o job entra em **reconciliação**: o worker consulta a cobrança no gateway simulado (`scripts/gateway-sim.mjs`) e confirma (aprovada), recusa (recusada ou inexistente) ou, sem resposta conclusiva, mantém o ingresso pendente e tenta de novo com backoff, sem limite de tentativas. A mudança só vale se o ingresso ainda está pendente e o evento não foi cancelado (o cancelamento prevalece, R11), e reprocessar não libera outra vaga. O motivo interno não aparece na UI, na API nem no painel (status externo `declined`). Detalhes em `docs/handoff/F03.md`; contrato em `docs/contracts/falha-definitiva-pagamento.md`.

**Escala de tempo:** `GATEWAY_DELAY_SCALE` multiplica os prazos sorteados (padrão 1; os testes de integração usam 0 para jobs já vencidos). Um E2E usa os atrasos padrão e exige o final 0001 confirmado em até 5 s.

**Alternativas descartadas:** `setTimeout` em memória (perde jobs no reinício); BullMQ/Redis (mais um container sem ganho no MVP). O polling de 100 ms cabe na janela: o sorteio da faixa rápida usa 2–4 s (dentro dos 2–5 s do PRD), de modo que atraso + poll + transação ficam abaixo de 5 s.

## Isolamento do avaliador

A avaliação de cada feature é feita por um agente diferente do implementador, em sessão separada ou como subagente novo **com contexto vazio**. O avaliador recebe apenas o contrato da feature (`docs/contracts/`), o ambiente (os comandos acima) e o commit a avaliar; não vê o histórico da implementação. O resultado vai para um relatório novo e imutável em `docs/reports/`.

## Roteiro oficial e conferência de artefatos

- `npm run official-flow` executa os 18 passos do roteiro da seção 10 do PRD contra o ambiente padrão: os passos 1 a 17 (HTTP, Playwright e os atrasos reais do gateway, inclusive as esperas de 45 s, as duas baterias de 30 compras e os gates) e o passo 18 por `check-artifacts`. Use num clone limpo, sem nada rodando nas portas padrão; leva alguns minutos e fica fora de `npm run gates`. `-- --skip-gates` pula só os gates do passo 17. O passo 18 roda `check-artifacts --strict` (F01 a F07 concluídas); `-- --relaxed` o roda sem `--strict`, para antes da avaliação da F07 (tracking "em avaliação"), imprime AVISO e termina com "ROTEIRO: OK (18/18, modo relaxado: tracking da F07 não exigido)", que não vale como aceite final. O roteiro manual do PRD continua sendo o aceite oficial.
- `npm run check-artifacts` valida: README (pré-requisitos, comandos, endereços, credenciais, chave, mapa, PRs e justificativas), IDs de AC e CX do PRD e a atribuição de cada CX a um contrato, o mapeamento de cada critério nos contratos, formato e veredito dos relatórios e sua integridade (o histórico do git de cada relatório tem só o commit de criação), `AGENTS.md`, tracking e os PRs paralelos mergeados com commits sobrepostos. Enquanto a F07 não foi avaliada, aceita a F07 como `em avaliação` no tracking; depois da avaliação, `npm run check-artifacts -- --strict` exige F01 a F07 `concluída`, cada uma com o relatório mais recente existente. Precisa do histórico git completo (não use clone raso).

## PRs

Todos os PRs foram mergeados na `main` pelo GitHub (`danilosong/catraca-project`):

| Feature | PR |
|---|---|
| F01 | [#1](https://github.com/danilosong/catraca-project/pull/1) |
| F02 | [#2](https://github.com/danilosong/catraca-project/pull/2) |
| F03 | [#3](https://github.com/danilosong/catraca-project/pull/3) |
| F04 | [#5](https://github.com/danilosong/catraca-project/pull/5) |
| F05 | [#4](https://github.com/danilosong/catraca-project/pull/4) |
| F06 | [#6](https://github.com/danilosong/catraca-project/pull/6) |
| F07 | [#7](https://github.com/danilosong/catraca-project/pull/7) e [#8](https://github.com/danilosong/catraca-project/pull/8) (fechamento) |
| Revisão do README | [#9](https://github.com/danilosong/catraca-project/pull/9): revisão do README contra o enunciado |
| Pagamento | [#10](https://github.com/danilosong/catraca-project/pull/10): falha definitiva e reconciliação após esgotar as tentativas do worker |
| Pagamento | [#11](https://github.com/danilosong/catraca-project/pull/11): arquiva a change `falha-definitiva-pagamento` |
| Testes E2E | [#12](https://github.com/danilosong/catraca-project/pull/12): o E2E recarrega a página a cada 500 ms ao esperar o ingresso confirmado |

## PRs paralelos

F04 (cancelamento) e F05 (API de parceiros) foram desenvolvidas em paralelo, em worktrees e branches próprias, a partir do mesmo commit base pós-F03 (`5e8ee75`):

| Feature | PR | Primeiro commit | Último commit antes do merge |
|---|---|---|---|
| F04 | [#5](https://github.com/danilosong/catraca-project/pull/5) | `7a88238` 2026-12-06 18:49:35 | `dde1e58` 2026-12-06 19:09:10 |
| F05 | [#4](https://github.com/danilosong/catraca-project/pull/4) | `970589a` 2026-12-06 18:50:35 | `b3cc821` 2026-12-06 19:04:39 |

O primeiro commit de cada PR é anterior ao último commit do outro. A F05 entrou primeiro; o PR da F04 integrou a `main` e ativou `tests/e2e/cx17.spec.ts` (CX-17: cancelamento refletido na API de parceiros), que passa com as duas features juntas.

## Regras de entrega

- Um projeto por repositório: este repositório contém só a Catraca, com tudo na branch `main`.
- Os PRs da wave paralela (F04 [#5](https://github.com/danilosong/catraca-project/pull/5) e F05 [#4](https://github.com/danilosong/catraca-project/pull/4)) continuam visíveis no GitHub com a lista de commits; as branches podem ser apagadas depois do merge sem perder a prova.
- Relatórios de avaliação são imutáveis: cada um aparece em um único commit (`git log --format="%h %ad" --date=iso -- docs/reports/<arquivo>.md`).
