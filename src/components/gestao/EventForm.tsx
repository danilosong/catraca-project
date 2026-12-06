'use client'

import { useActionState } from 'react'
import type { EventFormState } from '@/server/events/actions'

type Action = (prev: EventFormState, formData: FormData) => Promise<EventFormState>
type Initial = { name: string; startsAt: string; venue: string; capacity: string; price: string }

export function EventForm({ action, initial, submitLabel }: { action: Action; initial: Initial; submitLabel: string }) {
  const [state, formAction, pending] = useActionState(action, null)
  const v = { ...initial, ...(state?.values ?? {}) }
  const fe = state?.fieldErrors ?? {}
  return (
    <form action={formAction} noValidate>
      {state?.message ? <p role="alert">{state.message}</p> : null}
      <p>
        <label htmlFor="name">Nome</label>
        <input id="name" name="name" defaultValue={v.name} aria-invalid={!!fe.name} />
        {fe.name ? <span role="alert"> {fe.name}</span> : null}
      </p>
      <p>
        <label htmlFor="startsAt">Início</label>
        <input id="startsAt" name="startsAt" type="datetime-local" defaultValue={v.startsAt} aria-invalid={!!fe.startsAt} />
        {fe.startsAt ? <span role="alert"> {fe.startsAt}</span> : null}
      </p>
      <p>
        <label htmlFor="venue">Local</label>
        <input id="venue" name="venue" defaultValue={v.venue} aria-invalid={!!fe.venue} />
        {fe.venue ? <span role="alert"> {fe.venue}</span> : null}
      </p>
      <p>
        <label htmlFor="capacity">Lotação</label>
        <input id="capacity" name="capacity" inputMode="numeric" defaultValue={v.capacity} aria-invalid={!!fe.capacity} />
        {fe.capacity ? <span role="alert"> {fe.capacity}</span> : null}
      </p>
      <p>
        <label htmlFor="price">Preço (R$)</label>
        <input id="price" name="price" inputMode="decimal" defaultValue={v.price} aria-invalid={!!fe.price} />
        {fe.price ? <span role="alert"> {fe.price}</span> : null}
      </p>
      <button type="submit" disabled={pending}>{submitLabel}</button>
    </form>
  )
}
