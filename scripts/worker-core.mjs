// Núcleo do worker do gateway (D3): processa PaymentJob vencidos com FOR UPDATE SKIP LOCKED.
// Sem dependências do app: recebe um pg.Pool e é importado por scripts/worker.mjs e pelos testes.

export const HEARTBEAT_NAME = 'gateway'
/** Nomes de schema aceitos (mesma regra de src/server/default-db-url.ts). */
export const SCHEMA_NAME_PATTERN = /^[a-z_][a-z0-9_]*$/

/** Configuração do pg.Pool do worker a partir da DATABASE_URL; lança erro para `?schema=` inválido. */
export function workerPoolConfig(databaseUrl) {
  const url = new URL(databaseUrl)
  const schema = url.searchParams.get('schema')
  url.searchParams.delete('schema')
  if (schema && !SCHEMA_NAME_PATTERN.test(schema)) throw new Error(`Nome de schema inválido: ${schema} (use minúsculas, dígitos e _)`)
  return { connectionString: url.toString(), max: 3, ...(schema ? { options: `-c search_path=${schema}` } : {}) }
}

/** Falhas toleradas por job antes de desistir dele. */
export const MAX_ATTEMPTS = 5

const NEW_STATUS = { APPROVE: 'CONFIRMED', DECLINE: 'DECLINED' }

/**
 * Processa no máximo um job vencido em sua própria transação. Retorna o job processado ou null.
 * Ordem de locks: job (SKIP LOCKED) -> evento -> ingresso, a mesma de withEventLock (evento antes de ingressos).
 * A transição é condicional (`status = 'PENDING'`): resposta para ingresso que já não está pendente
 * (cancelado, estornado...) não altera nada; o job é marcado como processado de qualquer forma.
 * Em erro, devolve `{ failed: true, ... }` (ver o catch) em vez de lançar, para a fila seguir andando.
 */
export async function processNextJob(pool) {
  const client = await pool.connect()
  let current = null
  try {
    await client.query('BEGIN')
    const { rows } = await client.query(
      `SELECT id, "ticketId", outcome FROM "PaymentJob"
       WHERE "processedAt" IS NULL AND "dueAt" <= now()
       ORDER BY "dueAt", id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    )
    if (rows.length === 0) {
      await client.query('COMMIT')
      return null
    }
    const job = rows[0]
    current = job
    await client.query(
      `SELECT e.id FROM "Event" e JOIN "Ticket" t ON t."eventId" = e.id WHERE t.id = $1 FOR UPDATE OF e`,
      [job.ticketId],
    )
    const upd = await client.query(
      `UPDATE "Ticket" SET status = $2::"TicketStatus", "updatedAt" = now() WHERE id = $1 AND status = 'PENDING'`,
      [job.ticketId, NEW_STATUS[job.outcome]],
    )
    await client.query(`UPDATE "PaymentJob" SET "processedAt" = now(), attempts = attempts + 1 WHERE id = $1`, [job.id])
    await client.query('COMMIT')
    return { id: job.id, ticketId: job.ticketId, outcome: job.outcome, applied: upd.rowCount === 1 }
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    if (!current) throw e
    // Job "envenenado": a transição foi desfeita; a falha é registrada em statement separado, com backoff curto,
    // para que o job mais antigo não trave a fila. Após MAX_ATTEMPTS o job é dado como falho (processedAt) e pulado.
    const failed = await client.query(
      `UPDATE "PaymentJob"
       SET attempts = attempts + 1,
           "dueAt" = now() + (LEAST(attempts + 1, 5) * interval '1 second'),
           "processedAt" = CASE WHEN attempts + 1 >= $2 THEN now() ELSE NULL END
       WHERE id = $1 AND "processedAt" IS NULL
       RETURNING attempts, "processedAt"`,
      [current.id, MAX_ATTEMPTS],
    )
    const row = failed.rows[0]
    return { id: current.id, ticketId: current.ticketId, outcome: current.outcome, applied: false, failed: true, gaveUp: !!row?.processedAt, error: e.message }
  } finally {
    client.release()
  }
}

/** Processa todos os jobs vencidos (até `limit`). Retorna os jobs processados. */
export async function processDueJobs(pool, limit = 100) {
  const done = []
  while (done.length < limit) {
    const job = await processNextJob(pool)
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
