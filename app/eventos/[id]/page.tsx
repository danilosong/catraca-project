import Link from 'next/link'
import { notFound } from 'next/navigation'
import { formatCents } from '@/server/events/money'
import { getEventForSale } from '@/server/events/service'
import { formatEventDateTime } from '@/server/events/time'

export const dynamic = 'force-dynamic'

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const event = await getEventForSale(id)
  if (!event) notFound()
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
        {/* F03: substituir pelo fluxo de compra e pela exibição de "Ingressos esgotados". */}
        <p>Compra disponível em breve.</p>
      </section>
    </main>
  )
}
