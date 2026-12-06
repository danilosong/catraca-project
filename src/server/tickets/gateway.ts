import { randomInt } from 'node:crypto'

export type GatewayPlan = { outcome: 'APPROVE' | 'DECLINE'; delayMs: number; cardLast4: string }

type Rule = { outcome: 'APPROVE' | 'DECLINE'; minMs: number; maxMs: number }

// Faixa do PRD: 2 a 5 s. O sorteio usa 2 a 4 s para que atraso + poll do worker (100 ms) + transação
// fiquem sempre abaixo de 5 s (AC-03.3: confirmado em até 5 s da compra).
const FAST = { minMs: 2000, maxMs: 4000 }
const SLOW = { minMs: 30000, maxMs: 40000 }

/** Tabela da seção 5 do PRD (simulador padrão, sem chave real). */
const RULES: Record<string, Rule> = {
  '0001': { outcome: 'APPROVE', ...FAST },
  '0002': { outcome: 'DECLINE', ...FAST },
  '0003': { outcome: 'APPROVE', ...SLOW },
  '0004': { outcome: 'DECLINE', ...SLOW },
}
const DEFAULT_RULE: Rule = { outcome: 'DECLINE', ...FAST }

/** Faixa de prazo e resultado para um final de cartão (sem escala). */
export function gatewayRule(last4: string): Rule {
  return RULES[last4] ?? DEFAULT_RULE
}

/**
 * Decide, no momento da compra, o resultado e o prazo (sorteado na faixa e multiplicado por `scale`,
 * `GATEWAY_DELAY_SCALE`). `rand(min, max)` devolve inteiro em [min, max].
 */
export function planPayment(
  cardNumber: string,
  scale = 1,
  rand: (min: number, max: number) => number = (min, max) => randomInt(min, max + 1),
): GatewayPlan {
  const cardLast4 = cardNumber.slice(-4)
  const rule = gatewayRule(cardLast4)
  return { outcome: rule.outcome, cardLast4, delayMs: Math.round(rand(rule.minMs, rule.maxMs) * scale) }
}
