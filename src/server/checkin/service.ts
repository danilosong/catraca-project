import { getOwnedEvent, type EventUser } from '@/server/events/service'
import { withEventLock } from '@/server/tickets/lock'
import { decideCheckIn } from './decide'
import { CHECKIN_MESSAGES, type CheckInMessage } from './messages'

export type CheckInResult = { message: CheckInMessage; released: boolean }

export function normalizeTicketCode(raw: string): string {
  return raw.trim().toUpperCase()
}

/**
 * Check-in (F06 D1). Evento de outro organizador ou inexistente → notFound() (getOwnedEvent), sem registrar nada.
 * Sob o lock do evento (serializa com o cancelamento), decide pela tabela do PRD e, se liberar, grava `checkedInAt`
 * com UPDATE condicional (CONFIRMED e ainda sem entrada): o registro único vale mesmo sem o lock.
 */
export async function checkInTicket(user: EventUser, eventId: string, rawCode: string): Promise<CheckInResult> {
  await getOwnedEvent(eventId, user)
  const code = normalizeTicketCode(rawCode)
  return withEventLock(eventId, async (tx, event) => {
    if (!event) return { message: CHECKIN_MESSAGES.invalid, released: false }
    const ticket = code ? await tx.ticket.findUnique({ where: { code } }) : null
    const message = decideCheckIn({ ticket, ticketEventId: ticket?.eventId ?? null, eventId, eventStatus: event.status })
    if (message !== CHECKIN_MESSAGES.released) return { message, released: false }
    const { count } = await tx.ticket.updateMany({
      where: { id: ticket!.id, status: 'CONFIRMED', checkedInAt: null },
      data: { checkedInAt: new Date() },
    })
    if (count !== 1) return { message: CHECKIN_MESSAGES.alreadyUsed, released: false }
    return { message: CHECKIN_MESSAGES.released, released: true }
  })
}
