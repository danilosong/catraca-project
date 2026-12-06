import { withEventLock } from '@/server/tickets/lock'
import type { Event } from '@/generated/prisma/client'
import { getOwnedEvent, type EventUser } from './service'

export const CANCEL_NOT_PUBLISHED_MESSAGE = 'Só é possível cancelar um evento publicado'

export type CancelResult =
  | { ok: true; event: Event; refunded: number; cancelled: number }
  | { ok: false; message: string }

/**
 * F04 D1: cancelamento atômico. Sob o lock do evento (evento antes de ingressos), muda o evento para
 * CANCELLED, confirmados para REFUNDED (inclusive com check-in) e pendentes para CANCELLED, no mesmo commit.
 * Recusados não mudam. Não trava PaymentJob: o worker consome o job tardio como no-op (D2).
 * Evento de outro organizador ou inexistente → notFound() (getOwnedEvent).
 */
export async function cancelEvent(user: EventUser, eventId: string, now = new Date()): Promise<CancelResult> {
  await getOwnedEvent(eventId, user)
  const r = await withEventLock(eventId, async (tx) => {
    const { count } = await tx.event.updateMany({
      where: { id: eventId, organizerId: user.id, status: 'PUBLISHED' },
      data: { status: 'CANCELLED', cancelledAt: now },
    })
    if (count === 0) return null
    const refunded = (await tx.ticket.updateMany({ where: { eventId, status: 'CONFIRMED' }, data: { status: 'REFUNDED' } })).count
    const cancelled = (await tx.ticket.updateMany({ where: { eventId, status: 'PENDING' }, data: { status: 'CANCELLED' } })).count
    return { refunded, cancelled }
  })
  if (!r) return { ok: false, message: CANCEL_NOT_PUBLISHED_MESSAGE }
  return { ok: true, event: await getOwnedEvent(eventId, user), ...r }
}
