import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { computeEventDashboard, getEventDashboard } from '@/server/dashboard/service'
import { checkInTicket } from '@/server/checkin/service'
import { cancelEvent } from '@/server/events/cancel'
import { getAvailability, purchaseTicket } from '@/server/tickets'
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

const mkEvent = (o: { capacity?: number; priceCents?: number; organizerId?: string } = {}) =>
  prisma.event.create({
    data: {
      organizerId: o.organizerId ?? A.id,
      name: 'Show',
      startsAt: new Date(Date.now() + 30 * DAY),
      venue: 'Teatro',
      capacity: o.capacity ?? 3,
      priceCents: o.priceCents ?? 10000,
      status: 'PUBLISHED',
      publishedAt: new Date(),
    },
  })
const buy = (eventId: string, last4: string, channel: 'STOREFRONT' | 'PARTNER_API' = 'STOREFRONT', delayScale = 0) =>
  purchaseTicket(
    { eventId, channel, userId: channel === 'STOREFRONT' ? P.id : null, buyerEmail: P.email, cardNumber: `400000000000${last4}` },
    { delayScale },
  )
const settle = () => processDueJobs(pool)
const isNotFound = (p: Promise<unknown>) =>
  p.then(() => false, (e: { digest?: string }) => String(e?.digest).includes('NEXT_HTTP_ERROR_FALLBACK;404') || String(e?.digest) === 'NEXT_NOT_FOUND')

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
})

describe('getEventDashboard', () => {
  it('evento sem ingressos: tudo zero e vagas = lotação', async () => {
    const e = await mkEvent()
    expect(await getEventDashboard(A, e.id)).toEqual({ confirmed: 0, pending: 0, checkins: 0, available: 3, revenueCents: 0, refunded: 0 })
  })

  it('AC-07.2/CX-19: dois canais com preços diferentes somam 3 confirmados e R$ 350', async () => {
    const e = await mkEvent({ priceCents: 10000 })
    await buy(e.id, '0001', 'STOREFRONT')
    await buy(e.id, '0001', 'PARTNER_API')
    await prisma.event.update({ where: { id: e.id }, data: { priceCents: 15000 } })
    await buy(e.id, '0001', 'PARTNER_API')
    await settle()
    expect(await getEventDashboard(A, e.id)).toEqual({ confirmed: 3, pending: 0, checkins: 0, available: 0, revenueCents: 35000, refunded: 0 })
  })

  it('CX-12: pendente ocupa vaga e não soma receita; recusado libera a vaga e não conta', async () => {
    const e = await mkEvent({ capacity: 4 })
    await buy(e.id, '0001')
    await settle()
    await buy(e.id, '0003', 'STOREFRONT', 1) // pendente por 30-40 s: o worker não o liquida
    await buy(e.id, '0002') // recusado
    await settle()
    const d = await getEventDashboard(A, e.id)
    expect(d).toEqual({ confirmed: 1, pending: 1, checkins: 0, available: 2, revenueCents: 10000, refunded: 0 })
  })

  it('CX-14: check-in sobe check-ins em um sem mexer em confirmados, vagas ou receita; repetição não altera', async () => {
    const e = await mkEvent()
    const t = await buy(e.id, '0001')
    await buy(e.id, '0001', 'PARTNER_API')
    await settle()
    const antes = await getEventDashboard(A, e.id)
    await checkInTicket(A, e.id, t.code)
    const depois = await getEventDashboard(A, e.id)
    expect(depois).toEqual({ ...antes, checkins: 1 })
    await checkInTicket(A, e.id, t.code)
    expect(await getEventDashboard(A, e.id)).toEqual(depois)
  })

  it('CX-13: evento cancelado com confirmado e pendente → zeros, 1 estornado, vagas 0; resposta tardia não altera', async () => {
    const e = await mkEvent()
    await buy(e.id, '0001')
    await settle()
    await buy(e.id, '0003', 'STOREFRONT', 1)
    await cancelEvent(A, e.id)
    const esperado = { confirmed: 0, pending: 0, checkins: 0, available: 0, revenueCents: 0, refunded: 1 }
    expect(await getEventDashboard(A, e.id)).toEqual(esperado)
    // Resposta tardia: torna o job do pendente vencido e roda o worker.
    await prisma.paymentJob.updateMany({ where: { processedAt: null }, data: { dueAt: new Date(Date.now() - 1000) } })
    await settle()
    expect(await getEventDashboard(A, e.id)).toEqual(esperado)
  })

  it('check-in anterior ao cancelamento não conta após o estorno', async () => {
    const e = await mkEvent()
    const t = await buy(e.id, '0001')
    await settle()
    await checkInTicket(A, e.id, t.code)
    await cancelEvent(A, e.id)
    expect(await getEventDashboard(A, e.id)).toMatchObject({ confirmed: 0, checkins: 0, refunded: 1, revenueCents: 0 })
  })

  it('concorda com getAvailability em vários estados', async () => {
    const e = await mkEvent({ capacity: 5 })
    const confere = async () => {
      const av = (await getAvailability(e.id))!
      expect((await getEventDashboard(A, e.id)).available).toBe(av.available)
    }
    await confere()
    await buy(e.id, '0001')
    await buy(e.id, '0003', 'STOREFRONT', 1)
    await buy(e.id, '0002')
    await confere()
    await settle()
    await confere()
    await cancelEvent(A, e.id)
    await confere()
    expect((await computeEventDashboard(e.id)).available).toBe(0)
  })

  it('evento cancelado nunca mostra vagas > 0, mesmo com ingressos que ainda ocupariam vaga', async () => {
    const e = await mkEvent({ capacity: 5 })
    await buy(e.id, '0003', 'STOREFRONT', 1)
    await prisma.event.update({ where: { id: e.id }, data: { status: 'CANCELLED' } }) // ingresso pendente intocado
    expect(await computeEventDashboard(e.id)).toMatchObject({ pending: 1, available: 0 })
  })

  it('CX-11: outro organizador recebe "não encontrado"', async () => {
    const e = await mkEvent()
    expect(await isNotFound(getEventDashboard(B, e.id))).toBe(true)
  })

  it('só conta ingressos do próprio evento', async () => {
    const e1 = await mkEvent()
    const e2 = await mkEvent()
    await buy(e1.id, '0001')
    await buy(e2.id, '0001')
    await buy(e2.id, '0001')
    await settle()
    expect(await getEventDashboard(A, e1.id)).toMatchObject({ confirmed: 1, revenueCents: 10000 })
    expect(await getEventDashboard(A, e2.id)).toMatchObject({ confirmed: 2, revenueCents: 20000 })
  })
})
