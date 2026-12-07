import type { Event } from '@/generated/prisma/client'
import { computeEventDashboard } from '@/server/dashboard/service'
import { formatCents } from '@/server/events/money'

/** Seção "Painel" do hub (F07 D3). Server Component: o evento já vem validado como do proprietário. */
export async function Dashboard({ event }: { event: Event }) {
  const d = await computeEventDashboard(event.id)
  const items: [string, string, string][] = [
    ['confirmados', 'Confirmados', String(d.confirmed)],
    ['pendentes', 'Pendentes', String(d.pending)],
    ['checkins', 'Check-ins', String(d.checkins)],
    ['vagas', 'Vagas disponíveis', String(d.available)],
    ['receita', 'Receita', formatCents(d.revenueCents)],
    ['estornados', 'Estornados', String(d.refunded)],
  ]
  return (
    <section aria-labelledby="sec-painel" data-testid="dashboard">
      <h2 id="sec-painel">Painel</h2>
      <dl>
        {items.map(([key, label, value]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd data-testid={`dash-${key}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
