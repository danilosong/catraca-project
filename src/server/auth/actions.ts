'use server'

import { redirect } from 'next/navigation'
import { authenticate, registerParticipant } from './service'
import { createSession, destroySession } from './session'
import { safeNext, type FieldErrors } from './validation'

export type FormState = { message?: string; fieldErrors?: FieldErrors; values?: { name?: string; email?: string } } | null

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get('name') ?? '')
  const email = String(formData.get('email') ?? '')
  // Apenas estes campos são lidos: qualquer `role` enviado é ignorado.
  const result = await registerParticipant({ name, email, password: String(formData.get('password') ?? '') })
  if (!result.ok) return { message: result.message, fieldErrors: result.fieldErrors, values: { name, email } }
  await createSession(result.userId)
  redirect('/')
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get('email') ?? '')
  const result = await authenticate(email, formData.get('password'))
  if (!result.ok) return { message: result.message, values: { email } }
  await createSession(result.user.id)
  redirect(safeNext(formData.get('next')) ?? (result.user.role === 'ORGANIZER' ? '/gestao' : '/'))
}

export async function logoutAction() {
  await destroySession()
  redirect('/')
}
