import Link from 'next/link'
import { EventForm } from '@/components/gestao/EventForm'
import { requireRole } from '@/server/auth/guards'
import { createEventAction } from '@/server/events/actions'

export const dynamic = 'force-dynamic'

export default async function NewEventPage() {
  await requireRole('ORGANIZER', '/gestao/eventos/novo')
  return (
    <main>
      <p><Link href="/gestao">← Meus eventos</Link></p>
      <h1>Novo evento</h1>
      <EventForm
        action={createEventAction}
        submitLabel="Criar evento"
        initial={{ name: '', startsAt: '', venue: '', capacity: '', price: '' }}
      />
    </main>
  )
}
