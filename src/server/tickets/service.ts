import type { Prisma, SalesChannel, Ticket } from '@/generated/prisma/client'
import { prisma } from '@/server/db'
import { env } from '@/server/env'
import { generateTicketCode } from './code'
import { EventNotAvailableError, InvalidCardError, SoldOutError } from './errors'
import { planPayment } from './gateway'
import { withEventLock, type Tx } from './lock'

export const CARD_PATTERN = /^\d{16}$/
/** Status que ocupam vaga. */
export const OCCUPYING_STATUSES = ['PENDING', 'CONFIRMED'] as const

export type PurchaseInput = {
  eventId: string
  channel: SalesChannel
  /** Somente no canal STOREFRONT (vínculo com "Meus ingressos"); a API de parceiros não informa. */
  userId?: string | null
  buyerEmail: string
  cardNumber: string
}
export type PurchaseOptions = { now?: Date; delayScale?: number; generateCode?: () => string }
export type PurchaseResult = { ticketId: string; code: string; status: 'pending' }
export type Availability = { capacity: number; occupied: number; available: number }
export type TicketView = { ticketId: string; code: string; eventId: string; status: ApiTicketStatus; checkedIn: boolean }

export type ApiTicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded'
const API_STATUS: Record<Ticket['status'], ApiTicketStatus> = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  DECLINED: 'declined',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
}
export const toApiStatus = (s: Ticket['status']): ApiTicketStatus => API_STATUS[s]

/** Vagas ocupadas (pendentes + confirmados, todos os canais). Chame dentro de `withEventLock` para decidir sobre vagas. */
export function countOccupied(db: Tx | typeof prisma, eventId: string): Promise<number> {
  return db.ticket.count({ where: { eventId, status: { in: [...OCCUPYING_STATUSES] } } })
}

async function allocateCode(tx: Tx, generate: () => string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = generate()
    if (!(await tx.ticket.findUnique({ where: { code }, select: { id: true } }))) return code
  }
  throw new Error('Não foi possível gerar um código de ingresso único')
}

async function purchaseOnce(input: PurchaseInput, options: PurchaseOptions): Promise<PurchaseResult> {
  const now = options.now ?? new Date()
  const plan = planPayment(input.cardNumber, options.delayScale ?? env.GATEWAY_DELAY_SCALE)
  return withEventLock(input.eventId, async (tx, event) => {
    // Mesmo critério de getEventForSale: publicado e não iniciado.
    if (!event || event.status !== 'PUBLISHED' || event.startsAt <= now) throw new EventNotAvailableError()
    if ((await countOccupied(tx, event.id)) >= event.capacity) throw new SoldOutError()
    const code = await allocateCode(tx, options.generateCode ?? generateTicketCode)
    const ticket = await tx.ticket.create({
      data: {
        code,
        eventId: event.id,
        channel: input.channel,
        userId: input.channel === 'STOREFRONT' ? (input.userId ?? null) : null,
        buyerEmail: input.buyerEmail,
        priceCents: event.priceCents,
        status: 'PENDING',
        paymentJob: {
          create: { cardLast4: plan.cardLast4, outcome: plan.outcome, dueAt: new Date(now.getTime() + plan.delayMs) },
        },
      },
    })
    return { ticketId: ticket.id, code: ticket.code, status: 'pending' as const }
  })
}

const isCodeCollision = (e: unknown) => {
  const err = e as { code?: string; meta?: { target?: unknown } }
  return err?.code === 'P2002' && JSON.stringify(err.meta ?? {}).includes('code')
}

/**
 * Compra de um ingresso (compartilhada por vitrine e API). Ordem dos erros: cartão -> evento -> vaga.
 * Retorna sem esperar o gateway; o ingresso nasce PENDING e ocupa uma vaga.
 * @throws InvalidCardError | EventNotAvailableError | SoldOutError
 */
export async function purchaseTicket(input: PurchaseInput, options: PurchaseOptions = {}): Promise<PurchaseResult> {
  if (!CARD_PATTERN.test(input.cardNumber)) throw new InvalidCardError()
  for (let attempt = 0; ; attempt++) {
    try {
      return await purchaseOnce(input, options)
    } catch (e) {
      // Colisão de código entre eventos diferentes (corrida rara): tenta de novo com outro código.
      if (isCodeCollision(e) && attempt < 4) continue
      throw e
    }
  }
}

/** Disponibilidade: lotação - ocupação; zero se cancelado. Retorna null se o evento não existe. */
export async function getAvailability(eventId: string, db: Tx | typeof prisma = prisma): Promise<Availability | null> {
  const event = await db.event.findUnique({ where: { id: eventId }, select: { capacity: true, status: true } })
  if (!event) return null
  const occupied = await countOccupied(db, eventId)
  const available = event.status === 'CANCELLED' ? 0 : Math.max(0, event.capacity - occupied)
  return { capacity: event.capacity, occupied, available }
}

/** Consulta de ingresso de qualquer canal (formato da API de parceiros). */
export async function getTicket(ticketId: string): Promise<TicketView | null> {
  const t = await prisma.ticket.findUnique({ where: { id: ticketId } })
  if (!t) return null
  return { ticketId: t.id, code: t.code, eventId: t.eventId, status: toApiStatus(t.status), checkedIn: t.checkedInAt !== null }
}

export type UserTicket = Prisma.TicketGetPayload<{ omit: { declineReason: true }; include: { event: { select: { id: true; name: true; startsAt: true; venue: true; status: true } } } }>

/** "Meus ingressos": só compras STOREFRONT da conta informada (mais recentes primeiro). */
export function listUserTickets(userId: string): Promise<UserTicket[]> {
  return prisma.ticket.findMany({
    where: { userId, channel: 'STOREFRONT' },
    omit: { declineReason: true }, // motivo interno da recusa nunca sai do servidor
    include: { event: { select: { id: true, name: true, startsAt: true, venue: true, status: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
}
