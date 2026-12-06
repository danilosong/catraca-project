'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/server/auth/guards'
import { CHECKIN_RETRY_MESSAGE, isTransientTxError } from './errors'
import { normalizeTicketCode } from './normalize'
import { checkInTicket } from './service'

export type CheckInFormState = { message: string; released: boolean; code: string; error?: boolean } | null

/**
 * Check-in pela gestão. O organizador vem da sessão; o dono do evento é verificado pelo serviço (CX-08).
 * Falha transitória de transação (timeout, pool, conflito) vira aviso para tentar de novo, sem registrar entrada;
 * os demais erros (inclusive notFound e redirect) seguem lançando.
 */
export async function checkInAction(eventId: string, _prev: CheckInFormState, formData: FormData): Promise<CheckInFormState> {
  const user = await requireRole('ORGANIZER', `/gestao/eventos/${eventId}`)
  const raw = String(formData.get('code') ?? '')
  try {
    const r = await checkInTicket(user, eventId, raw)
    if (r.released) revalidatePath(`/gestao/eventos/${eventId}`)
    return r
  } catch (e) {
    if (isTransientTxError(e)) return { message: CHECKIN_RETRY_MESSAGE, released: false, code: normalizeTicketCode(raw), error: true }
    throw e
  }
}
