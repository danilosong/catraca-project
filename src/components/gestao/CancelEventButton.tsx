'use client'

import { useFormStatus } from 'react-dom'
import { cancelEventAction } from '@/server/events/actions'

function SubmitButton() {
  const { pending } = useFormStatus()
  return <button type="submit" disabled={pending}>{pending ? 'Cancelando…' : 'Cancelar evento'}</button>
}

/** Cancelamento é irreversível: pede confirmação e desabilita o botão enquanto a ação roda (evita segundo envio). */
export function CancelEventButton({ eventId }: { eventId: string }) {
  return (
    <form
      action={cancelEventAction.bind(null, eventId)}
      onSubmit={(e) => {
        if (!window.confirm('Cancelar este evento? A ação é irreversível: ingressos confirmados serão estornados e os pendentes cancelados.')) e.preventDefault()
      }}
    >
      <SubmitButton />
    </form>
  )
}
