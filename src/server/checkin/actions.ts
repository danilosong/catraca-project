'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/server/auth/guards'
import { checkInTicket } from './service'

export type CheckInFormState = { message: string; released: boolean } | null

/** Check-in pela gestão. O organizador vem da sessão; o dono do evento é verificado pelo serviço (CX-08). */
export async function checkInAction(eventId: string, _prev: CheckInFormState, formData: FormData): Promise<CheckInFormState> {
  const user = await requireRole('ORGANIZER', `/gestao/eventos/${eventId}`)
  const r = await checkInTicket(user, eventId, String(formData.get('code') ?? ''))
  if (r.released) revalidatePath(`/gestao/eventos/${eventId}`)
  return r
}

