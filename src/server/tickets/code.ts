import { randomInt } from 'node:crypto'

/** Alfabeto sem caracteres ambíguos (sem I, L, O, 0, 1). */
export const TICKET_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const TICKET_CODE_LENGTH = 8
/** Código reservado (usado como "ingresso inválido" no roteiro de validação): nunca é gerado. */
export const RESERVED_TICKET_CODE = 'ZZZZZZZZ'

export function generateTicketCode(rand: (max: number) => number = randomInt): string {
  for (;;) {
    let code = ''
    for (let i = 0; i < TICKET_CODE_LENGTH; i++) code += TICKET_CODE_ALPHABET[rand(TICKET_CODE_ALPHABET.length)]
    if (code !== RESERVED_TICKET_CODE) return code
  }
}
