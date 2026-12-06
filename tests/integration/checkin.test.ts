import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { checkInTicket } from '@/server/checkin/service'
import { CHECKIN_MESSAGES as M } from '@/server/checkin/messages'
import { cancelEvent } from '@/server/events/cancel'
import { purchaseTicket } from '@/server/tickets'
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
const mkEvent = (organizerId = A.id) =>
  prisma.event.create({
    data: { organizerId, name: 'Show', startsAt: new Date(Date.now() + 30 * DAY), venue: 'Teatro', capacity: 5, priceCents: 5000, status: 'PUBLISHED', publishedAt: new Date() },
  })
const buy = (eventId: string, last4: string, channel: 'STOREFRONT' | 'PARTNER_API' = 'STOREFRONT') =>
  purchaseTicket(
    { eventId, channel, userId: channel === 'STOREFRONT' ? P.id : null, buyerEmail: P.email, cardNumber: `400000000000${last4}` },
    { delayScale: 0 },
  )
const isNotFound = (p: Promise<unknown>) => p.then(() => false, (e: { digest?: string }) => String(e?.digest).includes('NEXT_HTTP_ERROR_FALLBACK;404') || String(e?.digest) === 'NEXT_NOT_FOUND')
const row = (id: string) => prisma.ticket.findUniqueOrThrow({ where: { id } })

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

describe('checkInTicket', () => {
  it('sequência do roteiro: liberada, já utilizado, não confirmado, inválido; status preservado', async () => {
    const ev = await mkEvent()
    const c1 = await buy(ev.id, '0001')
    const c2 = await buy(ev.id, '0002')
    await processDueJobs(pool)
    expect((await checkInTicket(A, ev.id, c1.code)).message).toBe(M.released)
    expect((await checkInTicket(A, ev.id, c1.code)).message).toBe(M.alreadyUsed)
    expect((await checkInTicket(A, ev.id, c2.code)).message).toBe(M.notConfirmed)
    expect((await checkInTicket(A, ev.id, 'ZZZZZZZZ')).message).toBe(M.invalid)
    const t = await row(c1.ticketId)
    expect(t.status).toBe('CONFIRMED')
    expect(t.checkedInAt).not.toBeNull()
    expect((await row(c2.ticketId)).checkedInAt).toBeNull()
  })

  it('pendente não é liberado; código vazio é inválido', async () => {
    const ev = await mkEvent()
    const p = await buy(ev.id, '0003')
    expect((await checkInTicket(A, ev.id, p.code)).message).toBe(M.notConfirmed)
    expect((await checkInTicket(A, ev.id, '   ')).message).toBe(M.invalid)
  })

  it('normaliza espaços (inclusive internos) e minúsculas', async () => {
    const ev = await mkEvent()
    const c = await buy(ev.id, '0001')
    await processDueJobs(pool)
    expect((await checkInTicket(A, ev.id, `  ${c.code.slice(0, 4).toLowerCase()} ${c.code.slice(4).toLowerCase()}  `)).message).toBe(M.released)
  })

  it('código de outro evento é inválido e nada é registrado', async () => {
    const e1 = await mkEvent()
    const e2 = await mkEvent(B.id)
    const c3 = await buy(e2.id, '0001', 'PARTNER_API')
    await processDueJobs(pool)
    expect((await checkInTicket(A, e1.id, c3.code)).message).toBe(M.invalid)
    expect((await row(c3.ticketId)).checkedInAt).toBeNull()
  })

  it('ingresso da API recebe check-in e a consulta do parceiro mostra confirmed e checkedIn', async () => {
    const { getTicket } = await import('@/server/tickets')
    const ev = await mkEvent()
    const c = await buy(ev.id, '0001', 'PARTNER_API')
    await processDueJobs(pool)
    expect((await checkInTicket(A, ev.id, c.code)).message).toBe(M.released)
    expect(await getTicket(c.ticketId)).toMatchObject({ status: 'confirmed', checkedIn: true })
  })

  it('B (não proprietário) recebe "não encontrado" e nada é registrado (CX-08)', async () => {
    const ev = await mkEvent()
    const c = await buy(ev.id, '0001')
    await processDueJobs(pool)
    expect(await isNotFound(checkInTicket(B, ev.id, c.code))).toBe(true)
    expect((await row(c.ticketId)).checkedInAt).toBeNull()
  })

  it('evento cancelado: ação direta devolve "Evento cancelado" e não registra (CX-10)', async () => {
    const ev = await mkEvent()
    const c = await buy(ev.id, '0001')
    const rec = await buy(ev.id, '0002')
    await processDueJobs(pool)
    await cancelEvent(A, ev.id)
    expect((await checkInTicket(A, ev.id, c.code)).message).toBe(M.cancelled)
    expect((await checkInTicket(A, ev.id, rec.code)).message).toBe(M.cancelled)
    expect((await checkInTicket(A, ev.id, 'ZZZZZZZZ')).message).toBe(M.invalid)
    expect((await row(c.ticketId)).checkedInAt).toBeNull()
  })

  it('tentativas simultâneas: exatamente uma liberação e as demais "já utilizado" (20 iterações)', async () => {
    for (let i = 0; i < 20; i++) {
      const ev = await mkEvent()
      const c = await buy(ev.id, '0001', i % 2 ? 'PARTNER_API' : 'STOREFRONT')
      await processDueJobs(pool)
      const rs = await Promise.all([checkInTicket(A, ev.id, c.code), checkInTicket(A, ev.id, c.code), checkInTicket(A, ev.id, c.code)])
      expect(rs.filter((r) => r.message === M.released)).toHaveLength(1)
      expect(rs.filter((r) => r.message === M.alreadyUsed)).toHaveLength(2)
      expect((await row(c.ticketId)).status).toBe('CONFIRMED')
    }
  })

  it('corrida com cancelamento: nunca libera depois de cancelado (20 iterações)', async () => {
    for (let i = 0; i < 20; i++) {
      const ev = await mkEvent()
      const c = await buy(ev.id, '0001')
      await processDueJobs(pool)
      const [r] = await Promise.all([checkInTicket(A, ev.id, c.code), cancelEvent(A, ev.id)])
      const t = await row(c.ticketId)
      if (r.released) expect(t.checkedInAt).not.toBeNull()
      else {
        expect(r.message).toBe(M.cancelled)
        expect(t.checkedInAt).toBeNull()
      }
      expect(t.status).toBe('REFUNDED')
    }
  })
})
