import { notFound } from 'next/navigation'
import { prisma } from '@/server/db'
import { getOwnedEvent } from '@/server/events/service'

type EventUser = Parameters<typeof getOwnedEvent>[1]

export type EventDashboard = {
  confirmed: number
  pending: number
  checkins: number
  /** Vagas disponíveis: mesma regra de `getAvailability` (zero em evento cancelado). */
  available: number
  /** Soma dos preços registrados na compra dos ingressos confirmados, em centavos. */
  revenueCents: number
  refunded: number
}

type Row = { status: string; capacity: number; confirmed: bigint; pending: bigint; checkins: bigint; revenue_cents: bigint; refunded: bigint }

/**
 * Indicadores do evento em uma única instrução SQL: status, lotação e contagens saem do mesmo snapshot, então
 * `available` nunca mistura um evento cancelado com contagens antigas. Sem checagem de dono: use `getEventDashboard`.
 */
export async function computeEventDashboard(eventId: string): Promise<EventDashboard> {
  const [row] = await prisma.$queryRaw<Row[]>`
    SELECT
      e.status::text AS status,
      e.capacity AS capacity,
      COUNT(t.id) FILTER (WHERE t.status = 'CONFIRMED')                                 AS confirmed,
      COUNT(t.id) FILTER (WHERE t.status = 'PENDING')                                   AS pending,
      COUNT(t.id) FILTER (WHERE t.status = 'CONFIRMED' AND t."checkedInAt" IS NOT NULL) AS checkins,
      COALESCE(SUM(t."priceCents") FILTER (WHERE t.status = 'CONFIRMED'), 0)            AS revenue_cents,
      COUNT(t.id) FILTER (WHERE t.status = 'REFUNDED')                                  AS refunded
    FROM "Event" e LEFT JOIN "Ticket" t ON t."eventId" = e.id
    WHERE e.id = ${eventId}
    GROUP BY e.id`
  if (!row) notFound()
  const confirmed = Number(row.confirmed)
  const pending = Number(row.pending)
  return {
    confirmed,
    pending,
    checkins: Number(row.checkins),
    available: row.status === 'CANCELLED' ? 0 : Math.max(0, row.capacity - confirmed - pending),
    revenueCents: Number(row.revenue_cents),
    refunded: Number(row.refunded),
  }
}

/** Painel do evento: só o organizador proprietário (outro organizador recebe `notFound()`). */
export async function getEventDashboard(user: EventUser, eventId: string): Promise<EventDashboard> {
  const event = await getOwnedEvent(eventId, user)
  return computeEventDashboard(event.id)
}
