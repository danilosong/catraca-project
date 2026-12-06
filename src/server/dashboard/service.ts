import type { Event } from '@/generated/prisma/client'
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

type Row = { confirmed: bigint; pending: bigint; checkins: bigint; revenue_cents: bigint; refunded: bigint }

/** Indicadores do evento em uma única consulta agregada (mesmo snapshot). Sem checagem de dono: use `getEventDashboard`. */
export async function computeEventDashboard(event: Pick<Event, 'id' | 'capacity' | 'status'>): Promise<EventDashboard> {
  const [row] = await prisma.$queryRaw<Row[]>`
    SELECT
      COUNT(*) FILTER (WHERE status = 'CONFIRMED')                               AS confirmed,
      COUNT(*) FILTER (WHERE status = 'PENDING')                                 AS pending,
      COUNT(*) FILTER (WHERE status = 'CONFIRMED' AND "checkedInAt" IS NOT NULL) AS checkins,
      COALESCE(SUM("priceCents") FILTER (WHERE status = 'CONFIRMED'), 0)         AS revenue_cents,
      COUNT(*) FILTER (WHERE status = 'REFUNDED')                                AS refunded
    FROM "Ticket" WHERE "eventId" = ${event.id}`
  const confirmed = Number(row.confirmed)
  const pending = Number(row.pending)
  return {
    confirmed,
    pending,
    checkins: Number(row.checkins),
    available: event.status === 'CANCELLED' ? 0 : Math.max(0, event.capacity - confirmed - pending),
    revenueCents: Number(row.revenue_cents),
    refunded: Number(row.refunded),
  }
}

/** Painel do evento: só o organizador proprietário (outro organizador recebe `notFound()`). */
export async function getEventDashboard(user: EventUser, eventId: string): Promise<EventDashboard> {
  const event = await getOwnedEvent(eventId, user)
  return computeEventDashboard(event)
}
