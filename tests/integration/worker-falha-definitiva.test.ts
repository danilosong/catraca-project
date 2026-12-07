import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { cancelEvent } from '@/server/events/cancel'
import { getAvailability, purchaseTicket } from '@/server/tickets'
import { assertSafeTestDatabaseUrl } from '../../src/server/default-db-url'
import { runSeed } from '../../prisma/seed-lib'
import { GatewayTimeoutError } from '../../scripts/gateway-sim.mjs'
import type { GatewayFaults } from '../../scripts/gateway-sim.mjs'
import { MAX_ATTEMPTS, closeGatewayPool, processDueJobs, processNextJob } from '../../scripts/worker-core.mjs'

// Change falha-definitiva-pagamento: esgotamento de tentativas, reconciliação, cancelamento concorrente e idempotência.
const DAY = 24 * 3600 * 1000
let ORG: { id: string }
let P: { id: string; email: string }
let poolA: pg.Pool
let poolB: pg.Pool
let poolLock: pg.Pool

function newPool() {
  const url = new URL(assertSafeTestDatabaseUrl())
  const schema = url.searchParams.get('schema')!
  url.searchParams.delete('schema')
  return new pg.Pool({ connectionString: url.toString(), max: 5, options: `-c search_path=${schema}` })
}

const mkEvent = (capacity = 1) =>
  prisma.event.create({
    data: { organizerId: ORG.id, name: 'Show', startsAt: new Date(Date.now() + 30 * DAY), venue: 'Teatro', capacity, priceCents: 10000, status: 'PUBLISHED', publishedAt: new Date() },
  })
/** Compra com o prazo do gateway já vencido (escala 0). */
const buy = (eventId: string, last4 = '0001') =>
  purchaseTicket({ eventId, channel: 'STOREFRONT', userId: P.id, buyerEmail: P.email, cardNumber: `400000000000${last4}` }, { delayScale: 0 })
const ticket = (id: string) => prisma.ticket.findUniqueOrThrow({ where: { id } })
const job = (ticketId: string) => prisma.paymentJob.findUniqueOrThrow({ where: { ticketId } })
const avail = async (eventId: string) => (await getAvailability(eventId))!.available
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const definitive: GatewayFaults = { beforeCharge: () => { throw new Error('rede caiu antes de enviar') } }
const timeoutAfterSend: GatewayFaults = { afterCharge: () => { throw new Error('timeout depois do envio') } }
const timeoutNeverSent: GatewayFaults = { beforeCharge: () => { throw new GatewayTimeoutError('timeout sem chegar ao gateway') } }

/** Deixa o job vencido e à frente da fila (pula o backoff) e processa um passo. */
async function step(ticketId: string, faults?: GatewayFaults, pool = poolA) {
  await prisma.paymentJob.update({ where: { ticketId }, data: { dueAt: new Date(0) } })
  return processNextJob(pool, { faults })
}
/** Aplica `faults` nas cinco tentativas de cobrança (a lista pode variar por tentativa). */
async function failFive(ticketId: string, faults: GatewayFaults | GatewayFaults[]) {
  for (let i = 0; i < MAX_ATTEMPTS; i++) await step(ticketId, Array.isArray(faults) ? faults[i] : faults)
}
async function waitBlocked(n: number) {
  for (let i = 0; i < 200; i++) {
    const { rows } = await poolLock.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()`)
    if (rows[0].n >= n) return
    await sleep(25)
  }
  throw new Error(`esperava ${n} sessões bloqueadas`)
}
/** Segura o lock do evento numa transação própria (o padrão de cancel.test.ts, agora sem sleeps). */
async function holdEventLock(eventId: string) {
  const c = await poolLock.connect()
  await c.query('BEGIN')
  await c.query(`SELECT id FROM "Event" WHERE id = $1 FOR UPDATE`, [eventId])
  return async () => {
    await c.query('COMMIT')
    c.release()
  }
}

beforeAll(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.session.deleteMany()
  await prisma.user.deleteMany()
  await runSeed(prisma)
  ORG = await prisma.user.findUniqueOrThrow({ where: { email: 'organizador.a@catraca.local' } })
  P = await prisma.user.findUniqueOrThrow({ where: { email: 'participante@catraca.local' } })
  poolA = newPool()
  poolB = newPool()
  poolLock = newPool()
})
beforeEach(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.$executeRawUnsafe(`DELETE FROM "GatewayCharge"`)
})
afterAll(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await closeGatewayPool(poolA)
  await closeGatewayPool(poolB)
  await poolA.end()
  await poolB.end()
  await poolLock.end()
  await prisma.$disconnect()
})

describe('motivo da recusa normal (1.3)', () => {
  it('recusa do gateway grava GATEWAY_DECLINED; aprovação não grava motivo', async () => {
    const ev = await mkEvent(3)
    const ok = await buy(ev.id, '0001')
    const no = await buy(ev.id, '0002')
    await processDueJobs(poolA)
    expect(await ticket(ok.ticketId)).toMatchObject({ status: 'CONFIRMED', declineReason: null })
    expect(await ticket(no.ticketId)).toMatchObject({ status: 'DECLINED', declineReason: 'GATEWAY_DECLINED' })
    expect(await job(no.ticketId)).toMatchObject({ state: 'DONE', attempts: 1, uncertainFailures: 0 })
  })
})

describe('classificação e esgotamento (2.1, 2.2)', () => {
  it('quatro falhas definitivas: continua pendente, ocupando a vaga, e será tentado de novo', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id)
    for (let i = 0; i < MAX_ATTEMPTS - 1; i++) await step(t.ticketId, definitive)
    expect(await job(t.ticketId)).toMatchObject({ state: 'QUEUED', attempts: 4, uncertainFailures: 0, processedAt: null })
    expect((await job(t.ticketId)).lastError).toContain('rede caiu')
    expect((await ticket(t.ticketId)).status).toBe('PENDING')
    expect(await avail(ev.id)).toBe(0)
    // Sem faults, a quinta tentativa funciona e aprova (comportamento normal).
    await step(t.ticketId)
    expect((await ticket(t.ticketId)).status).toBe('CONFIRMED')
  })

  it('cinco falhas definitivas: o job vai para EXHAUSTED_DEFINITIVE e o ingresso segue pendente até o passo de esgotamento', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id)
    for (let i = 0; i < MAX_ATTEMPTS - 1; i++) await step(t.ticketId, definitive)
    const fifth = await step(t.ticketId, definitive)
    expect(fifth).toMatchObject({ failed: true, uncertain: false, gaveUp: true, jobState: 'EXHAUSTED_DEFINITIVE' })
    expect(await job(t.ticketId)).toMatchObject({ state: 'EXHAUSTED_DEFINITIVE', attempts: 5, uncertainFailures: 0, processedAt: null })
    expect((await ticket(t.ticketId)).status).toBe('PENDING')
  })

  it('cinco falhas com uma incerta: o job vai para RECONCILING e a vaga não é liberada', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id)
    await failFive(t.ticketId, [definitive, definitive, timeoutAfterSend, definitive, definitive])
    expect(await job(t.ticketId)).toMatchObject({ state: 'RECONCILING', attempts: 5, uncertainFailures: 1, processedAt: null })
    expect((await ticket(t.ticketId)).status).toBe('PENDING')
    expect(await avail(ev.id)).toBe(0)
  })

  it('CRITÉRIO PRINCIPAL: a quinta falha definitiva libera exatamente uma vaga e reprocessar não libera outra', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id)
    expect(await avail(ev.id)).toBe(0)
    await failFive(t.ticketId, definitive)
    expect(await avail(ev.id)).toBe(0) // ainda não aplicado
    const exhausted = await processNextJob(poolA)
    expect(exhausted).toMatchObject({ phase: 'exhausted', applied: true, declineReason: 'RETRIES_EXHAUSTED' })
    expect(await ticket(t.ticketId)).toMatchObject({ status: 'DECLINED', declineReason: 'RETRIES_EXHAUSTED' })
    expect(await getAvailability(ev.id)).toEqual({ capacity: 1, occupied: 0, available: 1 }) // exatamente 1 vaga
    expect(await job(t.ticketId)).toMatchObject({ state: 'DONE' })
    expect((await job(t.ticketId)).processedAt).not.toBeNull()

    // Reprocessar o mesmo job: nada a fazer, a vaga continua uma só.
    expect(await processDueJobs(poolA)).toHaveLength(0)
    expect(await processDueJobs(poolB)).toHaveLength(0)
    expect(await avail(ev.id)).toBe(1)

    // Outro comprador ocupa a vaga; um replay forçado do esgotamento não mexe nele nem libera outra vaga.
    const other = await purchaseTicket({ eventId: ev.id, channel: 'STOREFRONT', userId: P.id, buyerEmail: P.email, cardNumber: '4000000000000003' }, { delayScale: 1 })
    expect(await avail(ev.id)).toBe(0)
    await prisma.paymentJob.update({ where: { ticketId: t.ticketId }, data: { state: 'EXHAUSTED_DEFINITIVE', processedAt: null, dueAt: new Date(Date.now() - 1) } })
    const replay = await processNextJob(poolA)
    expect(replay).toMatchObject({ phase: 'exhausted', applied: false })
    expect(await ticket(t.ticketId)).toMatchObject({ status: 'DECLINED', declineReason: 'RETRIES_EXHAUSTED' })
    expect((await ticket(other.ticketId)).status).toBe('PENDING')
    expect(await avail(ev.id)).toBe(0)
  })

  it('erro de banco depois de o gateway responder é incerto (na dúvida, incerta)', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id)
    await poolA.query(`CREATE OR REPLACE FUNCTION fdp_poison() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'envenenado'; END $$`)
    await poolA.query(`CREATE TRIGGER fdp_poison BEFORE UPDATE ON "Ticket" FOR EACH ROW EXECUTE FUNCTION fdp_poison()`)
    try {
      const r = await step(t.ticketId)
      expect(r).toMatchObject({ failed: true, uncertain: true })
    } finally {
      await poolA.query(`DROP TRIGGER IF EXISTS fdp_poison ON "Ticket"`)
      await poolA.query(`DROP FUNCTION IF EXISTS fdp_poison()`)
    }
    expect(await job(t.ticketId)).toMatchObject({ attempts: 1, uncertainFailures: 1 })
  })
})

describe('reconciliação (2.3)', () => {
  it('cobrança aprovada: confirma e a vaga segue ocupada', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id, '0001')
    await failFive(t.ticketId, timeoutAfterSend) // a cobrança foi gravada como approved
    const r = await processNextJob(poolA)
    expect(r).toMatchObject({ phase: 'reconcile', applied: true })
    expect(await ticket(t.ticketId)).toMatchObject({ status: 'CONFIRMED', declineReason: null })
    expect(await job(t.ticketId)).toMatchObject({ state: 'DONE' })
    expect(await avail(ev.id)).toBe(0)
  })

  it('cobrança recusada: recusa com GATEWAY_DECLINED e libera a vaga', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id, '0002')
    await failFive(t.ticketId, timeoutAfterSend)
    await processNextJob(poolA)
    expect(await ticket(t.ticketId)).toMatchObject({ status: 'DECLINED', declineReason: 'GATEWAY_DECLINED' })
    expect(await avail(ev.id)).toBe(1)
  })

  it('cobrança inexistente: recusa com RETRIES_EXHAUSTED e libera a vaga', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id, '0001')
    await failFive(t.ticketId, timeoutNeverSent)
    expect(await job(t.ticketId)).toMatchObject({ state: 'RECONCILING', uncertainFailures: 5 })
    expect(await prisma.$queryRawUnsafe(`SELECT 1 FROM "GatewayCharge"`)).toHaveLength(0)
    await processNextJob(poolA)
    expect(await ticket(t.ticketId)).toMatchObject({ status: 'DECLINED', declineReason: 'RETRIES_EXHAUSTED' })
    expect(await avail(ev.id)).toBe(1)
  })

  it('estado desconhecido: continua pendente, reagenda com backoff e não tem limite de tentativas', async () => {
    const ev = await mkEvent(1)
    const t = await buy(ev.id, '0001')
    await failFive(t.ticketId, timeoutAfterSend)
    const unknown: GatewayFaults = { chargeStatus: () => 'unknown' }
    const throwing: GatewayFaults = { chargeStatus: () => { throw new Error('gateway fora do ar') } }
    for (let i = 0; i < 10; i++) {
      const r = await step(t.ticketId, i % 2 ? throwing : unknown)
      expect(r).toMatchObject({ phase: 'reconcile', applied: false, retryLater: true })
      expect((await ticket(t.ticketId)).status).toBe('PENDING')
      expect(await avail(ev.id)).toBe(0)
      const j = await job(t.ticketId)
      expect(j.state).toBe('RECONCILING')
      expect(j.dueAt.getTime()).toBeGreaterThan(Date.now()) // backoff: não é pego de novo de imediato
      expect(j.dueAt.getTime()).toBeLessThanOrEqual(Date.now() + 30_000)
    }
    expect(await processDueJobs(poolA)).toHaveLength(0)
    // Quando o gateway volta a responder, a cobrança aprovada confirma.
    await step(t.ticketId)
    expect((await ticket(t.ticketId)).status).toBe('CONFIRMED')
  })
})

describe('idempotência (2.4)', () => {
  it('dois workers e um "reinício": cada esgotamento é aplicado uma única vez', async () => {
    const ev = await mkEvent(8)
    const ids: string[] = []
    for (let i = 0; i < 8; i++) ids.push((await buy(ev.id)).ticketId)
    for (const id of ids) for (let k = 0; k < MAX_ATTEMPTS; k++) await step(id, definitive) // 8 jobs EXHAUSTED_DEFINITIVE
    expect(await avail(ev.id)).toBe(0)
    const [x, y] = await Promise.all([processDueJobs(poolA), processDueJobs(poolB)])
    expect(x.length + y.length).toBe(8)
    expect(new Set([...x, ...y].map((j) => j.id)).size).toBe(8)
    expect([...x, ...y].every((j) => j.phase === 'exhausted' && j.applied)).toBe(true)
    expect(await prisma.ticket.count({ where: { status: 'DECLINED', declineReason: 'RETRIES_EXHAUSTED' } })).toBe(8)
    expect(await avail(ev.id)).toBe(8)
    // "Reinício": novos workers não encontram nada.
    const restarted = newPool()
    expect(await processNextJob(restarted)).toBeNull()
    await restarted.end()
    expect(await processDueJobs(poolA)).toHaveLength(0)
    expect(await avail(ev.id)).toBe(8)
  })

  it('ingresso que já saiu de PENDING não muda, mesmo com o pagamento acumulando falhas', async () => {
    const ev = await mkEvent(3)
    const conf = await buy(ev.id)
    const canc = await buy(ev.id)
    const unc = await buy(ev.id)
    await failFive(conf.ticketId, definitive)
    await failFive(canc.ticketId, definitive)
    await failFive(unc.ticketId, timeoutNeverSent)
    await prisma.ticket.update({ where: { id: conf.ticketId }, data: { status: 'CONFIRMED' } })
    await prisma.ticket.update({ where: { id: canc.ticketId }, data: { status: 'CANCELLED' } })
    await prisma.ticket.update({ where: { id: unc.ticketId }, data: { status: 'REFUNDED' } })
    const before = await avail(ev.id)
    const done = await processDueJobs(poolA)
    expect(done.map((j) => j.applied)).toEqual([false, false, false])
    expect((await ticket(conf.ticketId)).status).toBe('CONFIRMED')
    expect((await ticket(canc.ticketId)).status).toBe('CANCELLED')
    expect((await ticket(unc.ticketId)).status).toBe('REFUNDED')
    expect(await prisma.ticket.count({ where: { declineReason: { not: null } } })).toBe(0)
    expect(await avail(ev.id)).toBe(before)
  })
})

describe('cancelamento concorrente (2.5), ordens forçadas pelo lock do evento', () => {
  const A = () => ({ id: ORG.id })

  async function race(opts: { workerFirst: boolean; prepare: (ticketId: string) => Promise<void> }) {
    const ev = await mkEvent(1)
    const t = await buy(ev.id)
    await opts.prepare(t.ticketId)
    const release = await holdEventLock(ev.id)
    const worker = () => processNextJob(poolA)
    const cancel = () => cancelEvent(A() as never, ev.id)
    const base = (await poolLock.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()`)).rows[0].n
    const p1 = opts.workerFirst ? worker() : cancel()
    await waitBlocked(base + 1)
    const p2 = opts.workerFirst ? cancel() : worker()
    await waitBlocked(base + 2)
    await release()
    const [r1, r2] = await Promise.all([p1, p2])
    return { ev, t, workerResult: (opts.workerFirst ? r1 : r2) as Awaited<ReturnType<typeof worker>>, cancelResult: opts.workerFirst ? r2 : r1 }
  }
  const exhaustDefinitive = async (id: string) => failFive(id, definitive)

  it('cancelamento primeiro: CANCELLED sem motivo, 0 vagas e o job vai para DONE sem efeito', async () => {
    for (let i = 0; i < 5; i++) {
      const { ev, t, workerResult } = await race({ workerFirst: false, prepare: exhaustDefinitive })
      expect(workerResult).toMatchObject({ phase: 'exhausted', applied: false })
      expect(await ticket(t.ticketId)).toMatchObject({ status: 'CANCELLED', declineReason: null })
      expect(await avail(ev.id)).toBe(0)
      expect(await job(t.ticketId)).toMatchObject({ state: 'DONE' })
      await prisma.ticket.deleteMany()
      await prisma.event.deleteMany()
    }
  })

  it('esgotamento primeiro: DECLINED mantido depois do cancelamento (AC-04.2); evento cancelado com 0 vagas', async () => {
    for (let i = 0; i < 5; i++) {
      const { ev, t, workerResult, cancelResult } = await race({ workerFirst: true, prepare: exhaustDefinitive })
      expect(workerResult).toMatchObject({ phase: 'exhausted', applied: true })
      expect(cancelResult).toMatchObject({ ok: true, cancelled: 0, refunded: 0 })
      expect(await ticket(t.ticketId)).toMatchObject({ status: 'DECLINED', declineReason: 'RETRIES_EXHAUSTED' })
      expect(await avail(ev.id)).toBe(0) // evento cancelado
      await prisma.ticket.deleteMany()
      await prisma.event.deleteMany()
    }
  })

  it('reconciliação aprovada: cancelamento primeiro vence (CANCELLED); reconciliação primeiro confirma e o cancelamento estorna (R11)', async () => {
    const prepare = (id: string) => failFive(id, timeoutAfterSend)
    const a = await race({ workerFirst: false, prepare })
    expect(a.workerResult).toMatchObject({ phase: 'reconcile', applied: false })
    expect(await ticket(a.t.ticketId)).toMatchObject({ status: 'CANCELLED', declineReason: null })
    expect(await avail(a.ev.id)).toBe(0)
    await prisma.ticket.deleteMany()
    await prisma.event.deleteMany()

    const b = await race({ workerFirst: true, prepare })
    expect(b.workerResult).toMatchObject({ phase: 'reconcile', applied: true })
    expect(b.cancelResult).toMatchObject({ ok: true, refunded: 1, cancelled: 0 })
    expect((await ticket(b.t.ticketId)).status).toBe('REFUNDED')
    expect(await avail(b.ev.id)).toBe(0)
  })
})

describe('pool, cobrança e falha persistente (revisão)', () => {
  it('três processNextJob concorrentes num pool de máximo 3 terminam (o gateway não disputa o pool do worker)', async () => {
    const ev = await mkEvent(5)
    const ids = [await buy(ev.id), await buy(ev.id), await buy(ev.id)]
    const url = new URL(assertSafeTestDatabaseUrl())
    const schema = url.searchParams.get('schema')!
    url.searchParams.delete('schema')
    const small = new pg.Pool({ connectionString: url.toString(), max: 3, connectionTimeoutMillis: 10_000, options: `-c search_path=${schema}` })
    try {
      const done = await Promise.race([
        Promise.all([processNextJob(small), processNextJob(small), processNextJob(small)]),
        sleep(15_000).then(() => 'timeout' as const),
      ])
      expect(done).not.toBe('timeout')
      expect((done as Array<{ id: string } | null>).every((j) => j && !('failed' in j && j.failed))).toBe(true)
      for (const t of ids) expect((await ticket(t.ticketId)).status).toBe('CONFIRMED')
    } finally {
      await closeGatewayPool(small)
      await small.end()
    }
  })

  it('depois do cancelamento, o job vencido não cobra: DONE sem GatewayCharge', async () => {
    const ev = await mkEvent(2)
    const t = await buy(ev.id)
    await cancelEvent({ id: ORG.id } as never, ev.id)
    expect((await ticket(t.ticketId)).status).toBe('CANCELLED')
    const r = await processNextJob(poolA)
    expect(r).toMatchObject({ applied: false, skippedCharge: true })
    expect(await job(t.ticketId)).toMatchObject({ state: 'DONE', attempts: 1 })
    expect(await prisma.$queryRawUnsafe(`SELECT 1 FROM "GatewayCharge"`)).toHaveLength(0)
  })

  describe.each([
    ['EXHAUSTED_DEFINITIVE', definitive, 'DECLINED'],
    ['RECONCILING', timeoutAfterSend, 'CONFIRMED'],
  ] as const)('falha persistente em %s', (state, faults, finalStatus) => {
    it('reagenda com backoff limitado, não trava a fila e resolve quando a falha some', async () => {
      const ev = await mkEvent(3)
      const bad = await buy(ev.id)
      await failFive(bad.ticketId, faults)
      expect((await job(bad.ticketId)).state).toBe(state)
      const good = await buy(ev.id)
      await poolA.query(`CREATE OR REPLACE FUNCTION fdp_poison2() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'envenenado'; END $$`)
      await poolA.query(`CREATE TRIGGER fdp_poison2 BEFORE UPDATE ON "Ticket" FOR EACH ROW WHEN (OLD.id = '${bad.ticketId}') EXECUTE FUNCTION fdp_poison2()`)
      try {
        for (let round = 0; round < 3; round++) {
          if (round === 1) await prisma.paymentJob.update({ where: { ticketId: bad.ticketId }, data: { attempts: 500 } }) // backoff limitado a 30 s
          const done = await processDueJobs(poolA, 10)
          if (round === 0) {
            expect(done.map((j) => [j.ticketId, !!j.failed])).toEqual(expect.arrayContaining([[bad.ticketId, true], [good.ticketId, false]]))
            expect((await ticket(good.ticketId)).status).toBe('CONFIRMED') // a fila seguiu andando
          }
          const j = await job(bad.ticketId)
          expect(j.state).toBe(state)
          expect((await ticket(bad.ticketId)).status).toBe('PENDING')
          expect(j.lastError).toContain('envenenado')
          expect(j.dueAt.getTime()).toBeGreaterThan(Date.now())
          expect(j.dueAt.getTime()).toBeLessThanOrEqual(Date.now() + 31_000)
          await prisma.paymentJob.update({ where: { ticketId: bad.ticketId }, data: { dueAt: new Date(0) } })
        }
      } finally {
        await poolA.query(`DROP TRIGGER IF EXISTS fdp_poison2 ON "Ticket"`)
        await poolA.query(`DROP FUNCTION IF EXISTS fdp_poison2()`)
      }
      await processNextJob(poolA)
      expect((await ticket(bad.ticketId)).status).toBe(finalStatus)
      expect((await job(bad.ticketId)).state).toBe('DONE')
    })
  })
})
