'use client'

import { useActionState } from 'react'
import type { CheckInFormState } from '@/server/checkin/actions'

type Action = (prev: CheckInFormState, formData: FormData) => Promise<CheckInFormState>

/** F06 D3: campo de check-in com a última mensagem e o código conferido; estilo por tipo (sucesso ou erro). */
export function CheckInForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, null)
  return (
    <form action={formAction} noValidate>
      <p>
        <label htmlFor="checkin-code">Código do ingresso</label>
        <input id="checkin-code" name="code" autoComplete="off" autoCapitalize="characters" />
        <button type="submit" disabled={pending}>Validar entrada</button>
      </p>
      {pending ? (
        <p role="status" data-testid="checkin-pending">Verificando…</p>
      ) : state ? (
        <p role="status" data-testid="checkin-result" data-released={state.released ? 'true' : 'false'} style={{ color: state.released ? 'green' : 'crimson', fontWeight: 600 }}>
          {state.code ? <>Código <code data-testid="checkin-code">{state.code}</code>: </> : null}
          <span data-testid="checkin-message">{state.message}</span>
        </p>
      ) : null}
    </form>
  )
}
