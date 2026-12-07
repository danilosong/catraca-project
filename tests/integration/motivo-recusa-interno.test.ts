import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { computeEventDashboard } from '@/server/dashboard/service'
import { getTicket, listUserTickets, purchaseTicket } from '@/server/tickets'
import { assertSafeTestDatabaseUrl } from '../../src/server/default-db-url'
import { partnerKey, runSeed } from '../../prisma/seed-lib'
import { GET as getTicketRoute } from '../../app/api/partner/tickets/[ticketId]/route'
import { MAX_ATTEMPTS, processDueJobs, processNextJob } from '../../scripts/worker-core.mjs'

// Tarefa 3.1: o motivo interno da recusa nunca aparece na UI, na API de parceiros nem no painel.
const DAY = 24 * 3600 * 1000
let ORG: { id: string }
let P: { id: string; email: string }
let pool: pg.Pool

beforeAll(async () => {
  const url = new URL(assertSafeTestDatabaseUrl())
  const schema = url.searchParams.get('schema')!
  url.searchParams.delete('schema')
  pool = new pg.Pool({ connectionString: url.toString(), max: 5, options: `-c search_path=${schema}` })
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.session.deleteMany()
  await prisma.user.deleteMany()
  await runSeed(prisma)
  ORG = await prisma.user.findUniqueOrThrow({ where: { email: 'organizador.a@catraca.local' } })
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

/** Compra e leva o ingresso à recusa por esgotamento (cinco falhas definitivas e o passo de esgotamento). */
async function declinedByExhaustion(channel: 'STOREFRONT' | 'PARTNER_API') {
  const ev = await prisma.event.create({
    data: { organizerId: ORG.id, name: 'Show', startsAt: new Date(Date.now() + 30 * DAY), venue: 'Teatro', capacity: 2, priceCents: 10000, status: 'PUBLISHED', publishedAt: new Date() },
  })
  const t = await purchaseTicket(
    { eventId: ev.id, channel, userId: channel === 'STOREFRONT' ? P.id : null, buyerEmail: P.email, cardNumber: '4000000000000001' },
    { delayScale: 0 },
  )
  const faults = { beforeCharge: () => { throw new Error('rede') } }
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    await prisma.paymentJob.update({ where: { ticketId: t.ticketId }, data: { dueAt: new Date(0) } })
    await processNextJob(pool, { faults })
  }
  await processDueJobs(pool)
  expect(await prisma.ticket.findUniqueOrThrow({ where: { id: t.ticketId } })).toMatchObject({ status: 'DECLINED', declineReason: 'RETRIES_EXHAUSTED' })
  return { ev, t }
}

describe('motivo interno não exposto (3.1)', () => {
  it('API de parceiros: status "declined", chaves exatas e nenhum rastro do motivo', async () => {
    const { t } = await declinedByExhaustion('PARTNER_API')
    const res = await getTicketRoute(
      new NextRequest(`http://localhost/api/partner/tickets/${t.ticketId}`, { headers: { 'x-api-key': partnerKey() } }),
      { params: Promise.resolve({ ticketId: t.ticketId }) },
    )
    expect(res.status).toBe(200)
    const text = await res.text()
    const body = JSON.parse(text)
    expect(body.status).toBe('declined')
    expect(Object.keys(body).sort()).toEqual(['checkedIn', 'code', 'eventId', 'status', 'ticketId'])
    expect(text).not.toMatch(/RETRIES_EXHAUSTED|GATEWAY_DECLINED|declineReason|reason/i)
  })

  it('serviços da UI (getTicket e Meus ingressos): "declined" sem o motivo', async () => {
    const { t } = await declinedByExhaustion('STOREFRONT')
    const view = await getTicket(t.ticketId)
    expect(view).toMatchObject({ status: 'declined' })
    const mine = await listUserTickets(P.id)
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({ status: 'DECLINED' }) // a UI traduz o enum para "recusado"
    expect(mine[0]).not.toHaveProperty('declineReason')
    expect(JSON.stringify([view, mine])).not.toMatch(/RETRIES_EXHAUSTED|GATEWAY_DECLINED|declineReason/)
  })

  it('painel: recusado por esgotamento não conta nem ocupa vaga, igual a uma recusa comum', async () => {
    const { ev } = await declinedByExhaustion('STOREFRONT')
    const dash = await computeEventDashboard(ev.id)
    expect(dash).toEqual({ confirmed: 0, pending: 0, checkins: 0, available: 2, revenueCents: 0, refunded: 0 })
    expect(JSON.stringify(dash)).not.toMatch(/RETRIES_EXHAUSTED|GATEWAY_DECLINED|declineReason/)
  })

  it('o código de UI e de API (app/ e src/, exceto o cliente gerado) só referencia o motivo interno para omiti-lo', () => {
    const hits: string[] = []
    const walk = (dir: string) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n)
        if (p.includes(join('src', 'generated'))) continue
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.(ts|tsx)$/.test(n) && /declineReason|RETRIES_EXHAUSTED|GATEWAY_DECLINED/.test(readFileSync(p, 'utf8').replace(/omit: \{ declineReason: true \}/g, ''))) hits.push(p)
      }
    }
    walk(join(process.cwd(), 'app'))
    walk(join(process.cwd(), 'src'))
    expect(hits).toEqual([])
  })
})
