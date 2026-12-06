import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { cancelEvent } from '@/server/events/cancel'
import { createEvent, getEventForSale, listEventsForSale, publishEvent, updateEvent } from '@/server/events/service'
import { EventCancelledError, assertNotCancelled } from '@/server/events/errors'
import { EventNotAvailableError, withEventLock, getAvailability, purchaseTicket } from '@/server/tickets'
import { assertSafeTestDatabaseUrl } from '../../src/server/default-db-url'
import { runSeed } from '../../prisma/seed-lib'
import { processDueJobs } from '../../scripts/worker-core.mjs'

const DAY = 24 * 3600 * 1000
let A: { id: string }
let B: { id: string }
let P: { id: string; email: string }
let pool: pg.Pool

function newPool() {
  const url = new URL(assertSafeTestDatabaseUrl())
  const schema = url.searchParams.get('schema')!
  url.searchParams.delete('schema')
  return new pg.Pool({ connectionString: url.toString(), max: 5, options: `-c search_path=${schema}` })
}

const mkEvent = (over: Record<string, unknown> = {}) =>
  prisma.event.create({
    data: { organizerId: A.id, name: 'Show', startsAt: new Date(Date.now() + 30 * DAY), venue: 'Teatro', capacity: 5, priceCents: 5000, status: 'PUBLISHED', publishedAt: new Date(), ...over },
  })
const buy = (eventId: string, last4: string, channel: 'STOREFRONT' | 'PARTNER_API' = 'STOREFRONT') =>
  purchaseTicket(
    { eventId, channel, userId: channel === 'STOREFRONT' ? P.id : null, buyerEmail: P.email, cardNumber: `400000000000${last4}` },
    { delayScale: 0 },
  )
const status = async (id: string) => (await prisma.ticket.findUniqueOrThrow({ where: { id } })).status
const isNotFound = (p: Promise<unknown>) => p.then(() => false, (e: { digest?: string }) => String(e?.digest).includes('NEXT_HTTP_ERROR_FALLBACK;404') || String(e?.digest) === 'NEXT_NOT_FOUND')

beforeAll(async () => {
  pool = newPool()
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.session.deleteMany()
  await prisma.user.deleteMany()
  await runSeed(prisma)
  A = await prisma.user.findUniqueOrThrow({ where: { email: 'organizador.a@catraca.local' } })
  B = await prisma.user.findUniqueOrThrow({ where: { email: 'organizador.b@catraca.local' } })
  P = await prisma.user.findUniqueOrThrow({ where: { email: 'participante@catraca.local' } })
})
beforeEach(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
})
afterAll(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await pool.end()
  await prisma.$disconnect()
})

describe('cancelEvent', () => {
  it('confirmado (inclusive com check-in) vira estornado, pendente vira cancelado, recusado não muda; vagas 0', async () => {
    const ev = await mkEvent()
    const conf = await buy(ev.id, '0001')
    const conf2 = await buy(ev.id, '0001', 'PARTNER_API')
    const pend = await buy(ev.id, '0003')
    const rec = await buy(ev.id, '0002')
    await processDueJobs(pool)
    expect(await status(pend.ticketId)).toBe('CONFIRMED') // escala 0 vence todos; reabre como pendente abaixo
    await prisma.ticket.update({ where: { id: pend.ticketId }, data: { status: 'PENDING' } })
    await prisma.ticket.update({ where: { id: conf2.ticketId }, data: { checkedInAt: new Date() } })

    const r = await cancelEvent(A, ev.id)
    expect(r.ok && r.event.status).toBe('CANCELLED')
    expect(r.ok && r.event.cancelledAt).toBeInstanceOf(Date)
    expect(await status(conf.ticketId)).toBe('REFUNDED')
    expect(await status(conf2.ticketId)).toBe('REFUNDED')
    expect(await status(pend.ticketId)).toBe('CANCELLED')
    expect(await status(rec.ticketId)).toBe('DECLINED')
    expect(await getAvailability(ev.id)).toMatchObject({ available: 0 })
    expect(await listEventsForSale()).toEqual([])
    expect(await getEventForSale(ev.id)).toBeNull()
  })

  it('outro organizador recebe não encontrado e o evento continua publicado', async () => {
    const ev = await mkEvent()
    expect(await isNotFound(cancelEvent(B, ev.id))).toBe(true)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).status).toBe('PUBLISHED')
  })

  it('rascunho e já cancelado são rejeitados (irreversível)', async () => {
    const rasc = await mkEvent({ status: 'DRAFT', publishedAt: null })
    expect((await cancelEvent(A, rasc.id)).ok).toBe(false)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: rasc.id } })).status).toBe('DRAFT')
    const ev = await mkEvent()
    expect((await cancelEvent(A, ev.id)).ok).toBe(true)
    const again = await cancelEvent(A, ev.id)
    expect(again).toMatchObject({ ok: false, reason: 'already_cancelled', message: 'Este evento já foi cancelado' })
    expect(await cancelEvent(A, rasc.id)).toMatchObject({ ok: false, reason: 'not_published', message: 'Só é possível cancelar um evento publicado' })
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).status).toBe('CANCELLED')
  })
})

describe('bloqueios após o cancelamento (D3)', () => {
  it('editar, publicar e comprar são rejeitados e nada muda', async () => {
    const ev = await mkEvent({ name: 'Original' })
    await cancelEvent(A, ev.id)
    const before = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })

    const input = { name: 'Novo', startsAt: new Date(Date.now() + 40 * DAY).toISOString().slice(0, 16), venue: 'X', capacity: '9', price: '10' }
    expect(() => assertNotCancelled({ status: 'CANCELLED' })).toThrow(EventCancelledError)
    expect(() => assertNotCancelled({ status: 'PUBLISHED' })).not.toThrow()
    expect(await updateEvent(A, ev.id, input)).toEqual({ ok: false, message: 'Evento cancelado não pode ser editado' })
    expect(await publishEvent(A, ev.id)).toEqual({ ok: false, message: 'Evento cancelado não pode ser publicado' })
    await expect(buy(ev.id, '0001')).rejects.toBeInstanceOf(EventNotAvailableError)
    await expect(buy(ev.id, '0001', 'PARTNER_API')).rejects.toBeInstanceOf(EventNotAvailableError)

    const after = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })
    expect(after).toMatchObject({ name: 'Original', status: 'CANCELLED', capacity: 5 })
    expect(after.updatedAt).toEqual(before.updatedAt)
    expect(await prisma.ticket.count({ where: { eventId: ev.id } })).toBe(0)
  })
})

describe('corridas com o gateway (D2)', () => {
  it('aprovação tardia e recusa tardia depois do cancelamento não alteram nada', async () => {
    const ev = await mkEvent()
    // Jobs com prazo no futuro: o cancelamento vem antes da resposta do gateway.
    const slow = await purchaseTicket(
      { eventId: ev.id, channel: 'STOREFRONT', userId: P.id, buyerEmail: P.email, cardNumber: '4000000000000003' },
      { delayScale: 1 },
    )
    const slowDecline = await purchaseTicket(
      { eventId: ev.id, channel: 'PARTNER_API', userId: null, buyerEmail: P.email, cardNumber: '4000000000000004' },
      { delayScale: 1 },
    )
    expect((await cancelEvent(A, ev.id)).ok).toBe(true)
    await prisma.paymentJob.updateMany({ data: { dueAt: new Date(Date.now() - 1000) } })
    const done = await processDueJobs(pool)
    expect(done.map((j) => j.applied)).toEqual([false, false])
    expect(await status(slow.ticketId)).toBe('CANCELLED')
    expect(await status(slowDecline.ticketId)).toBe('CANCELLED')
    expect(await getAvailability(ev.id)).toMatchObject({ available: 0 })
  })

  it('ordem determinística: aprovação aplicada antes do cancelamento → estornado; cancelamento antes → cancelado', async () => {
    const a = await mkEvent()
    const ta = await buy(a.id, '0001')
    await processDueJobs(pool)
    expect(await status(ta.ticketId)).toBe('CONFIRMED')
    await cancelEvent(A, a.id)
    expect(await status(ta.ticketId)).toBe('REFUNDED')

    const b = await mkEvent()
    const tb = await buy(b.id, '0001')
    await cancelEvent(A, b.id)
    expect((await processDueJobs(pool)).map((j) => j.applied)).toEqual([false])
    expect(await status(tb.ticketId)).toBe('CANCELLED')
  })

  it('corrida sob o mesmo lock (50 iterações, as duas ordens forçadas): nunca confirmado, vagas 0', async () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const finais = { REFUNDED: 0, CANCELLED: 0 }
    for (let i = 0; i < 50; i++) {
      const workerPrimeiro = i % 2 === 0
      const ev = await mkEvent({ capacity: 2 })
      const t = await buy(ev.id, '0001') // job vencido: aprovação pronta para ser aplicada

      // Segura o lock do evento em outra transação; o primeiro a entrar na fila do lock é o primeiro a ser servido.
      let release!: () => void
      let locked!: () => void
      const held = new Promise<void>((r) => (release = r))
      const lockedP = new Promise<void>((r) => (locked = r))
      const holder = withEventLock(ev.id, async () => {
        locked()
        await held
      })
      await lockedP
      const worker = () => processDueJobs(pool)
      const cancel = () => cancelEvent(A, ev.id)
      const p1 = workerPrimeiro ? worker() : cancel()
      await sleep(150)
      const p2 = workerPrimeiro ? cancel() : worker()
      await sleep(150)
      release()
      await Promise.all([holder, p1, p2])

      const s = await status(t.ticketId)
      expect(s).toBe(workerPrimeiro ? 'REFUNDED' : 'CANCELLED')
      finais[s as 'REFUNDED' | 'CANCELLED']++
      expect(await getAvailability(ev.id)).toMatchObject({ available: 0 })
      expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).status).toBe('CANCELLED')
      await prisma.ticket.deleteMany({ where: { eventId: ev.id } })
    }
    expect(finais).toEqual({ REFUNDED: 25, CANCELLED: 25 })
  }, 120_000)
})
