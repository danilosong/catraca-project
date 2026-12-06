export const EVENT_CANCELLED_EDIT_MESSAGE = 'Evento cancelado não pode ser editado'
export const EVENT_CANCELLED_PUBLISH_MESSAGE = 'Evento cancelado não pode ser publicado'

/** Operação de gestão recusada porque o evento está cancelado (irreversível). */
export class EventCancelledError extends Error {
  constructor(message = 'Evento cancelado') {
    super(message)
    this.name = 'EventCancelledError'
  }
}

export function assertNotCancelled(event: { status: string }, message?: string): void {
  if (event.status === 'CANCELLED') throw new EventCancelledError(message)
}
