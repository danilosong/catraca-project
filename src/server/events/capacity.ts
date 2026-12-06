import { withEventLock, type Tx } from '@/server/tickets/lock'
import { countOccupied } from '@/server/tickets/service'

/** Erro de regra de lotação: `updateEvent` o converte em `fieldErrors.capacity` (a mensagem é exibida ao usuário). */
export class CapacityChangeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CapacityChangeError'
  }
}

/**
 * Valida a mudança de lotação: `newCapacity` não pode ser menor que a ocupação atual
 * (ingressos pendentes + confirmados, de todos os canais). Lança `CapacityChangeError` com a mensagem para o usuário.
 *
 * Para ser consistente com compras simultâneas, a verificação e a gravação devem acontecer sob o mesmo lock
 * do evento: `updateEvent` chama esta função dentro de `withEventLock` passando o `tx` da transação.
 * Sem `tx`, a função obtém o lock por conta própria (só verifica; não protege a gravação posterior).
 */
export async function assertCapacityChange(eventId: string, newCapacity: number, tx?: Tx): Promise<void> {
  const check = async (db: Tx) => {
    const occupied = await countOccupied(db, eventId)
    if (newCapacity < occupied) {
      throw new CapacityChangeError(
        `A lotação não pode ser menor que a ocupação atual (${occupied} ${occupied === 1 ? 'vaga ocupada' : 'vagas ocupadas'} por ingressos pendentes ou confirmados)`,
      )
    }
  }
  if (tx) return check(tx)
  await withEventLock(eventId, (lockedTx) => check(lockedTx))
}
