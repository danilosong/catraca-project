// Núcleo do worker do gateway (D3): processa PaymentJob vencidos com FOR UPDATE SKIP LOCKED.
// Sem dependências do app: recebe um pg.Pool e é importado por scripts/worker.mjs e pelos testes.

import pg from 'pg'
import { DefinitiveGatewayError, charge, getChargeStatus } from './gateway-sim.mjs'

export const HEARTBEAT_NAME = 'gateway'
/** Nomes de schema aceitos (mesma regra de src/server/default-db-url.ts). */
export const SCHEMA_NAME_PATTERN = /^[a-z_][a-z0-9_]*$/

/** Configuração do pg.Pool do worker a partir da DATABASE_URL; lança erro para `?schema=` inválido. */
export function workerPoolConfig(databaseUrl) {
  const url = new URL(databaseUrl)
  const schema = url.searchParams.get('schema')
  url.searchParams.delete('schema')
  if (schema && !SCHEMA_NAME_PATTERN.test(schema)) throw new Error(`Nome de schema inválido: ${schema} (use minúsculas, dígitos e _)`)
  return { connectionString: url.toString(), max: 3, connectionTimeoutMillis: 10_000, ...(schema ? { options: `-c search_path=${schema}` } : {}) }
}

/**
 * Pool dedicado ao "lado do gateway" (charge e consulta): nunca disputa conexões com as transações do worker, que
 * seguram um client do pool principal enquanto falam com o gateway (senão N workers concorrentes travariam um pool de N).
 */
const gatewayPools = new WeakMap()
function gatewayPool(pool) {
  let gp = gatewayPools.get(pool)
  if (!gp) {
    gp = new pg.Pool({ ...pool.options, max: 2, idleTimeoutMillis: 2000, allowExitOnIdle: true })
    gp.on('error', () => {})
    gatewayPools.set(pool, gp)
  }
  return gp
}
/** Encerra o pool do gateway associado a `pool` (chamar antes de `pool.end()`). */
export async function closeGatewayPool(pool) {
  const gp = gatewayPools.get(pool)
  gatewayPools.delete(pool)
  if (gp) await gp.end().catch(() => {})
}

/** Falhas toleradas por job antes de esgotar as tentativas (esgotamento ou reconciliação). */
export const MAX_ATTEMPTS = 5
/** Teto do backoff da reconciliação (segundos). Não há limite de tentativas de reconciliação. */
export const RECONCILE_BACKOFF_MAX_S = 30

const RECONCILED = {
  approved: { status: 'CONFIRMED', reason: null },
  declined: { status: 'DECLINED', reason: 'GATEWAY_DECLINED' },
  not_found: { status: 'DECLINED', reason: 'RETRIES_EXHAUSTED' },
}

/** Transição condicional do ingresso, sob o lock do evento: só se ainda PENDING e o evento não está cancelado (R11). */
async function applyToTicket(client, ticketId, status, reason) {
  const upd = await client.query(
    `UPDATE "Ticket" t SET status = $2::"TicketStatus", "declineReason" = $3::"DeclineReason", "updatedAt" = now()
     WHERE t.id = $1 AND t.status = 'PENDING'
       AND EXISTS (SELECT 1 FROM "Event" e WHERE e.id = t."eventId" AND e.status <> 'CANCELLED')`,
    [ticketId, status, reason],
  )
  return upd.rowCount === 1
}

const lockEvent = (client, ticketId) =>
  client.query(`SELECT e.id FROM "Event" e JOIN "Ticket" t ON t."eventId" = e.id WHERE t.id = $1 FOR UPDATE OF e`, [ticketId])

const done = (client, id) => client.query(`UPDATE "PaymentJob" SET state = 'DONE', "processedAt" = now() WHERE id = $1`, [id])

/**
 * Processa no máximo um job vencido em sua própria transação. Retorna o job processado ou null.
 * Ordem de locks: job (SKIP LOCKED) -> evento -> ingresso, a mesma de withEventLock (evento antes de ingressos).
 * Por estado do job (`state`):
 *  - QUEUED: cobra no gateway (charge) e aplica o resultado; a transição é condicional (`status = 'PENDING'`).
 *    Falha é classificada (D2): definitiva (certeza de que não houve cobrança) ou incerta (na dúvida, incerta).
 *    Na quinta falha o job vira EXHAUSTED_DEFINITIVE (todas definitivas) ou RECONCILING (alguma incerta).
 *  - EXHAUSTED_DEFINITIVE (D3): recusa o ingresso PENDING com RETRIES_EXHAUSTED, liberando a vaga, uma única vez.
 *  - RECONCILING (D4): consulta a cobrança no gateway e aplica o resultado; `unknown` mantém pendente e reagenda.
 * Resposta para ingresso que já não está pendente (cancelado, estornado...) não altera nada; o job vai para DONE.
 * Em erro, devolve `{ failed: true, ... }` (ver o catch) em vez de lançar, para a fila seguir andando.
 * `options.faults` (só testes) injeta falhas no gateway simulado (ver gateway-sim.mjs).
 */
export async function processNextJob(pool, options = {}) {
  const faults = options.faults ?? {}
  const client = await pool.connect()
  let current = null
  try {
    await client.query('BEGIN')
    const { rows } = await client.query(
      `SELECT id, "ticketId", outcome, state FROM "PaymentJob"
       WHERE state <> 'DONE' AND "dueAt" <= now()
       ORDER BY "dueAt", id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    )
    if (rows.length === 0) {
      await client.query('COMMIT')
      return null
    }
    const job = rows[0]
    current = job
    const base = { id: job.id, ticketId: job.ticketId, outcome: job.outcome }

    if (job.state === 'EXHAUSTED_DEFINITIVE') {
      await lockEvent(client, job.ticketId)
      const applied = await applyToTicket(client, job.ticketId, 'DECLINED', 'RETRIES_EXHAUSTED')
      await done(client, job.id)
      await client.query('COMMIT')
      return { ...base, applied, phase: 'exhausted', declineReason: applied ? 'RETRIES_EXHAUSTED' : undefined }
    }

    if (job.state === 'RECONCILING') {
      await lockEvent(client, job.ticketId)
      const { rows: tk } = await client.query(`SELECT status FROM "Ticket" WHERE id = $1`, [job.ticketId])
      if (tk[0]?.status !== 'PENDING') {
        await done(client, job.id) // já saiu de PENDING (cancelado, estornado...): nada a reconciliar
        await client.query('COMMIT')
        return { ...base, applied: false, phase: 'reconcile' }
      }
      const found = await getChargeStatus(gatewayPool(pool), job.id, faults)
      const resolved = RECONCILED[found]
      if (!resolved) {
        // unknown: segue pendente (vaga ocupada) e tenta de novo com backoff; sem limite de tentativas.
        await client.query(
          `UPDATE "PaymentJob" SET attempts = attempts + 1, "lastError" = 'reconciliação sem resposta conclusiva',
             "dueAt" = now() + (LEAST(attempts + 1, $2) * interval '1 second') WHERE id = $1`,
          [job.id, RECONCILE_BACKOFF_MAX_S],
        )
        await client.query('COMMIT')
        return { ...base, applied: false, phase: 'reconcile', retryLater: true }
      }
      const applied = await applyToTicket(client, job.ticketId, resolved.status, resolved.reason)
      await done(client, job.id)
      await client.query('COMMIT')
      return { ...base, applied, phase: 'reconcile', declineReason: applied ? resolved.reason ?? undefined : undefined }
    }

    // QUEUED: sob o lock do evento, só cobra se a transição ainda puder ser aplicada (ingresso PENDING e evento não
    // cancelado); senão o job vai a DONE sem cobrar. A cobrança vai pelo pool do gateway (conexão própria, como o
    // "lado do gateway": sobrevive ao ROLLBACK desta transação) e a transição é aplicada na mesma transação.
    await lockEvent(client, job.ticketId)
    const { rows: chk } = await client.query(
      `SELECT t.status AS "ticketStatus", e.status AS "eventStatus" FROM "Ticket" t JOIN "Event" e ON e.id = t."eventId" WHERE t.id = $1`,
      [job.ticketId],
    )
    if (chk[0]?.ticketStatus !== 'PENDING' || chk[0].eventStatus === 'CANCELLED') {
      await client.query(`UPDATE "PaymentJob" SET state = 'DONE', "processedAt" = now(), attempts = attempts + 1 WHERE id = $1`, [job.id])
      await client.query('COMMIT')
      return { ...base, applied: false, phase: 'charge', skippedCharge: true }
    }
    const result = await charge(gatewayPool(pool), job, faults)
    const status = result === 'approved' ? 'CONFIRMED' : 'DECLINED'
    const applied = await applyToTicket(client, job.ticketId, status, status === 'DECLINED' ? 'GATEWAY_DECLINED' : null)
    await client.query(`UPDATE "PaymentJob" SET state = 'DONE', "processedAt" = now(), attempts = attempts + 1 WHERE id = $1`, [job.id])
    await client.query('COMMIT')
    return { ...base, applied, phase: 'charge' }
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    if (!current) throw e
    return recordFailure(client, current, e)
  } finally {
    client.release()
  }
}

/**
 * Registra a falha em statement separado (a transação foi desfeita), com backoff curto, para que o job mais
 * antigo não trave a fila. QUEUED: classifica (D2) e, na quinta falha, decide o destino (D3). Demais estados:
 * o job continua no mesmo estado e é tentado de novo com backoff.
 */
async function recordFailure(client, job, e) {
  const base = { id: job.id, ticketId: job.ticketId, outcome: job.outcome, applied: false, failed: true, error: e.message }
  if (job.state !== 'QUEUED') {
    await client.query(
      `UPDATE "PaymentJob" SET attempts = attempts + 1, "lastError" = $2,
         "dueAt" = now() + (LEAST(attempts + 1, $3) * interval '1 second') WHERE id = $1 AND state = $4::"PaymentJobState"`,
      [job.id, e.message, RECONCILE_BACKOFF_MAX_S, job.state],
    )
    return { ...base, phase: job.state === 'RECONCILING' ? 'reconcile' : 'exhausted', gaveUp: false }
  }
  // Definitiva só se há certeza de que a cobrança não existe; qualquer outro erro (inclusive de banco depois de
  // o gateway responder) é incerto: o erro conservador é manter a vaga, não liberá-la.
  const uncertain = e instanceof DefinitiveGatewayError ? 0 : 1
  const failed = await client.query(
    `UPDATE "PaymentJob"
     SET attempts = attempts + 1,
         "uncertainFailures" = "uncertainFailures" + $2,
         "lastError" = $3,
         state = CASE WHEN attempts + 1 >= $4 THEN
                   (CASE WHEN "uncertainFailures" + $2 = 0 THEN 'EXHAUSTED_DEFINITIVE' ELSE 'RECONCILING' END)::"PaymentJobState"
                 ELSE state END,
         "dueAt" = CASE WHEN attempts + 1 >= $4 THEN now() ELSE now() + (LEAST(attempts + 1, 5) * interval '1 second') END
     WHERE id = $1 AND state = 'QUEUED'
     RETURNING state`,
    [job.id, uncertain, e.message, MAX_ATTEMPTS],
  )
  const state = failed.rows[0]?.state
  return { ...base, phase: 'charge', uncertain: !!uncertain, gaveUp: !!state && state !== 'QUEUED', jobState: state }
}

/** Processa todos os jobs vencidos (até `limit`). Retorna os jobs processados. */
export async function processDueJobs(pool, limit = 100, options = {}) {
  const done = []
  while (done.length < limit) {
    const job = await processNextJob(pool, options)
    if (!job) break
    done.push(job)
  }
  return done
}

export async function beat(pool, name = HEARTBEAT_NAME) {
  await pool.query(
    `INSERT INTO "WorkerHeartbeat" (name, "beatAt") VALUES ($1, now())
     ON CONFLICT (name) DO UPDATE SET "beatAt" = now()`,
    [name],
  )
}
