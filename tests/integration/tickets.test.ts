import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import {
  EventNotAvailableError,
  InvalidCardError,
  SoldOutError,
  getAvailability,
  getTicket,
  listUserTickets,
  purchaseTicket,
} from '@/server/tickets'
import { updateEvent } from '@/server/events/service'
import { runSeed } from '../../prisma/seed-lib'

let ORG: { id: string }
let P1: { id: string; email: string }
let P2: { id: string; email: string }

const DAY = 24 * 3600 * 1000
const CARD = '4000000000000001'
// Escala 0: o job já nasce vencido; estes testes não rodam o worker.
const buy = (eventId: string, over: Partial<Parameters<typeof purchaseTicket>[0]> = {}) =>
  purchaseTicket({ eventId, channel: 'STOREFRONT', userId: P1.id, buyerEmail: P1.email, cardNumber: CARD, ...over }, { delayScale: 0 })

async function mkEvent(over: Record<string, unknown> = {}) {
  return prisma.event.create({
    data: { organizerId: ORG.id, name: 'Show', startsAt: new Date(Date.now() + 30 * DAY), venue: 'Teatro', capacity: 2, priceCents: 10000, status: 'PUBLISHED', publishedAt: new Date(), ...over },
  })
}

beforeAll(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.session.deleteMany()
  await prisma.user.deleteMany()
  await runSeed(prisma)
  ORG = await prisma.user.findUniqueOrThrow({ where: { email: 'organizador.a@catraca.local' } })
  P1 = await prisma.user.findUniqueOrThrow({ where: { email: 'participante@catraca.local' } })
  P2 = await prisma.user.create({ data: { name: 'Outro', email: 'outro@catraca.local', role: 'PARTICIPANT', passwordHash: 'x' } })
})
beforeEach(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
})
afterAll(async () => {
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.$disconnect()
})

describe('código único', () => {
  it('gera códigos distintos de 8 caracteres e repete o sorteio quando há colisão', async () => {
    const ev = await mkEvent({ capacity: 10 })
    const a = await buy(ev.id)
    expect(a.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/)
    const seq = [a.code, a.code, 'BBBBBBBB']
    let i = 0
    const b = await purchaseTicket(
      { eventId: ev.id, channel: 'STOREFRONT', userId: P1.id, buyerEmail: P1.email, cardNumber: CARD },
      { delayScale: 0, generateCode: () => seq[i++] },
    )
    expect(b.code).toBe('BBBBBBBB')
    expect(i).toBe(3)
    const codes = await prisma.ticket.findMany({ select: { code: true } })
    expect(new Set(codes.map((c) => c.code)).size).toBe(2)
  })
  it('o banco recusa código duplicado', async () => {
    const ev = await mkEvent()
    const a = await buy(ev.id)
    await expect(
      prisma.ticket.create({ data: { code: a.code, eventId: ev.id, channel: 'PARTNER_API', buyerEmail: 'x@y.z', priceCents: 1 } }),
    ).rejects.toMatchObject({ code: 'P2002' })
  })
})

describe('purchaseTicket', () => {
  it('compra aceita fica pendente, sem check-in, com preço vigente e job de pagamento sem número do cartão', async () => {
    const ev = await mkEvent()
    const r = await buy(ev.id)
    expect(r).toMatchObject({ status: 'pending' })
    const t = await prisma.ticket.findUniqueOrThrow({ where: { id: r.ticketId }, include: { paymentJob: true } })
    expect(t).toMatchObject({ status: 'PENDING', userId: P1.id, channel: 'STOREFRONT', priceCents: 10000, checkedInAt: null, eventId: ev.id })
    expect(t.paymentJob).toMatchObject({ cardLast4: '0001', outcome: 'APPROVE', processedAt: null, attempts: 0 })
    expect(JSON.stringify(t)).not.toContain(CARD)
  })
  it.each(['400000000000001', '40000000000000011', '4000 0000 0000 0001', 'abcdefghijklmnop', ''])('cartão %j não cria ingresso', async (card) => {
    const ev = await mkEvent()
    await expect(buy(ev.id, { cardNumber: card })).rejects.toBeInstanceOf(InvalidCardError)
    expect(await prisma.ticket.count()).toBe(0)
  })
  it('cartão inválido tem prioridade sobre evento inexistente e esgotado (ordem cartão -> evento -> vaga)', async () => {
    await expect(buy('nao-existe', { cardNumber: '123' })).rejects.toBeInstanceOf(InvalidCardError)
    const ev = await mkEvent({ capacity: 1 })
    await buy(ev.id)
    await expect(buy(ev.id, { cardNumber: '123' })).rejects.toBeInstanceOf(InvalidCardError)
    await expect(buy('nao-existe')).rejects.toBeInstanceOf(EventNotAvailableError)
  })
  it('rascunho, cancelado, já iniciado e inexistente são rejeitados sem criar ingresso', async () => {
    for (const over of [{ status: 'DRAFT', publishedAt: null }, { status: 'CANCELLED', cancelledAt: new Date() }, { startsAt: new Date(Date.now() - 1000) }]) {
      const ev = await mkEvent(over)
      await expect(buy(ev.id)).rejects.toBeInstanceOf(EventNotAvailableError)
    }
    await expect(buy('nao-existe')).rejects.toBeInstanceOf(EventNotAvailableError)
    expect(await prisma.ticket.count()).toBe(0)
  })
  it('publicar depois habilita a compra com o preço vigente (CX-03)', async () => {
    const ev = await mkEvent({ status: 'DRAFT', publishedAt: null })
    await expect(buy(ev.id)).rejects.toBeInstanceOf(EventNotAvailableError)
    await prisma.event.update({ where: { id: ev.id }, data: { status: 'PUBLISHED', priceCents: 12345 } })
    const r = await buy(ev.id)
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: r.ticketId } })).priceCents).toBe(12345)
  })
  it('esgotado quando pendentes + confirmados == lotação; recusa libera a vaga', async () => {
    const ev = await mkEvent({ capacity: 2 })
    const a = await buy(ev.id)
    await buy(ev.id)
    await expect(buy(ev.id)).rejects.toBeInstanceOf(SoldOutError)
    await prisma.ticket.update({ where: { id: a.ticketId }, data: { status: 'DECLINED' } })
    await expect(buy(ev.id)).resolves.toBeTruthy()
  })
  it('preço do ingresso não muda quando o evento é editado', async () => {
    const ev = await mkEvent()
    const r = await buy(ev.id)
    await prisma.event.update({ where: { id: ev.id }, data: { priceCents: 15000 } })
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: r.ticketId } })).priceCents).toBe(10000)
  })
  it('canal PARTNER_API não grava vínculo com conta, mesmo com o e-mail de um participante', async () => {
    const ev = await mkEvent()
    const r = await buy(ev.id, { channel: 'PARTNER_API', userId: P1.id, buyerEmail: P1.email })
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: r.ticketId } })).userId).toBeNull()
  })
})

describe('consultas', () => {
  it('pendente ocupa vaga, confirmado também, recusado/cancelado/estornado não; cancelado retorna 0', async () => {
    const ev = await mkEvent({ capacity: 5 })
    const t1 = await buy(ev.id)
    const t2 = await buy(ev.id)
    const t3 = await buy(ev.id)
    expect(await getAvailability(ev.id)).toEqual({ capacity: 5, occupied: 3, available: 2 })
    await prisma.ticket.update({ where: { id: t1.ticketId }, data: { status: 'CONFIRMED' } })
    await prisma.ticket.update({ where: { id: t2.ticketId }, data: { status: 'DECLINED' } })
    await prisma.ticket.update({ where: { id: t3.ticketId }, data: { status: 'REFUNDED' } })
    expect(await getAvailability(ev.id)).toEqual({ capacity: 5, occupied: 1, available: 4 })
    await prisma.event.update({ where: { id: ev.id }, data: { status: 'CANCELLED' } })
    expect(await getAvailability(ev.id)).toMatchObject({ available: 0 })
    expect(await getAvailability('nao-existe')).toBeNull()
  })
  it('getTicket devolve o formato da API e null para inexistente', async () => {
    const ev = await mkEvent()
    const r = await buy(ev.id)
    expect(await getTicket(r.ticketId)).toEqual({ ticketId: r.ticketId, code: r.code, eventId: ev.id, status: 'pending', checkedIn: false })
    await prisma.ticket.update({ where: { id: r.ticketId }, data: { status: 'CONFIRMED', checkedInAt: new Date() } })
    expect(await getTicket(r.ticketId)).toMatchObject({ status: 'confirmed', checkedIn: true })
    expect(await getTicket('nao-existe')).toBeNull()
  })
  it('listUserTickets mostra só as compras da conta no canal STOREFRONT (CX-02)', async () => {
    const ev = await mkEvent({ capacity: 10 })
    const a = await buy(ev.id)
    const b = await buy(ev.id, { userId: P2.id, buyerEmail: P2.email })
    await buy(ev.id, { channel: 'PARTNER_API', buyerEmail: P1.email })
    expect((await listUserTickets(P1.id)).map((t) => t.id)).toEqual([a.ticketId])
    expect((await listUserTickets(P2.id)).map((t) => t.id)).toEqual([b.ticketId])
    expect((await listUserTickets(P1.id))[0].event.name).toBe('Show')
  })
})

describe('concorrência (R07)', () => {
  it.each([1, 2])('30 compras paralelas em lotação 5: exatamente 5 sucessos e 25 esgotados (rodada %i)', async () => {
    const ev = await mkEvent({ capacity: 5 })
    const results = await Promise.allSettled(Array.from({ length: 30 }, () => buy(ev.id)))
    const ok = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    expect(rejected.map((r) => String(r.reason?.name ?? r.reason))).toEqual(Array(25).fill('SoldOutError'))
    expect(ok).toHaveLength(5)
    expect(await prisma.ticket.count({ where: { eventId: ev.id } })).toBe(5)
    expect(await getAvailability(ev.id)).toEqual({ capacity: 5, occupied: 5, available: 0 })
    expect(new Set(await prisma.ticket.findMany({ where: { eventId: ev.id }, select: { code: true } }).then((r) => r.map((x) => x.code))).size).toBe(5)
  })
})

describe('lotação na edição (AC-03.5, CX-15)', () => {
  const raw = (capacity: number, over: Record<string, string> = {}) => {
    const d = new Date(Date.now() + 30 * DAY)
    const pad = (n: number) => String(n).padStart(2, '0')
    return { name: 'Show', startsAt: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T12:00`, venue: 'Teatro', capacity: String(capacity), price: '100', ...over }
  }
  it('rejeita reduzir abaixo da ocupação (pendente + confirmado) e aceita igual e aumento', async () => {
    const ev = await mkEvent({ capacity: 2 })
    const a = await buy(ev.id)
    await buy(ev.id)
    await prisma.ticket.update({ where: { id: a.ticketId }, data: { status: 'CONFIRMED' } })
    const low = await updateEvent(ORG, ev.id, raw(1))
    expect(low.ok).toBe(false)
    if (!low.ok) expect(low.fieldErrors?.capacity).toMatch(/ocupação atual.*2/)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).capacity).toBe(2)
    expect((await updateEvent(ORG, ev.id, raw(2))).ok).toBe(true)
    expect((await updateEvent(ORG, ev.id, raw(3))).ok).toBe(true)
    expect(await getAvailability(ev.id)).toEqual({ capacity: 3, occupied: 2, available: 1 })
  })
  it('recusado não conta na ocupação: reduzir é permitido', async () => {
    const ev = await mkEvent({ capacity: 2 })
    const a = await buy(ev.id)
    await buy(ev.id)
    await prisma.ticket.update({ where: { id: a.ticketId }, data: { status: 'DECLINED' } })
    expect((await updateEvent(ORG, ev.id, raw(1))).ok).toBe(true)
  })
  it('editar o preço não altera o preço de ingressos já comprados (4.2)', async () => {
    const ev = await mkEvent({ capacity: 2 })
    const t = await buy(ev.id)
    expect((await updateEvent(ORG, ev.id, raw(2, { price: '150' }))).ok).toBe(true)
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).priceCents).toBe(15000)
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: t.ticketId } })).priceCents).toBe(10000)
  })
  it('edição de lotação e compra simultâneas nunca deixam ocupação acima da lotação', async () => {
    for (let round = 0; round < 8; round++) {
      const ev = await mkEvent({ capacity: 3 })
      await buy(ev.id)
      await buy(ev.id)
      const [edit, purchase] = await Promise.allSettled([updateEvent(ORG, ev.id, raw(2)), buy(ev.id)])
      const a = (await getAvailability(ev.id))!
      expect(a.occupied).toBeLessThanOrEqual(a.capacity)
      // Exatamente um dos dois vence: ou a lotação caiu para 2 (compra esgotada) ou a compra entrou (edição rejeitada).
      const editOk = edit.status === 'fulfilled' && edit.value.ok
      expect(editOk).toBe(purchase.status === 'rejected')
    }
  })
})
