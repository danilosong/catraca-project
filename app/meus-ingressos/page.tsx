import Link from 'next/link'
import { requireRole } from '@/server/auth/guards'
import { formatCents } from '@/server/events/money'
import { formatEventDateTime } from '@/server/events/time'
import { listUserTickets } from '@/server/tickets'

export const dynamic = 'force-dynamic'

const STATUS_LABEL = {
  PENDING: 'pendente',
  CONFIRMED: 'confirmado',
  DECLINED: 'recusado',
  CANCELLED: 'cancelado',
  REFUNDED: 'estornado',
} as const

export default async function MeusIngressosPage() {
  const user = await requireRole('PARTICIPANT', '/meus-ingressos')
  // Somente os ingressos da conta da sessão (CX-02): o id vem da sessão, nunca da URL ou de formulário.
  const tickets = await listUserTickets(user.id)
  return (
    <main>
      <h1>Meus ingressos</h1>
      <p>Olá, {user.name}.</p>
      {tickets.length === 0 ? (
        <p>Você ainda não comprou ingressos. <Link href="/">Ver eventos</Link></p>
      ) : (
        <ul aria-label="Ingressos">
          {tickets.map((t) => (
            <li key={t.id} data-testid="ticket">
              <strong>{t.event.status === 'PUBLISHED' && t.event.startsAt > new Date() ? <Link href={`/eventos/${t.event.id}`}>{t.event.name}</Link> : <span data-testid="ticket-event-name">{t.event.name}</span>}</strong> — {formatEventDateTime(t.event.startsAt)} — status:{' '}
              <span data-testid="ticket-status">{STATUS_LABEL[t.status]}</span> — código: <code data-testid="ticket-code">{t.code}</code> — valor: <span data-testid="ticket-price">{formatCents(t.priceCents)}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
