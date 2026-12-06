'use client'

import { useActionState } from 'react'
import type { PurchaseFormState } from '@/server/tickets/actions'

type Action = (prev: PurchaseFormState, formData: FormData) => Promise<PurchaseFormState>

export function PurchaseForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, null)
  if (state?.soldOut) return <p role="alert" data-testid="sold-out">Ingressos esgotados</p>
  return (
    <form action={formAction} noValidate>
      {state?.message ? <p role="alert">{state.message}</p> : null}
      <p>
        <label htmlFor="cardNumber">Número do cartão</label>
        <input id="cardNumber" name="cardNumber" inputMode="numeric" autoComplete="off" defaultValue={state?.cardNumber ?? ''} aria-invalid={!!state?.cardError} />
        {state?.cardError ? <span role="alert"> {state.cardError}</span> : null}
      </p>
      <button type="submit" disabled={pending}>Comprar ingresso</button>
    </form>
  )
}
