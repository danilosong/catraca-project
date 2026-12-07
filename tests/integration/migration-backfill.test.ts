import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertSafeTestDatabaseUrl } from '../../src/server/default-db-url'

// D6 da change falha-definitiva-pagamento: backfill sobre um banco com jobs da regra antiga.
const SCHEMA = 'backfill_test'
const MIGRATIONS = join(process.cwd(), 'prisma/migrations')
const NEW = '20261207120000_falha_definitiva_pagamento'
const sql = (name: string) => readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8')

let client: pg.Client

beforeAll(async () => {
  const url = new URL(assertSafeTestDatabaseUrl())
  url.searchParams.delete('schema')
  client = new pg.Client({ connectionString: url.toString() })
  await client.connect()
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`)
  await client.query(`CREATE SCHEMA ${SCHEMA}`)
  await client.query(`SET search_path TO ${SCHEMA}`)
})
afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`)
  await client.end()
})

describe('migração falha_definitiva_pagamento', () => {
  it('é a última migração e o backfill separa jobs concluídos, abandonados e em fila', async () => {
    const all = readdirSync(MIGRATIONS).filter((n) => /^\d{14}_/.test(n)).sort()
    expect(all.at(-1)).toBe(NEW)
    for (const name of all.slice(0, -1)) await client.query(sql(name)) // estado antes da change

    await client.query(`INSERT INTO "User" (id,name,email,"passwordHash",role) VALUES ('u1','Org','o@x','h','ORGANIZER')`)
    await client.query(
      `INSERT INTO "Event" (id,"organizerId",name,"startsAt",venue,capacity,"priceCents","updatedAt") VALUES ('e1','u1','Show',now(),'T',9,100,now())`,
    )
    const mk = (id: string, status: string, attempts: number, processed: boolean) =>
      client.query(
        `WITH t AS (INSERT INTO "Ticket" (id,code,"eventId",channel,"buyerEmail","priceCents",status,"updatedAt")
           VALUES ('t-${id}', '${id.padEnd(8, 'A')}', 'e1', 'STOREFRONT', 'b@x', 100, '${status}', now()) RETURNING id)
         INSERT INTO "PaymentJob" (id,"ticketId","cardLast4",outcome,"dueAt","processedAt",attempts)
           SELECT 'j-${id}', id, '0001', 'APPROVE', now() - interval '1 hour', ${processed ? 'now()' : 'NULL'}, ${attempts} FROM t`,
      )
    await mk('abandon', 'PENDING', 5, true) // regra antiga: 5 falhas, ingresso ainda PENDING
    await mk('done', 'CONFIRMED', 1, true) // processado normalmente
    await mk('ab-canc', 'CANCELLED', 5, true) // abandonado, mas o ingresso já saiu de PENDING
    await mk('queued', 'PENDING', 3, false) // na fila, com 3 falhas da regra antiga
    await mk('fresh', 'PENDING', 0, false) // na fila, sem falhas

    await client.query(sql(NEW))

    const { rows } = await client.query(`SELECT id, state, "processedAt", "dueAt" <= now() AS due, "uncertainFailures" FROM "PaymentJob" ORDER BY id`)
    const by = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(by['j-abandon']).toMatchObject({ state: 'RECONCILING', processedAt: null, due: true })
    expect(by['j-abandon'].uncertainFailures).toBeGreaterThan(0)
    expect(by['j-done'].state).toBe('DONE')
    expect(by['j-ab-canc'].state).toBe('DONE')
    expect(by['j-queued']).toMatchObject({ state: 'QUEUED', processedAt: null, uncertainFailures: 3 }) // na dúvida, incertas
    expect(by['j-fresh']).toMatchObject({ state: 'QUEUED', uncertainFailures: 0 })
    // Colunas novas existem e começam nulas.
    const t = await client.query(`SELECT "declineReason" FROM "Ticket" WHERE id = 't-abandon'`)
    expect(t.rows[0].declineReason).toBeNull()
  })
})
