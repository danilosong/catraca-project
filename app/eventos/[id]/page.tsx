import Link from 'next/link'
import { notFound } from 'next/navigation'
import { formatCents } from '@/server/events/money'
import { getEventForSale } from '@/server/events/service'
import { formatEventDateTime } from '@/server/events/time'
import { getSession } from '@/server/auth/session'
import { PurchaseForm } from '@/components/PurchaseForm'
import { purchaseAction } from '@/server/tickets/actions'
import { getAvailability } from '@/server/tickets'

export const dynamic = 'force-dynamic'

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const event = await getEventForSale(id)
  if (!event) notFound()
  const availability = await getAvailability(event.id)
  const session = await getSession()
  const soldOut = !availability || availability.available <= 0
  return (
    <main>
      <p><Link href="/">← Eventos</Link></p>
      <h1>{event.name}</h1>
      <dl>
        <dt>Início</dt>
        <dd>{formatEventDateTime(event.startsAt)}</dd>
        <dt>Local</dt>
        <dd>{event.venue}</dd>
        <dt>Preço</dt>
        <dd>{formatCents(event.priceCents)}</dd>
      </dl>
      <section aria-labelledby="sec-compra">
        <h2 id="sec-compra">Compra</h2>
        {soldOut ? (
          <p data-testid="sold-out">Ingressos esgotados</p>
        ) : session?.user.role === 'ORGANIZER' ? (
          <p>Organizadores não compram ingressos. Use uma conta de participante.</p>
        ) : (
          <>
            <p data-testid="availability">Vagas disponíveis: {availability.available}</p>
            {session ? null : <p>Para comprar, <Link href={`/entrar?next=${encodeURIComponent(`/eventos/${event.id}`)}`}>entre na sua conta</Link>.</p>}
            <PurchaseForm action={purchaseAction.bind(null, event.id)} />
          </>
        )}
      </section>
    </main>
  )
}
