import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/server/db'
import { purchaseTicket } from '@/server/tickets'
import { runSeed, partnerKey, sha256 } from '../../prisma/seed-lib'
import { withPartnerAuth } from '@/server/partner'
import { GET as listEvents } from '../../app/api/partner/events/route'
import { POST as purchase } from '../../app/api/partner/events/[eventId]/purchases/route'
import { GET as getTicketRoute } from '../../app/api/partner/tickets/[ticketId]/route'

const DAY = 24 * 3600 * 1000
const KEY = partnerKey()
const URL_BASE = 'http://localhost/api/partner'
let ORG: { id: string }
let P1: { id: string; email: string }

const headers = (key: string | null = KEY): Record<string, string> => ({
  ...(key === null ? {} : { 'x-api-key': key }),
  'content-type': 'application/json',
})
const callList = (key?: string | null) => listEvents(new NextRequest(`${URL_BASE}/events`, { headers: headers(key) }), {})
const callBuy = (eventId: string, body: unknown, key?: string | null) =>
  purchase(
    new NextRequest(`${URL_BASE}/events/${eventId}/purchases`, {
      method: 'POST',
      headers: headers(key),
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ eventId }) },
  )
const callTicket = (ticketId: string, key?: string | null) =>
  getTicketRoute(new NextRequest(`${URL_BASE}/tickets/${ticketId}`, { headers: headers(key) }), { params: Promise.resolve({ ticketId }) })

const OK_BODY = { buyerEmail: 'parceiro.cliente@example.com', cardNumber: '4000000000000001' }
const keys = (o: unknown) => Object.keys(o as object).sort()

function mkEvent(over: Record<string, unknown> = {}) {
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

describe('autenticação (AC-05.1)', () => {
  it('as três rotas retornam 401 unauthorized sem chave e com chave inválida, inclusive com corpo inválido', async () => {
    const e = await mkEvent()
    for (const key of [null, 'chave-errada', '']) {
      for (const res of [await callList(key), await callBuy(e.id, '{{{', key), await callBuy(e.id, { buyerEmail: 'x', cardNumber: '123' }, key), await callTicket('qualquer', key)]) {
        expect(res.status).toBe(401)
        expect(await res.json()).toEqual({ error: 'unauthorized' })
      }
    }
  })

  it('chave desativada retorna 401', async () => {
    await prisma.partnerApiKey.updateMany({ where: { keyHash: sha256(KEY) }, data: { active: false } })
    try {
      expect((await callList()).status).toBe(401)
    } finally {
      await prisma.partnerApiKey.updateMany({ where: { keyHash: sha256(KEY) }, data: { active: true } })
    }
    expect((await callList()).status).toBe(200)
  })
})

describe('erros inesperados', () => {
  it('erro no handler vira 500 {"error":"internal_error"} em JSON', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const res = await withPartnerAuth(async () => {
        throw new Error('boom')
      })(new NextRequest(`${URL_BASE}/events`, { headers: headers() }), {})
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual({ error: 'internal_error' })
    } finally {
      spy.mockRestore()
    }
  })

  it('falha na busca da chave também vira 500 internal_error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const find = vi.spyOn(prisma.partnerApiKey, 'findUnique').mockRejectedValueOnce(new Error('db fora'))
    try {
      const res = await callList()
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual({ error: 'internal_error' })
    } finally {
      find.mockRestore()
      log.mockRestore()
    }
  })
})

describe('GET /api/partner/events (CX-06)', () => {
  it('contrato: chaves exatas e tipos; rascunho, cancelado e iniciado excluídos; preço e vagas corretos', async () => {
    const pub = await mkEvent({ name: 'Publicado', capacity: 2, priceCents: 10000 })
    await mkEvent({ name: 'Rascunho', status: 'DRAFT', publishedAt: null })
    await mkEvent({ name: 'Cancelado', status: 'CANCELLED', cancelledAt: new Date() })
    await mkEvent({ name: 'Iniciado', startsAt: new Date(Date.now() - DAY) })
    const res = await callList()
    expect(res.status).toBe(200)
    const body = (await res.json()) as Array<Record<string, unknown>>
    expect(body).toHaveLength(1)
    expect(keys(body[0])).toEqual(['availableSeats', 'id', 'name', 'priceCents', 'startsAt'])
    expect(body[0]).toEqual({ id: pub.id, name: 'Publicado', startsAt: pub.startsAt.toISOString(), priceCents: 10000, availableSeats: 2 })
    expect(Number.isInteger(body[0].priceCents)).toBe(true)
    expect(new Date(body[0].startsAt as string).toISOString()).toBe(body[0].startsAt)
  })

  it('availableSeats desconta pendentes e confirmados (todos os canais) e devolve recusados', async () => {
    const e = await mkEvent({ capacity: 3 })
    await purchaseTicket({ eventId: e.id, channel: 'STOREFRONT', userId: P1.id, buyerEmail: P1.email, cardNumber: '4000000000000001' }, { delayScale: 0 })
    const api = await callBuy(e.id, OK_BODY)
    expect(api.status).toBe(202)
    const t = await prisma.ticket.findFirstOrThrow({ where: { channel: 'PARTNER_API' } })
    expect(((await (await callList()).json()) as Array<{ availableSeats: number }>)[0].availableSeats).toBe(1)
    await prisma.ticket.update({ where: { id: t.id }, data: { status: 'DECLINED' } })
    expect(((await (await callList()).json()) as Array<{ availableSeats: number }>)[0].availableSeats).toBe(2)
  })
})

describe('POST /api/partner/events/{eventId}/purchases', () => {
  it('202 pendente com chaves exatas, sem userId e vaga ocupada', async () => {
    const e = await mkEvent()
    const res = await callBuy(e.id, { ...OK_BODY, cardNumber: '4000000000000004' })
    expect(res.status).toBe(202)
    const body = await res.json()
    expect(keys(body)).toEqual(['code', 'status', 'ticketId'])
    expect(body.status).toBe('pending')
    const t = await prisma.ticket.findUniqueOrThrow({ where: { id: body.ticketId } })
    expect(t.channel).toBe('PARTNER_API')
    expect(t.userId).toBeNull()
    expect(t.code).toBe(body.code)
  })

  it('não vincula conta de participante mesmo com o e-mail dele', async () => {
    const e = await mkEvent()
    const res = await callBuy(e.id, { buyerEmail: P1.email, cardNumber: '4000000000000001' })
    expect(res.status).toBe(202)
    const t = await prisma.ticket.findUniqueOrThrow({ where: { id: (await res.json()).ticketId } })
    expect(t.userId).toBeNull()
  })

  it.each([
    ['JSON inválido', '{nao-json'],
    ['corpo vazio', ''],
    ['JSON que não é objeto', '[]'],
    ['buyerEmail ausente', { cardNumber: '4000000000000001' }],
    ['cardNumber ausente', { buyerEmail: 'a@b.com' }],
    ['e-mail malformado', { buyerEmail: 'sem-arroba', cardNumber: '4000000000000001' }],
    ['cartão 123', { buyerEmail: 'a@b.com', cardNumber: '123' }],
    ['cartão com 17 dígitos', { buyerEmail: 'a@b.com', cardNumber: '40000000000000011' }],
    ['cartão numérico (não string)', { buyerEmail: 'a@b.com', cardNumber: 4000000000000001 }],
  ])('422 invalid_request: %s', async (_n, body) => {
    const e = await mkEvent()
    const res = await callBuy(e.id, body)
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ error: 'invalid_request' })
    expect(await prisma.ticket.count()).toBe(0)
  })

  it('404 event_not_available: inexistente, rascunho e cancelado', async () => {
    const draft = await mkEvent({ status: 'DRAFT', publishedAt: null })
    const cancelled = await mkEvent({ status: 'CANCELLED', cancelledAt: new Date() })
    for (const id of ['nao-existe', draft.id, cancelled.id]) {
      const res = await callBuy(id, OK_BODY)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'event_not_available' })
    }
  })

  it('409 sold_out quando não há vaga', async () => {
    const e = await mkEvent({ capacity: 1 })
    expect((await callBuy(e.id, OK_BODY)).status).toBe(202)
    const res = await callBuy(e.id, OK_BODY)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'sold_out' })
  })

  it('prioridade 422 > 404 > 409', async () => {
    const full = await mkEvent({ capacity: 1 })
    await callBuy(full.id, OK_BODY)
    const bad = { buyerEmail: 'a@b.com', cardNumber: '123' }
    expect((await callBuy('nao-existe', bad)).status).toBe(422)
    expect((await callBuy(full.id, bad)).status).toBe(422)
    expect((await callBuy('nao-existe', OK_BODY)).status).toBe(404)
    expect((await callBuy(full.id, OK_BODY)).status).toBe(409)
  })
})

describe('GET /api/partner/tickets/{ticketId}', () => {
  it('200 com chaves exatas para ingresso da API e da vitrine; checkedIn booleano', async () => {
    const e = await mkEvent({ capacity: 3 })
    const apiT = await (await callBuy(e.id, OK_BODY)).json()
    const store = await purchaseTicket({ eventId: e.id, channel: 'STOREFRONT', userId: P1.id, buyerEmail: P1.email, cardNumber: '4000000000000001' }, { delayScale: 0 })
    for (const id of [apiT.ticketId, store.ticketId]) {
      const res = await callTicket(id)
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(keys(body)).toEqual(['checkedIn', 'code', 'eventId', 'status', 'ticketId'])
      expect(body).toMatchObject({ ticketId: id, eventId: e.id, status: 'pending', checkedIn: false })
    }
    await prisma.ticket.update({ where: { id: apiT.ticketId }, data: { status: 'CONFIRMED', checkedInAt: new Date() } })
    expect(await (await callTicket(apiT.ticketId)).json()).toMatchObject({ status: 'confirmed', checkedIn: true })
  })

  it('404 ticket_not_found', async () => {
    const res = await callTicket('nao-existe')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'ticket_not_found' })
  })
})
