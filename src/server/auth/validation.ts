import { z } from 'zod'

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome'),
  email: z.string().trim().toLowerCase().pipe(z.email('E-mail inválido')),
  password: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres'),
})

export type FieldErrors = Partial<Record<'name' | 'email' | 'password', string>>

/** Só aceita caminho relativo seguro (começa com "/" e não com "//" nem "/\"). */
export function safeNext(next: unknown): string | null {
  if (typeof next !== 'string') return null
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null
  if (/[\r\n]/.test(next)) return null
  return next
}
