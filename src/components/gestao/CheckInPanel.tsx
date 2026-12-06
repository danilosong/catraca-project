import type { Event } from '@/generated/prisma/client'
import { checkInAction } from '@/server/checkin/actions'
import { CHECKIN_MESSAGES } from '@/server/checkin/messages'
import { CheckInForm } from './CheckInForm'

/** Seção "Check-in" do hub (F06 D3). Rascunho: sem painel. Cancelado: só "Evento cancelado". */
export function CheckInPanel({ event }: { event: Event }) {
  if (event.status === 'DRAFT') return null
  return (
    <section aria-labelledby="sec-checkin">
      <h2 id="sec-checkin">Check-in</h2>
      {event.status === 'CANCELLED' ? (
        <p data-testid="checkin-cancelled">{CHECKIN_MESSAGES.cancelled}</p>
      ) : (
        <CheckInForm action={checkInAction.bind(null, event.id)} />
      )}
    </section>
  )
}
