import { beforeEach, describe, expect, it, vi } from 'vitest'

const checkInTicket = vi.fn()
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/server/auth/guards', () => ({ requireRole: vi.fn(async () => ({ id: 'u1' })) }))
vi.mock('@/server/checkin/service', () => ({ checkInTicket: (...a: unknown[]) => checkInTicket(...a) }))

import { checkInAction } from '@/server/checkin/actions'
import { CHECKIN_RETRY_MESSAGE, isTransientTxError } from '@/server/checkin/errors'
import { normalizeTicketCode } from '@/server/checkin/normalize'

const form = (code: string) => {
  const f = new FormData()
  f.set('code', code)
  return f
}

describe('checkInAction', () => {
  beforeEach(() => {
    checkInTicket.mockReset()
  })

  it.each(['P2028', 'P2024', 'P2034'])('falha transitória %s vira aviso para tentar de novo, sem liberar', async (code) => {
    checkInTicket.mockRejectedValue(Object.assign(new Error('tx'), { code }))
    const r = await checkInAction('e1', null, form(' abc '))
    expect(r).toEqual({ message: CHECKIN_RETRY_MESSAGE, released: false, code: 'ABC', error: true })
  })

  it('outros erros (inclusive notFound) continuam lançando', async () => {
    const notFound = Object.assign(new Error('NEXT_NOT_FOUND'), { digest: 'NEXT_NOT_FOUND' })
    checkInTicket.mockRejectedValue(notFound)
    await expect(checkInAction('e1', null, form('X'))).rejects.toBe(notFound)
    checkInTicket.mockRejectedValue(new Error('boom'))
    await expect(checkInAction('e1', null, form('X'))).rejects.toThrow('boom')
  })

  it('devolve o resultado do serviço com o código normalizado', async () => {
    checkInTicket.mockResolvedValue({ message: 'Entrada liberada', released: true, code: 'ABCDEFGH' })
    expect(await checkInAction('e1', null, form('abcd efgh'))).toEqual({ message: 'Entrada liberada', released: true, code: 'ABCDEFGH' })
  })
})

describe('isTransientTxError e normalizeTicketCode', () => {
  it('reconhece só os códigos transitórios', () => {
    expect(isTransientTxError({ code: 'P2028' })).toBe(true)
    expect(isTransientTxError({ code: 'P2002' })).toBe(false)
    expect(isTransientTxError(null)).toBe(false)
  })
  it('remove espaços (inclusive internos) e põe em maiúsculas', () => {
    expect(normalizeTicketCode('  abcd efgh ')).toBe('ABCDEFGH')
    expect(normalizeTicketCode('ab\tcd\nef gh')).toBe('ABCDEFGH')
  })
})
