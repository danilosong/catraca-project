import { describe, expect, it } from 'vitest'
import { decideCheckIn } from '@/server/checkin/decide'
import { CHECKIN_MESSAGES as M } from '@/server/checkin/messages'

const E = 'ev1'
const t = (status: 'PENDING' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED' | 'REFUNDED', used = false) => ({ status, checkedInAt: used ? new Date() : null })
const d = (ticket: ReturnType<typeof t> | null, o: { ticketEventId?: string | null; eventStatus?: 'PUBLISHED' | 'CANCELLED' } = {}) =>
  decideCheckIn({ ticket, ticketEventId: o.ticketEventId === undefined ? (ticket ? E : null) : o.ticketEventId, eventId: E, eventStatus: o.eventStatus ?? 'PUBLISHED' })

describe('decideCheckIn', () => {
  it('mensagens exatas do PRD', () => {
    expect(M).toEqual({
      invalid: 'Ingresso inválido para este evento',
      cancelled: 'Evento cancelado',
      notConfirmed: 'Ingresso não confirmado',
      alreadyUsed: 'Ingresso já utilizado',
      released: 'Entrada liberada',
    })
  })
  it('1: inexistente ou de outro evento', () => {
    expect(d(null)).toBe(M.invalid)
    expect(d(t('CONFIRMED'), { ticketEventId: 'outro' })).toBe(M.invalid)
  })
  it('2: evento cancelado', () => {
    expect(d(t('REFUNDED'), { eventStatus: 'CANCELLED' })).toBe(M.cancelled)
    expect(d(t('CONFIRMED'), { eventStatus: 'CANCELLED' })).toBe(M.cancelled)
  })
  it('3: não confirmado', () => {
    for (const s of ['PENDING', 'DECLINED', 'CANCELLED', 'REFUNDED'] as const) expect(d(t(s))).toBe(M.notConfirmed)
  })
  it('4: já utilizado', () => expect(d(t('CONFIRMED', true))).toBe(M.alreadyUsed))
  it('5: liberada', () => expect(d(t('CONFIRMED'))).toBe(M.released))
  it('prioridade entre condições', () => {
    expect(d(t('DECLINED'), { eventStatus: 'CANCELLED' })).toBe(M.cancelled)
    expect(d(t('CONFIRMED', true), { eventStatus: 'CANCELLED' })).toBe(M.cancelled)
    expect(d(t('CONFIRMED', true), { ticketEventId: 'outro', eventStatus: 'CANCELLED' })).toBe(M.invalid)
    expect(d(t('DECLINED', true))).toBe(M.notConfirmed)
  })
})
