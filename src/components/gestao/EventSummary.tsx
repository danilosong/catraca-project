import type { Event } from '@/generated/prisma/client'
import { formatCents } from '@/server/events/money'
import { formatEventDateTime } from '@/server/events/time'

export const STATUS_LABEL = { DRAFT: 'Rascunho', PUBLISHED: 'Publicado', CANCELLED: 'Cancelado' } as const

/** Seção "Dados" do hub de gestão. */
export function EventSummary({ event }: { event: Event }) {
  return (
    <section aria-labelledby="sec-dados">
      <h2 id="sec-dados">Dados</h2>
      <dl>
        <dt>Estado</dt>
        <dd data-testid="event-status">{STATUS_LABEL[event.status]}</dd>
        <dt>Início</dt>
        <dd>{formatEventDateTime(event.startsAt)}</dd>
        <dt>Local</dt>
        <dd>{event.venue}</dd>
        <dt>Lotação</dt>
        <dd>{event.capacity}</dd>
        <dt>Preço</dt>
        <dd>{formatCents(event.priceCents)}</dd>
      </dl>
    </section>
  )
}
