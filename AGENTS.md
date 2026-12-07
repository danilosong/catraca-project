# AGENTS.md — Catraca

Regras de trabalho para qualquer agente (Codex, Claude Code, Gemini CLI, Cursor) ou pessoa neste repositório. Escrito em português (pt-BR).

## Regras

1. **Fonte de verdade é o PRD** (`docs/PRD_Catraca.md`). Em caso de conflito entre qualquer artefato e o PRD, vale o PRD.
2. **Uma change OpenSpec por feature** (F01–F07), implementada na ordem das waves do PRD (seção 3). Cada change fica em `openspec/changes/<change>/` com proposal, design, specs e tasks.
3. **Implemente com `/openspec-apply-change`**: siga o `tasks.md`, marque o checkbox só depois de implementar e verificar a tarefa. Não edite proposal, design ou specs durante a implementação; se algo estiver errado, atualize a change em separado.
4. **Relatórios de avaliação são imutáveis**: nunca edite um arquivo de `docs/reports/` após o commit que o criou. Falhou, corrija e avalie de novo em um novo relatório.
5. **Avaliação independente**: quem avalia é um agente diferente do implementador, em sessão separada ou subagente novo com **contexto vazio**, recebendo apenas o contrato (`docs/contracts/`), o ambiente e o commit a avaliar.
6. **Commits pequenos e frequentes**, com mensagens no formato `tipo(escopo): resumo` (ex.: `feat(f01): ...`). Um assunto por commit.
7. **Os gates devem passar antes de abrir PR** (`npm run gates` com código 0). Não desative, pule nem enfraqueça testes para passar.
8. **F04 e F05 correm em paralelo** (wave 4), cada uma em sua própria branch e worktree a partir da mesma base após F03. O primeiro commit de cada PR deve ser anterior ao último commit do outro. Combine antes os pontos de extensão usados. Cada worktree paralela deve usar `COMPOSE_PROJECT_NAME`, `DB_PORT`, `WEB_PORT` e `E2E_PORT` próprios (ex.: `COMPOSE_PROJECT_NAME=catraca-f05 DB_PORT=5434 WEB_PORT=3002 E2E_PORT=3102`), para não colidir em containers, volume e portas; `up`, `down` e `gates` respeitam essas variáveis.
9. Atualize `docs/tracking.md` (status e caminho do relatório mais recente) ao mudar o estado de uma feature.
10. Não commite segredos nem `.env`; os padrões de desenvolvimento estão em `.env.example`.

## Comandos oficiais

| Comando | Efeito |
|---|---|
| `npm run up` | Sobe o ambiente completo: banco (Docker), migrações, seed, build e web. Idempotente. |
| `npm run down` | Derruba web e containers do projeto e confere que as portas ficaram livres. Idempotente. |
| `npm run gates` | Roda lint, typecheck, vitest (unit e integração) e Playwright (E2E, porta 3100 ou `E2E_PORT`); código ≠ 0 em qualquer falha. |
| `npm run official-flow` | Automatiza os passos 1 a 17 do roteiro oficial (PRD seção 10) contra o ambiente padrão e chama `check-artifacts` como passo 18. Leva alguns minutos; fora dos gates. `--skip-gates` pula só os gates do passo 17; o passo 18 usa `check-artifacts --strict`, e `--relaxed` aceita a F07 "em avaliação" (com aviso, sem valer como aceite final). |
| `npm run check-artifacts` | Confere README, PRD (IDs AC/CX), contratos, relatórios (formato e integridade pelo git), tracking, `AGENTS.md` e PRs paralelos. Aceita a F07 "em avaliação" sem relatório; `-- --strict` exige F01 a F07 concluídas. |

## Endereços e portas

- Web: http://localhost:3000 (`WEB_PORT`)
- API de parceiros (`$API`): http://localhost:3000 — rotas em `/api/partner/...`; saúde em http://localhost:3000/api/health
- PostgreSQL: localhost:5432 (`DB_PORT`), usuário/senha/banco `catraca`
- E2E (somente nos gates): http://localhost:3100 (`E2E_PORT`)
- Contas de seed (senha `catraca123`): `organizador.a@catraca.local`, `organizador.b@catraca.local`, `participante@catraca.local`
- Chave de parceiro de teste: `catraca-partner-test-key`

## Mapa de artefatos

| Caminho | Conteúdo |
|---|---|
| `docs/PRD_Catraca.md` | PRD: requisitos, critérios de aceite (AC/CX), roteiro de validação |
| `openspec/changes/` | Changes OpenSpec em andamento, uma por feature (proposal, design, specs, tasks) |
| `openspec/changes/archive/` | Changes concluídas e arquivadas |
| `openspec/specs/` | Specs vigentes sincronizadas das changes |
| `docs/contracts/` | Contrato de cada feature: pré-requisitos, verificações e mapa critério → verificação |
| `docs/reports/` | Relatórios de avaliação independente (imutáveis após o commit de criação) |
| `docs/handoff/` | Notas de passagem entre features (serviços e pontos de extensão) |
| `docs/tracking.md` | Estado de cada feature e caminho do relatório mais recente |

## Estrutura do código

`app/` (páginas e rotas: vitrine `/`, `/eventos/[id]`, gestão `/gestao/**`), `src/server/` (env, db, auth, events), `src/components/` (inclui `gestao/`), `prisma/` (schema, migrações, seed), `scripts/` (up, down, gates), `tests/unit`, `tests/integration`, `tests/e2e`.
