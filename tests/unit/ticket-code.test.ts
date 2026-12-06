import { describe, expect, it } from 'vitest'
import { generateTicketCode, RESERVED_TICKET_CODE, TICKET_CODE_ALPHABET } from '@/server/tickets/code'

describe('código do ingresso', () => {
  it('tem 8 caracteres do alfabeto sem ambíguos', () => {
    expect(TICKET_CODE_ALPHABET).toBe('ABCDEFGHJKMNPQRSTUVWXYZ23456789')
    for (let i = 0; i < 2000; i++) {
      const code = generateTicketCode()
      expect(code).toHaveLength(8)
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/)
    }
  })
  it('nunca gera o código reservado ZZZZZZZZ (sorteia de novo)', () => {
    const last = TICKET_CODE_ALPHABET.indexOf('Z')
    const seq = [...Array(8).fill(last), ...Array(8).fill(0)]
    let i = 0
    const code = generateTicketCode(() => seq[i++])
    expect(RESERVED_TICKET_CODE).toBe('ZZZZZZZZ')
    expect(code).toBe('AAAAAAAA')
  })
})
