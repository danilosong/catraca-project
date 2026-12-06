/** Erro de regra de lotação: `updateEvent` o converte em `fieldErrors.capacity` (a mensagem é exibida ao usuário). */
export class CapacityChangeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CapacityChangeError'
  }
}

/**
 * Ponto de extensão para a F03: valida a mudança de lotação de um evento.
 * Na F02 não faz nada. A F03 deve preenchê-lo para rejeitar `newCapacity` menor que a ocupação atual
 * (ingressos válidos + compras pendentes), lançando `CapacityChangeError` com a mensagem para o usuário.
 * É chamado em `updateEvent` (src/server/events/service.ts) a cada edição, depois da validação de campos;
 * `updateEvent` captura somente `CapacityChangeError` (vira `fieldErrors.capacity`); outros erros propagam.
 */
export async function assertCapacityChange(_eventId: string, _newCapacity: number): Promise<void> {
  // F03: implementar a regra "lotação >= ocupação".
}
