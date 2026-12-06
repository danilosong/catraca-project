import { AuthForm } from '@/components/AuthForm'
import { loginAction } from '@/server/auth/actions'
import { safeNext } from '@/server/auth/validation'

export const dynamic = 'force-dynamic'

export default async function EntrarPage(props: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await props.searchParams
  return (
    <main>
      <h1>Entrar</h1>
      <AuthForm action={loginAction} mode="login" next={safeNext(next) ?? undefined} />
    </main>
  )
}
