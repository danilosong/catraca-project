/**
 * Ponto de extensão para a F03: valida a mudança de lotação de um evento.
 * Na F02 não faz nada. A F03 deve preenchê-lo para rejeitar `newCapacity` menor que a ocupação atual
 * (ingressos válidos + compras pendentes), lançando um erro tratado por `updateEvent`.
 * É chamado em `updateEvent` (src/server/events/service.ts) a cada edição, depois da validação de campos.
 */
export async function assertCapacityChange(_eventId: string, _newCapacity: number): Promise<void> {
  // F03: implementar a regra "lotação >= ocupação".
}
