import Link from 'next/link'
import { formatCents } from '@/server/events/money'
import { listEventsForSale } from '@/server/events/service'
import { formatEventDateTime } from '@/server/events/time'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const events = await listEventsForSale()
  return (
    <main>
      <h1>Catraca</h1>
      <p>Gestão de eventos e ingressos.</p>
      <h2>Eventos</h2>
      {events.length === 0 ? (
        <p>Nenhum evento à venda no momento.</p>
      ) : (
        <ul aria-label="Eventos à venda">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/eventos/${e.id}`}>{e.name}</Link> — {formatEventDateTime(e.startsAt)} — {e.venue} — {formatCents(e.priceCents)}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
