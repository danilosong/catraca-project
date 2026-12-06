'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRole } from '@/server/auth/guards'
import { EventNotAvailableError, InvalidCardError, SoldOutError } from './errors'
import { purchaseTicket } from './service'

export type PurchaseFormState = { message?: string; soldOut?: boolean; cardError?: string; cardNumber?: string } | null

/**
 * Compra pela vitrine. O comprador vem da sessão (nunca do formulário); visitante vai para o login
 * e volta para a página do evento. Sucesso redireciona para "Meus ingressos".
 */
export async function purchaseAction(eventId: string, _prev: PurchaseFormState, formData: FormData): Promise<PurchaseFormState> {
  const user = await requireRole('PARTICIPANT', `/eventos/${eventId}`)
  const cardNumber = String(formData.get('cardNumber') ?? '')
  try {
    await purchaseTicket({ eventId, channel: 'STOREFRONT', userId: user.id, buyerEmail: user.email, cardNumber })
  } catch (e) {
    if (e instanceof InvalidCardError) return { cardError: e.message, cardNumber }
    if (e instanceof SoldOutError) {
      revalidatePath(`/eventos/${eventId}`)
      return { soldOut: true, message: e.message }
    }
    if (e instanceof EventNotAvailableError) return { message: e.message, cardNumber }
    throw e
  }
  revalidatePath(`/eventos/${eventId}`)
  revalidatePath('/meus-ingressos')
  redirect('/meus-ingressos')
}
