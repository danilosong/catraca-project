import type { Event, Prisma } from '@/generated/prisma/client'
import { prisma } from '@/server/db'

export type Tx = Prisma.TransactionClient

const TX_OPTIONS = { maxWait: 10_000, timeout: 10_000 } as const

/**
 * Executa `fn` em uma transação com lock de linha no evento (`SELECT ... FOR UPDATE`).
 * Toda escrita que altera vagas (compra, recusa, cancelamento, mudança de lotação) deve passar por aqui.
 * `event` é a linha já travada e atualizada (null se o evento não existe). Ordem de locks: evento antes de ingressos.
 */
export async function withEventLock<T>(eventId: string, fn: (tx: Tx, event: Event | null) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`
    const event = await tx.event.findUnique({ where: { id: eventId } })
    return fn(tx, event)
  }, TX_OPTIONS)
}
