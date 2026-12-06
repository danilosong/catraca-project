import { AuthForm } from '@/components/AuthForm'
import { registerAction } from '@/server/auth/actions'

export default function CadastroPage() {
  return (
    <main>
      <h1>Cadastro</h1>
      <AuthForm action={registerAction} mode="register" />
    </main>
  )
}
