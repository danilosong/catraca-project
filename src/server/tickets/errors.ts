/** Cartão sem exatamente 16 dígitos. Nenhum ingresso é criado. */
export class InvalidCardError extends Error {
  constructor() {
    super('Cartão inválido: informe exatamente 16 dígitos')
    this.name = 'InvalidCardError'
  }
}

/** Evento inexistente, em rascunho, cancelado ou já iniciado. */
export class EventNotAvailableError extends Error {
  constructor() {
    super('Evento indisponível para compra')
    this.name = 'EventNotAvailableError'
  }
}

export const SOLD_OUT_MESSAGE = 'Ingressos esgotados'

/** Sem vagas: ocupação (pendentes + confirmados) igual à lotação. */
export class SoldOutError extends Error {
  constructor() {
    super(SOLD_OUT_MESSAGE)
    this.name = 'SoldOutError'
  }
}
