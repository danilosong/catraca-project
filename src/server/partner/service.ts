import { z } from 'zod'
import { prisma } from '@/server/db'
import { listEventsForSale } from '@/server/events/service'
import { CARD_PATTERN, OCCUPYING_STATUSES, purchaseTicket } from '@/server/tickets'

export type PartnerEventDto = { id: string; name: string; startsAt: string; priceCents: number; availableSeats: number }

/** Eventos à venda (mesma regra da vitrine) com saldo real de vagas, calculado numa única query agregada. */
export async function listPartnerEvents(now = new Date()): Promise<PartnerEventDto[]> {
  const events = await listEventsForSale(now)
  if (events.length === 0) return []
  const grouped = await prisma.ticket.groupBy({
    by: ['eventId'],
    where: { eventId: { in: events.map((e) => e.id) }, status: { in: [...OCCUPYING_STATUSES] } },
    _count: { _all: true },
  })
  const occupied = new Map(grouped.map((g) => [g.eventId, g._count._all]))
  return events.map((e) => ({
    id: e.id,
    name: e.name,
    startsAt: e.startsAt.toISOString(),
    priceCents: e.priceCents,
    availableSeats: Math.max(0, e.capacity - (occupied.get(e.id) ?? 0)),
  }))
}

const purchaseBody = z.object({
  buyerEmail: z.string().email(),
  cardNumber: z.string().regex(CARD_PATTERN),
})

export type PurchaseBody = z.infer<typeof purchaseBody>

/** Corpo da compra: JSON válido, campos presentes, e-mail válido e cartão com 16 dígitos; senão null (→ 422). */
export function parsePurchaseBody(text: string): PurchaseBody | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  const parsed = purchaseBody.safeParse(raw)
  return parsed.success ? parsed.data : null
}

/** Compra pelo canal PARTNER_API, nunca vinculada a conta. */
export function purchaseForPartner(eventId: string, body: PurchaseBody) {
  return purchaseTicket({ eventId, channel: 'PARTNER_API', userId: null, buyerEmail: body.buyerEmail, cardNumber: body.cardNumber })
}
