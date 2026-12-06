import Link from 'next/link'
import type { Event } from '@/generated/prisma/client'
import { publishEventAction } from '@/server/events/actions'

/** Seção "Ações" do hub de gestão: o que aparece depende do estado. F04 acrescenta "Cancelar". */
export function EventActions({ event }: { event: Event }) {
  return (
    <section aria-labelledby="sec-acoes">
      <h2 id="sec-acoes">Ações</h2>
      {event.status === 'CANCELLED' ? <p>Evento cancelado: sem ações disponíveis.</p> : null}
      {event.status !== 'CANCELLED' ? <p><Link href={`/gestao/eventos/${event.id}/editar`}>Editar</Link></p> : null}
      {event.status === 'DRAFT' ? (
        <form action={publishEventAction.bind(null, event.id)}>
          <button type="submit">Publicar</button>
        </form>
      ) : null}
    </section>
  )
}
