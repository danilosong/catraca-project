import Link from 'next/link'
import { CheckInPanel } from '@/components/gestao/CheckInPanel'
import { Dashboard } from '@/components/gestao/Dashboard'
import { EventActions } from '@/components/gestao/EventActions'
import { EventSummary } from '@/components/gestao/EventSummary'
import { requireRole } from '@/server/auth/guards'
import { getOwnedEvent } from '@/server/events/service'

export const dynamic = 'force-dynamic'

export default async function EventHubPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string }>
}) {
  const { id } = await params
  const { erro } = await searchParams
  const user = await requireRole('ORGANIZER', `/gestao/eventos/${id}`)
  const event = await getOwnedEvent(id, user)
  return (
    <main>
      <p><Link href="/gestao">← Meus eventos</Link></p>
      <h1>{event.name}</h1>
      {erro === 'publicar' ? <p role="alert">Não foi possível publicar o evento. Só é possível publicar um rascunho.</p> : null}
      {erro === 'publicar-passado' ? <p role="alert">Não é possível publicar um evento cujo início já passou.</p> : null}
      {erro === 'ja-cancelado' ? <p role="alert">Este evento já foi cancelado.</p> : null}
      {erro === 'cancelar' ? <p role="alert">Não foi possível cancelar o evento. Só é possível cancelar um evento publicado.</p> : null}
      <EventSummary event={event} />
      <EventActions event={event} />
      <CheckInPanel event={event} />
      <Dashboard event={event} />
    </main>
  )
}
