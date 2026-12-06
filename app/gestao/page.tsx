import Link from 'next/link'
import { STATUS_LABEL } from '@/components/gestao/EventSummary'
import { requireRole } from '@/server/auth/guards'
import { formatCents } from '@/server/events/money'
import { listOwnedEvents } from '@/server/events/service'
import { formatEventDateTime } from '@/server/events/time'

export const dynamic = 'force-dynamic'

export default async function GestaoPage() {
  const user = await requireRole('ORGANIZER', '/gestao')
  const events = await listOwnedEvents(user)
  return (
    <main>
      <h1>Área do organizador</h1>
      <p>Olá, {user.name}.</p>
      <p><Link href="/gestao/eventos/novo">Novo evento</Link></p>
      <h2>Meus eventos</h2>
      {events.length === 0 ? (
        <p>Você ainda não criou eventos.</p>
      ) : (
        <ul aria-label="Meus eventos">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/gestao/eventos/${e.id}`}>{e.name}</Link> — {formatEventDateTime(e.startsAt)} — {formatCents(e.priceCents)} —{' '}
              <span data-testid="event-status">{STATUS_LABEL[e.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
