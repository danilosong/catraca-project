import { describe, expect, it } from 'vitest'
import { gatewayRule, planPayment } from '@/server/tickets/gateway'

const card = (last4: string) => `400000000000${last4}`

describe('simulador do gateway (seção 5 do PRD; faixa rápida limitada a 4 s para caber em 5 s com o poll)', () => {
  it.each([
    ['0001', 'APPROVE', 2000, 4000],
    ['0002', 'DECLINE', 2000, 4000],
    ['0003', 'APPROVE', 30000, 40000],
    ['0004', 'DECLINE', 30000, 40000],
    ['9999', 'DECLINE', 2000, 4000],
    ['0000', 'DECLINE', 2000, 4000],
  ])('final %s -> %s entre %i e %i ms', (last4, outcome, min, max) => {
    expect(gatewayRule(last4)).toEqual({ outcome, minMs: min, maxMs: max })
    const lo = planPayment(card(last4), 1, (a) => a)
    const hi = planPayment(card(last4), 1, (_a, b) => b)
    expect(lo).toMatchObject({ outcome, cardLast4: last4, delayMs: min })
    expect(hi.delayMs).toBe(max)
    for (let i = 0; i < 50; i++) {
      const d = planPayment(card(last4)).delayMs
      expect(d).toBeGreaterThanOrEqual(min)
      expect(d).toBeLessThanOrEqual(max)
    }
  })
  it('aplica GATEWAY_DELAY_SCALE ao prazo', () => {
    expect(planPayment(card('0003'), 0.01, (a) => a).delayMs).toBe(300)
    expect(planPayment(card('0001'), 0, (a) => a).delayMs).toBe(0)
  })
})
