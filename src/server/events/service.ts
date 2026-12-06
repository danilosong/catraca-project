import { notFound } from 'next/navigation'
import type { Event } from '@/generated/prisma/client'
import { prisma } from '@/server/db'
import { withEventLock } from '@/server/tickets/lock'
import { EVENT_CANCELLED_EDIT_MESSAGE, EVENT_CANCELLED_PUBLISH_MESSAGE, EventCancelledError, assertNotCancelled } from './errors'
import { assertCapacityChange, CapacityChangeError } from './capacity'
import { parseEventInput, type EventFieldErrors, type RawEventInput } from './schema'

export const PUBLISH_PAST_MESSAGE = 'Não é possível publicar um evento cujo início já passou'

export type EventUser = { id: string }
export type EventResult =
  | { ok: true; event: Event }
  | { ok: false; fieldErrors?: EventFieldErrors; message?: string }

/** Eventos à venda: PUBLISHED e ainda não iniciados (startsAt > now), por início. A F04 só muda o status; F03/F05 herdam o filtro. */
export function listEventsForSale(now = new Date()): Promise<Event[]> {
  return prisma.event.findMany({
    where: { status: 'PUBLISHED', startsAt: { gt: now } },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
  })
}

export function getEventForSale(id: string, now = new Date()): Promise<Event | null> {
  return prisma.event.findFirst({ where: { id, status: 'PUBLISHED', startsAt: { gt: now } } })
}

/** D4: evento de outro organizador ou inexistente → notFound() (indistinguíveis). */
export async function getOwnedEvent(id: string, user: EventUser): Promise<Event> {
  const event = await prisma.event.findFirst({ where: { id, organizerId: user.id } })
  if (!event) notFound()
  return event
}

export function listOwnedEvents(user: EventUser): Promise<Event[]> {
  return prisma.event.findMany({ where: { organizerId: user.id }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] })
}

export async function createEvent(user: EventUser, input: Partial<RawEventInput>, now = new Date()): Promise<EventResult> {
  const parsed = parseEventInput(input, { now })
  if (!parsed.ok) return { ok: false, fieldErrors: parsed.fieldErrors }
  const event = await prisma.event.create({ data: { ...parsed.data, organizerId: user.id, status: 'DRAFT' } })
  return { ok: true, event }
}

export async function updateEvent(user: EventUser, id: string, input: Partial<RawEventInput>, now = new Date()): Promise<EventResult> {
  const current = await getOwnedEvent(id, user)
  try {
    assertNotCancelled(current, EVENT_CANCELLED_EDIT_MESSAGE)
  } catch (e) {
    if (e instanceof EventCancelledError) return { ok: false, message: e.message }
    throw e
  }
  const parsed = parseEventInput(input, { now })
  if (!parsed.ok) return { ok: false, fieldErrors: parsed.fieldErrors }
  // Verificação de lotação e gravação sob o mesmo lock do evento: uma compra simultânea não escapa da regra.
  try {
    const count = await withEventLock(id, async (tx) => {
      await assertCapacityChange(id, parsed.data.capacity, tx)
      // Atualização condicionada ao dono e ao estado: protege contra cancelamento concorrente.
      const { count } = await tx.event.updateMany({
        where: { id, organizerId: user.id, status: { not: 'CANCELLED' } },
        data: parsed.data,
      })
      return count
    })
    if (count === 0) throw new EventCancelledError(EVENT_CANCELLED_EDIT_MESSAGE)
  } catch (e) {
    if (e instanceof EventCancelledError) return { ok: false, message: e.message }
    if (e instanceof CapacityChangeError) return { ok: false, fieldErrors: { capacity: e.message } }
    throw e
  }
  return { ok: true, event: await getOwnedEvent(id, user) }
}

export async function publishEvent(user: EventUser, id: string, now = new Date()): Promise<EventResult> {
  const current = await getOwnedEvent(id, user)
  try {
    assertNotCancelled(current, EVENT_CANCELLED_PUBLISH_MESSAGE)
  } catch (e) {
    if (e instanceof EventCancelledError) return { ok: false, message: e.message }
    throw e
  }
  if (current.status !== 'DRAFT') return { ok: false, message: 'O evento já está publicado' }
  if (current.startsAt <= now) return { ok: false, message: PUBLISH_PAST_MESSAGE }
  const { count } = await prisma.event.updateMany({
    where: { id, organizerId: user.id, status: 'DRAFT', startsAt: { gt: now } },
    data: { status: 'PUBLISHED', publishedAt: new Date() },
  })
  if (count === 0) return { ok: false, message: 'Só é possível publicar um evento em rascunho' }
  return { ok: true, event: await getOwnedEvent(id, user) }
}
