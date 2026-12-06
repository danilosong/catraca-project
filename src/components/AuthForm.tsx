'use client'

import { useActionState } from 'react'
import type { FormState } from '@/server/auth/actions'

type Action = (prev: FormState, formData: FormData) => Promise<FormState>

export function AuthForm({ action, mode, next }: { action: Action; mode: 'login' | 'register'; next?: string }) {
  const [state, formAction, pending] = useActionState(action, null)
  const fe = state?.fieldErrors ?? {}
  return (
    <form action={formAction} noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {state?.message ? <p role="alert">{state.message}</p> : null}
      {mode === 'register' ? (
        <p>
          <label htmlFor="name">Nome</label>
          <input id="name" name="name" defaultValue={state?.values?.name} autoComplete="name" aria-invalid={!!fe.name} />
          {fe.name ? <span role="alert"> {fe.name}</span> : null}
        </p>
      ) : null}
      <p>
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" defaultValue={state?.values?.email} autoComplete="email" aria-invalid={!!fe.email} />
        {mode === 'register' && fe.email && fe.email !== state?.message ? <span role="alert"> {fe.email}</span> : null}
      </p>
      <p>
        <label htmlFor="password">Senha</label>
        <input id="password" name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} aria-invalid={!!fe.password} />
        {fe.password ? <span role="alert"> {fe.password}</span> : null}
      </p>
      <button type="submit" disabled={pending}>{mode === 'login' ? 'Entrar' : 'Cadastrar'}</button>
    </form>
  )
}
