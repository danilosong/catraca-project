import { requireRole } from '@/server/auth/guards'

export const dynamic = 'force-dynamic'

export default async function MeusIngressosPage() {
  const user = await requireRole('PARTICIPANT', '/meus-ingressos')
  return (
    <main>
      <h1>Meus ingressos</h1>
      <p>Olá, {user.name}.</p>
    </main>
  )
}
