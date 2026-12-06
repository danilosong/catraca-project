import Link from 'next/link'
import { logoutAction } from '@/server/auth/actions'
import { getSession } from '@/server/auth/session'

const ROLE_LABEL = { ORGANIZER: 'Organizador', PARTICIPANT: 'Participante' } as const

export async function Nav() {
  const session = await getSession()
  const user = session?.user
  return (
    <nav aria-label="Principal">
      <Link href="/">Catraca</Link>
      {user?.role === 'ORGANIZER' ? <Link href="/gestao"> Gestão</Link> : null}
      {user?.role === 'PARTICIPANT' ? <Link href="/meus-ingressos"> Meus ingressos</Link> : null}
      {user ? (
        <>
          <span data-testid="user-info"> {user.name} ({ROLE_LABEL[user.role]})</span>
          <form action={logoutAction} style={{ display: 'inline' }}>
            <button type="submit">Sair</button>
          </form>
        </>
      ) : (
        <>
          <Link href="/entrar"> Entrar</Link>
          <Link href="/cadastro"> Cadastrar</Link>
        </>
      )}
    </nav>
  )
}
