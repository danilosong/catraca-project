import type { EventStatus, TicketStatus } from '@/generated/prisma/client'
import { CHECKIN_MESSAGES, type CheckInMessage } from './messages'

export type CheckInDecisionInput = {
  ticket: { status: TicketStatus; checkedInAt: Date | null } | null
  ticketEventId: string | null
  eventId: string
  eventStatus: EventStatus
}

/**
 * Função pura (F06 D1): devolve a mensagem da primeira condição verdadeira, na ordem do PRD (seção 5):
 * 1 inexistente ou de outro evento; 2 evento cancelado; 3 não confirmado; 4 já utilizado; 5 liberada.
 */
export function decideCheckIn({ ticket, ticketEventId, eventId, eventStatus }: CheckInDecisionInput): CheckInMessage {
  if (!ticket || ticketEventId !== eventId) return CHECKIN_MESSAGES.invalid
  if (eventStatus === 'CANCELLED') return CHECKIN_MESSAGES.cancelled
  if (ticket.status !== 'CONFIRMED') return CHECKIN_MESSAGES.notConfirmed
  if (ticket.checkedInAt) return CHECKIN_MESSAGES.alreadyUsed
  return CHECKIN_MESSAGES.released
}
