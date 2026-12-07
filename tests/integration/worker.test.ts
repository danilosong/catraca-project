import pg from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { getAvailability, purchaseTicket } from '@/server/tickets'
import { assertSafeTestDatabaseUrl } from '../../src/server/default-db-url'
import { runSeed } from '../../prisma/seed-lib'
import { MAX_ATTEMPTS, beat, processDueJobs, processNextJob } from '../../scripts/worker-core.mjs'

const DAY = 24 * 3600 * 1000
let ORG: { id: string }
let P: { id: string; email: string }
let poolA: pg.Pool
let poolB: pg.Pool

function newPool() {
  const url = new URL(assertSafeTestDatabaseUrl())
  const schema = url.searchParams.get('schema')!
  url.searchParams.delete('schema')
  return new pg.Pool({ connectionString: url.toString(), max: 5, options: `-c search_path=${schema}` })
}

const mkEvent = (capacity = 2) =>
  prisma.event.create({
    data: { organizerId: ORG.id, name: 'Show', startsAt: new Date(Date.now() + 30 * DAY), venue: 'Teatro', capacity, priceCents: 10000, status: 'PUBLISHED', publishedAt: new Date() },
  })
/** Compra com o prazo do gateway já vencido (escala 0), sem esperar. */
const buy = (eventId: string, last4 = '0001') =>
  purchaseTicket({ eventId, channel: 'STOREFRONT', userId: P.id, buyerEmail: P.email, cardNumber: `400000000000${last4}` }, { delayScale: 0 })
const status = async (id: string) => (await prisma.ticket.findUniqueOrThrow({ where: { id } })).status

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
})
beforeEach(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
})
afterAll(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await poolA.end()
  await poolB.end()
  await prisma.$disconnect()
})

describe('worker do gateway', () => {
  it('aprovação confirma o ingresso e mantém a vaga ocupada', async () => {
    const ev = await mkEvent()
    const t = await buy(ev.id, '0001')
    expect(await status(t.ticketId)).toBe('PENDING')
    const done = await processDueJobs(poolA)
    expect(done).toHaveLength(1)
    expect(await status(t.ticketId)).toBe('CONFIRMED')
    expect(await getAvailability(ev.id)).toEqual({ capacity: 2, occupied: 1, available: 1 })
  })
  it('recusa (0002 e final desconhecido) marca recusado e libera a vaga', async () => {
    const ev = await mkEvent()
    const a = await buy(ev.id, '0002')
    const b = await buy(ev.id, '9999')
    expect((await getAvailability(ev.id))?.available).toBe(0)
    await processDueJobs(poolA)
    expect(await status(a.ticketId)).toBe('DECLINED')
    expect(await status(b.ticketId)).toBe('DECLINED')
    expect((await getAvailability(ev.id))?.available).toBe(2)
  })
  it('não processa job cujo prazo ainda não venceu', async () => {
    const ev = await mkEvent()
    const t = await purchaseTicket(
      { eventId: ev.id, channel: 'STOREFRONT', userId: P.id, buyerEmail: P.email, cardNumber: '4000000000000003' },
      { delayScale: 1 },
    )
    expect(await processDueJobs(poolA)).toHaveLength(0)
    expect(await status(t.ticketId)).toBe('PENDING')
    await prisma.paymentJob.update({ where: { ticketId: t.ticketId }, data: { dueAt: new Date(Date.now() - 1) } })
    expect(await processDueJobs(poolA)).toHaveLength(1)
    expect(await status(t.ticketId)).toBe('CONFIRMED')
  })
  it('resposta tardia: ingresso que já não está pendente não muda; vagas inalteradas', async () => {
    const ev = await mkEvent()
    const a = await buy(ev.id, '0001')
    const b = await buy(ev.id, '0002')
    await prisma.ticket.update({ where: { id: a.ticketId }, data: { status: 'REFUNDED' } })
    await prisma.ticket.update({ where: { id: b.ticketId }, data: { status: 'CANCELLED' } })
    await prisma.event.update({ where: { id: ev.id }, data: { status: 'CANCELLED' } })
    const done = await processDueJobs(poolA)
    expect(done.map((j) => j.applied)).toEqual([false, false])
    expect(await status(a.ticketId)).toBe('REFUNDED')
    expect(await status(b.ticketId)).toBe('CANCELLED')
    expect((await prisma.paymentJob.findMany()).every((j) => j.processedAt && j.attempts === 1)).toBe(true)
  })
  it('após reinício, jobs pendentes são processados uma única vez, mesmo com dois workers', async () => {
    const ev = await mkEvent(20)
    const ids: string[] = []
    for (let i = 0; i < 12; i++) ids.push((await buy(ev.id, i % 2 ? '0002' : '0001')).ticketId)
    // "Reinício": nenhum job foi processado antes; dois processos competem pela fila.
    const [x, y] = await Promise.all([processDueJobs(poolA), processDueJobs(poolB)])
    expect(x.length + y.length).toBe(12)
    expect(new Set([...x, ...y].map((j) => j.id)).size).toBe(12)
    expect((await prisma.paymentJob.findMany()).every((j) => j.attempts === 1 && j.processedAt)).toBe(true)
    expect(await processNextJob(poolA)).toBeNull()
    expect(await prisma.ticket.count({ where: { status: 'CONFIRMED' } })).toBe(6)
    expect(await prisma.ticket.count({ where: { status: 'DECLINED' } })).toBe(6)
  })
  it('heartbeat grava e atualiza o horário do worker', async () => {
    await beat(poolA)
    const first = await prisma.workerHeartbeat.findUniqueOrThrow({ where: { name: 'gateway' } })
    await new Promise((r) => setTimeout(r, 20))
    await beat(poolA)
    const second = await prisma.workerHeartbeat.findUniqueOrThrow({ where: { name: 'gateway' } })
    expect(second.beatAt.getTime()).toBeGreaterThan(first.beatAt.getTime())
  })
  describe('job envenenado', () => {
    async function envenenar(ticketId: string) {
      await poolA.query(`CREATE OR REPLACE FUNCTION f03_poison() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'envenenado'; END $$`)
      await poolA.query(`CREATE TRIGGER f03_poison BEFORE UPDATE ON "Ticket" FOR EACH ROW WHEN (OLD.id = '${ticketId}') EXECUTE FUNCTION f03_poison()`)
    }
    afterEach(async () => {
      await poolA.query(`DROP TRIGGER IF EXISTS f03_poison ON "Ticket"`)
      await poolA.query(`DROP FUNCTION IF EXISTS f03_poison()`)
    })

    it('falha repetida do job mais antigo não impede o próximo; o envenenado é adiado e, na quinta falha (incerta), vai para reconciliação com o ingresso pendente', async () => {
      const ev = await mkEvent()
      const ruim = await buy(ev.id, '0001')
      const bom = await buy(ev.id, '0001')
      await prisma.paymentJob.update({ where: { ticketId: ruim.ticketId }, data: { dueAt: new Date(Date.now() - 60_000) } }) // o mais antigo
      await envenenar(ruim.ticketId)

      const done = await processDueJobs(poolA)
      expect(done.map((j) => [j.ticketId, !!j.failed])).toEqual([[ruim.ticketId, true], [bom.ticketId, false]])
      expect(await status(bom.ticketId)).toBe('CONFIRMED')
      expect(await status(ruim.ticketId)).toBe('PENDING')
      const job = await prisma.paymentJob.findUniqueOrThrow({ where: { ticketId: ruim.ticketId } })
      expect(job.attempts).toBe(1)
      expect(job.processedAt).toBeNull()
      expect(job.dueAt.getTime()).toBeGreaterThan(Date.now()) // backoff: não é pego de novo de imediato
      expect(await processDueJobs(poolA)).toHaveLength(0)

      // Quinta falha (incerta: o gateway já havia respondido): o job deixa de ser tentado como cobrança e vai para
      // reconciliação; o ingresso segue pendente (a vaga não é liberada por falha incerta) e o job não é abandonado.
      await prisma.paymentJob.update({ where: { ticketId: ruim.ticketId }, data: { attempts: MAX_ATTEMPTS - 1, dueAt: new Date(Date.now() - 1) } })
      const last = await processNextJob(poolA)
      expect(last).toMatchObject({ failed: true, gaveUp: true, uncertain: true, jobState: 'RECONCILING' })
      expect(await status(ruim.ticketId)).toBe('PENDING')
      const rec = await prisma.paymentJob.findUniqueOrThrow({ where: { ticketId: ruim.ticketId } })
      expect(rec).toMatchObject({ state: 'RECONCILING', processedAt: null })
      expect(rec.lastError).toContain('envenenado')
    })
  })
})
