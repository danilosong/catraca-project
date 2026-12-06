'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/server/auth/guards'
import { cancelEvent } from './cancel'
import { EVENT_FIELDS, type EventFieldErrors } from './schema'
import { createEvent, PUBLISH_PAST_MESSAGE, publishEvent, updateEvent } from './service'

export type EventFormState = { message?: string; fieldErrors?: EventFieldErrors; values?: Record<string, string> } | null

function readForm(formData: FormData) {
  return Object.fromEntries(EVENT_FIELDS.map((f) => [f, String(formData.get(f) ?? '')])) as Record<(typeof EVENT_FIELDS)[number], string>
}

function revalidateEvent(id: string) {
  revalidatePath('/')
  revalidatePath('/gestao')
  revalidatePath(`/gestao/eventos/${id}`)
  revalidatePath(`/eventos/${id}`)
}

// Toda ação começa por requireRole('ORGANIZER') e o evento é sempre resolvido pelo serviço
// (getOwnedEvent): o organizador vem da sessão, nunca do formulário.

export async function createEventAction(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const user = await requireRole('ORGANIZER')
  const values = readForm(formData)
  const r = await createEvent(user, values)
  if (!r.ok) return { message: r.message, fieldErrors: r.fieldErrors, values }
  revalidateEvent(r.event.id)
  redirect(`/gestao/eventos/${r.event.id}`)
}

export async function updateEventAction(eventId: string, _prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const user = await requireRole('ORGANIZER')
  const values = readForm(formData)
  const r = await updateEvent(user, eventId, values)
  if (!r.ok) return { message: r.message, fieldErrors: r.fieldErrors, values }
  revalidateEvent(r.event.id)
  redirect(`/gestao/eventos/${r.event.id}`)
}

export async function publishEventAction(eventId: string): Promise<void> {
  const user = await requireRole('ORGANIZER')
  const r = await publishEvent(user, eventId)
  revalidateEvent(eventId)
  if (!r.ok) redirect(`/gestao/eventos/${eventId}?erro=${r.message === PUBLISH_PAST_MESSAGE ? 'publicar-passado' : 'publicar'}`)
  redirect(`/gestao/eventos/${eventId}`)
}

export async function cancelEventAction(eventId: string): Promise<void> {
  const user = await requireRole('ORGANIZER')
  const r = await cancelEvent(user, eventId)
  revalidateEvent(eventId)
  revalidatePath('/meus-ingressos')
  if (!r.ok) redirect(`/gestao/eventos/${eventId}?erro=${r.reason === 'already_cancelled' ? 'ja-cancelado' : 'cancelar'}`)
  redirect(`/gestao/eventos/${eventId}`)
}
