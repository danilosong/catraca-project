import Link from 'next/link'
import { notFound } from 'next/navigation'
import { EventForm } from '@/components/gestao/EventForm'
import { requireRole } from '@/server/auth/guards'
import { updateEventAction } from '@/server/events/actions'
import { getOwnedEvent } from '@/server/events/service'
import { toLocalInputValue } from '@/server/events/time'

export const dynamic = 'force-dynamic'

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireRole('ORGANIZER', `/gestao/eventos/${id}/editar`)
  const event = await getOwnedEvent(id, user)
  if (event.status === 'CANCELLED') notFound()
  const reais = (event.priceCents / 100).toFixed(2).replace('.', ',')
  return (
    <main>
      <p><Link href={`/gestao/eventos/${id}`}>← Voltar ao evento</Link></p>
      <h1>Editar evento</h1>
      <EventForm
        action={updateEventAction.bind(null, id)}
        submitLabel="Salvar"
        initial={{
          name: event.name,
          startsAt: toLocalInputValue(event.startsAt),
          venue: event.venue,
          capacity: String(event.capacity),
          price: reais,
        }}
      />
    </main>
  )
}
