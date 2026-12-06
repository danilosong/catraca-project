import { z } from 'zod'

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome'),
  email: z.string().trim().toLowerCase().pipe(z.email('E-mail inválido')),
  password: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres'),
})

export type FieldErrors = Partial<Record<'name' | 'email' | 'password', string>>

/**
 * Só aceita caminho relativo seguro: começa com "/", sem "//", sem barra invertida,
 * sem caracteres de controle (o navegador remove tab/CR/LF, o que transformaria "/\t/x" em "//x")
 * e que resolve para a mesma origem.
 */
export function safeNext(next: unknown): string | null {
  if (typeof next !== 'string') return null
  if (!next.startsWith('/') || next.startsWith('//')) return null
  if (next.includes('\\') || /[\x00-\x1f\x7f]/.test(next)) return null
  try {
    if (new URL(next, 'http://x').origin !== 'http://x') return null
  } catch {
    return null
  }
  return next
}
