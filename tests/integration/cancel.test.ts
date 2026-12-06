import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { cancelEvent } from '@/server/events/cancel'
import { createEvent, getEventForSale, listEventsForSale, publishEvent, updateEvent } from '@/server/events/service'
import { EventNotAvailableError, getAvailability, purchaseTicket } from '@/server/tickets'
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
    expect(again.ok).toBe(false)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).status).toBe('CANCELLED')
  })
})

describe('bloqueios após o cancelamento (D3)', () => {
  it('editar, publicar e comprar são rejeitados e nada muda', async () => {
    const ev = await mkEvent({ name: 'Original' })
    await cancelEvent(A, ev.id)
    const before = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })

    const input = { name: 'Novo', startsAt: new Date(Date.now() + 40 * DAY).toISOString().slice(0, 16), venue: 'X', capacity: '9', price: '10' }
    expect((await updateEvent(A, ev.id, input)).ok).toBe(false)
    expect((await publishEvent(A, ev.id)).ok).toBe(false)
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

  it('aprovação concorrente com o cancelamento (50 iterações): nunca confirmado, vagas 0', async () => {
    const finais = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const ev = await mkEvent({ capacity: 2 })
      const t = await buy(ev.id, '0001') // job vencido: aprovação pronta para ser aplicada
      const run = i % 2 === 0
        ? Promise.all([processDueJobs(pool), cancelEvent(A, ev.id)])
        : Promise.all([cancelEvent(A, ev.id), processDueJobs(pool)])
      await run
      const s = await status(t.ticketId)
      finais.add(s)
      expect(['REFUNDED', 'CANCELLED']).toContain(s)
      expect(await getAvailability(ev.id)).toMatchObject({ available: 0 })
      expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).status).toBe('CANCELLED')
      await prisma.ticket.deleteMany({ where: { eventId: ev.id } })
    }
    // Registro informativo: ambos os desfechos são válidos, só CONFIRMED é proibido.
    expect([...finais].every((s) => s === 'REFUNDED' || s === 'CANCELLED')).toBe(true)
  })
})
