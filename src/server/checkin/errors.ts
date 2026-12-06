/** Falhas transitórias de transação do Prisma (P2028 transação, P2024 pool, P2034 conflito): nada foi registrado. */
const TRANSIENT_CODES = new Set(['P2028', 'P2024', 'P2034'])

export const CHECKIN_RETRY_MESSAGE = 'Não foi possível registrar agora, tente de novo'

export function isTransientTxError(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code
  return typeof code === 'string' && TRANSIENT_CODES.has(code)
}
