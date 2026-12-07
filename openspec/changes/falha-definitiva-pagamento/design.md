## Context

O worker do gateway (`scripts/worker-core.mjs`, F03 D3) processa `PaymentJob` vencidos com `FOR UPDATE SKIP LOCKED`, trava o evento e aplica a transição condicional (`WHERE status = 'PENDING'`). Em erro, a transação é desfeita e a falha é registrada em statement separado, com `attempts + 1` e backoff. Depois de `MAX_ATTEMPTS = 5`, o job recebe `processedAt` e é pulado, mas o ingresso continua `PENDING` e segura a vaga para sempre.

O gateway é simulado: o resultado (`outcome`) e o prazo são decididos na compra e gravados no job. Hoje não há fronteira explícita entre "enviar a cobrança" e "receber a resposta", então não dá para distinguir uma falha que certamente não cobrou de uma que pode ter cobrado.

Restrições:
- R08 e R11 do PRD não mudam.
- A ordem de locks é evento antes de ingressos (handoff F03).
- `cancelEvent` (F04) não trava `PaymentJob`.
- O painel e a API não mudam.

## Goals / Non-Goals

**Goals:**
- A quinta falha definitiva libera exatamente uma vaga, na mesma transação da recusa.
- Uma falha incerta nunca libera vaga sem reconciliação.
- O cancelamento concorrente prevalece (R11).
- O processamento é idempotente: reprocessar não libera vaga nem mexe em ingresso fora de `PENDING`.
- O motivo interno distingue a falha técnica da recusa do gateway.

**Non-Goals:**
- Expor o motivo na UI, na API ou no painel.
- Notificar o comprador.
- Painel de operação para jobs em reconciliação.
- Mudar prazos e resultados da tabela do simulador (seção 5 do PRD).
- Gateway real.

## Decisions

### D1. Fronteira explícita do gateway simulado
Criar `scripts/gateway-sim.mjs` com duas operações:
- `charge(job)`: registra a cobrança e devolve o resultado do `outcome`;
- `getChargeStatus(jobId)`: devolve `approved`, `declined`, `not_found` ou `unknown`.

O registro da cobrança fica numa tabela própria, `GatewayCharge (jobId PK, result, createdAt)`, que funciona como o "lado do gateway". Assim a reconciliação consulta uma fonte separada do ticket.

Os testes injetam falhas por um hook (`faults`) em dois pontos:
- **antes de `charge` gravar:** falha definitiva, porque a cobrança não existe;
- **depois de gravar, sem resposta:** falha incerta (timeout), porque a cobrança pode existir.

Em produção simulada, sem faults, o comportamento é o mesmo de hoje.

Alternativa descartada: inferir a certeza pelo `outcome` gravado no job. Isso confunde "o que o gateway decidiria" com "o que o gateway registrou" e não exercita a reconciliação.

### D2. Classificação de falhas
Cada erro do processamento é classificado:
- `DefinitiveGatewayError`, ou erro antes da chamada ao gateway: **definitiva**;
- `GatewayTimeoutError`, ou erro depois do envio sem resposta: **incerta**;
- erro de banco depois de `charge` ter respondido: **incerta**, porque a cobrança existe.

O job guarda `attempts`, `uncertainFailures` e `lastError`. Na dúvida, a falha é incerta: o erro conservador é manter a vaga, não liberá-la.

### D3. Transação de esgotamento
Quando `attempts` chega a 5, o mesmo statement que registra a falha não decide nada. O job passa para `state`:
- `EXHAUSTED_DEFINITIVE`, se `uncertainFailures = 0`;
- `RECONCILING`, se houve alguma falha incerta.

Um passo do worker processa os jobs `EXHAUSTED_DEFINITIVE` numa transação própria, na ordem:
1. `SELECT ... FOR UPDATE SKIP LOCKED` no job (`state = 'EXHAUSTED_DEFINITIVE'`).
2. Lock do evento (`FOR UPDATE`).
3. `UPDATE "Ticket" SET status = 'DECLINED', "declineReason" = 'RETRIES_EXHAUSTED' WHERE id = $1 AND status = 'PENDING' AND EXISTS (evento não cancelado)`.
4. `UPDATE "PaymentJob" SET state = 'DONE', "processedAt" = now() WHERE id = $1 AND state = 'EXHAUSTED_DEFINITIVE'`.
5. `COMMIT`.

Como a vaga é derivada (contagem de `PENDING` + `CONFIRMED`), a recusa libera exatamente uma vaga. Como o job sai do estado, a transição acontece uma vez só.

### D4. Reconciliação
Jobs em `RECONCILING` são processados pelo mesmo laço, com backoff (`dueAt`). Na mesma ordem de locks (job, evento), o worker chama `getChargeStatus` e age conforme o resultado:
- `approved`: `CONFIRMED`, condicional a `PENDING` e evento não cancelado;
- `declined`: `DECLINED` com `GATEWAY_DECLINED`;
- `not_found`: `DECLINED` com `RETRIES_EXHAUSTED`;
- `unknown` ou erro: o job volta a `RECONCILING`, com `dueAt` adiado e backoff de até 30 s, e o ingresso continua pendente.

Não há limite de reconciliações: um resultado incerto nunca vira recusa por cansaço.

### D5. Cancelamento concorrente
`cancelEvent` trava o evento e muda `PENDING` para `CANCELLED`. A transação de esgotamento ou reconciliação também trava o evento antes de tocar o ingresso, então as duas são serializadas:
- se o cancelamento vem primeiro, o `UPDATE` condicional encontra o ingresso `CANCELLED` (0 linhas) e o job vai para `DONE` sem efeito;
- se o esgotamento vem primeiro, o cancelamento encontra o ingresso já `DECLINED` e não o altera, porque recusados mantêm o status (AC-04.2).

A condição "evento não cancelado" no `UPDATE` cobre leituras fora de ordem.

### D6. Modelo de dados
Migração:
- enum `DeclineReason { GATEWAY_DECLINED, RETRIES_EXHAUSTED }`;
- `Ticket.declineReason DeclineReason?`;
- enum `PaymentJobState { QUEUED, EXHAUSTED_DEFINITIVE, RECONCILING, DONE }`;
- em `PaymentJob`: `state` (padrão `QUEUED`), `uncertainFailures Int @default(0)` e `lastError String?`;
- tabela `GatewayCharge`.

Backfill:
- jobs com `processedAt` preenchido viram `DONE`;
- jobs abandonados pela regra antiga (`attempts >= 5` com ticket `PENDING`) viram `RECONCILING`, porque não se sabe se as falhas foram definitivas.

## Risks / Trade-offs

- **Ingresso pendente indefinidamente em reconciliação contínua.** É aceito: segurar a vaga é o lado seguro. O caso fica visível no log do worker e em `lastError`.
- **Classificação errada de um erro como definitivo.** Mitigado pela regra "na dúvida, incerta" e por testes de cada ponto de injeção.
- **Mais estados no job.** Mitigado por um único laço que processa os três estados ativos e por testes de reprocessamento com dois workers.

## Migration Plan

1. Aplicar a migração (`prisma migrate deploy`, já executado por `npm run up`) com o backfill do D6.
2. Implantar o worker novo. Jobs `QUEUED` seguem o fluxo atual.
3. Rollback: as colunas novas são aditivas, mas o worker antigo ignora `state` e escolhe jobs só por `processedAt IS NULL`. Jobs em `EXHAUSTED_DEFINITIVE` ou `RECONCILING` (sempre com `processedAt` nulo) seriam retomados como cobrança comum e, ao falhar de novo, abandonados com o ingresso pendente. Antes de voltar ao worker antigo, marque os jobs não-`QUEUED` como processados (`UPDATE "PaymentJob" SET "processedAt" = now() WHERE state <> 'QUEUED' AND "processedAt" IS NULL`), aceitando que os ingressos desses jobs ficam pendentes como na regra antiga; sem esse passo o rollback não é seguro.
4. Avançar de novo depois de um rollback: refaça o backfill do D6 (`state = DONE` para os jobs com `processedAt` preenchido; os abandonados com ingresso `PENDING` voltam a `RECONCILING`), pois o worker antigo conclui jobs sem atualizar `state`.

## Open Questions

(nenhuma)
