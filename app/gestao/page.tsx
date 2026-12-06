import { requireRole } from '@/server/auth/guards'

export const dynamic = 'force-dynamic'

export default async function GestaoPage() {
  const user = await requireRole('ORGANIZER', '/gestao')
  return (
    <main>
      <h1>Área do organizador</h1>
      <p>Olá, {user.name}.</p>
    </main>
  )
}
