'use client'

import { cancelEventAction } from '@/server/events/actions'

/** Cancelamento é irreversível: pede confirmação antes de enviar a ação. */
export function CancelEventButton({ eventId }: { eventId: string }) {
  return (
    <form
      action={cancelEventAction.bind(null, eventId)}
      onSubmit={(e) => {
        if (!window.confirm('Cancelar este evento? A ação é irreversível: ingressos confirmados serão estornados e os pendentes cancelados.')) e.preventDefault()
      }}
    >
      <button type="submit">Cancelar evento</button>
    </form>
  )
}
