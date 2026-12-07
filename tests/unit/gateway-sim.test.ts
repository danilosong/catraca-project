import { describe, expect, it } from 'vitest'
import { DefinitiveGatewayError, GatewayTimeoutError, charge, getChargeStatus } from '../../scripts/gateway-sim.mjs'

/** Banco falso: "GatewayCharge" em memória (INSERT idempotente e SELECT por jobId). */
function fakeDb(opts: { failInsert?: boolean; failSelect?: boolean } = {}) {
  const rows = new Map<string, string>()
  return {
    rows,
    async query(text: string, values: unknown[] = []) {
      const [jobId, result] = values as string[]
      if (text.includes('INSERT INTO "GatewayCharge"')) {
        if (opts.failInsert) throw new Error('conexão perdida')
        if (!rows.has(jobId)) rows.set(jobId, result)
        return { rows: [{ result: rows.get(jobId)! }] }
      }
      if (opts.failSelect) throw new Error('conexão perdida')
      return { rows: rows.has(jobId) ? [{ result: rows.get(jobId)! }] : [] }
    },
  }
}
const job = { id: 'j1', outcome: 'APPROVE' as const }

describe('gateway simulado: charge', () => {
  it('sem faults grava a cobrança e devolve o resultado do outcome', async () => {
    const db = fakeDb()
    expect(await charge(db, job)).toBe('approved')
    expect(await charge(db, { id: 'j2', outcome: 'DECLINE' })).toBe('declined')
    expect(db.rows.get('j1')).toBe('approved')
  })
  it('é idempotente: repetir devolve o resultado já gravado', async () => {
    const db = fakeDb()
    await charge(db, job)
    expect(await charge(db, { id: 'j1', outcome: 'DECLINE' })).toBe('approved')
  })
  it('falha antes de gravar: definitiva e sem cobrança no gateway', async () => {
    const db = fakeDb()
    await expect(charge(db, job, { beforeCharge: () => { throw new Error('rede') } })).rejects.toBeInstanceOf(DefinitiveGatewayError)
    expect(db.rows.size).toBe(0)
  })
  it('falha depois de gravar, sem resposta: incerta e a cobrança existe', async () => {
    const db = fakeDb()
    await expect(charge(db, job, { afterCharge: () => { throw new Error('sem resposta') } })).rejects.toBeInstanceOf(GatewayTimeoutError)
    expect(db.rows.get('j1')).toBe('approved')
  })
  it('o hook pode escolher a classe do erro (timeout sem cobrança)', async () => {
    const db = fakeDb()
    await expect(charge(db, job, { beforeCharge: () => { throw new GatewayTimeoutError() } })).rejects.toBeInstanceOf(GatewayTimeoutError)
    expect(db.rows.size).toBe(0)
  })
  it('erro de banco ao gravar é incerto', async () => {
    await expect(charge(fakeDb({ failInsert: true }), job)).rejects.toBeInstanceOf(GatewayTimeoutError)
  })
})

describe('gateway simulado: getChargeStatus', () => {
  it('approved, declined, not_found e unknown', async () => {
    const db = fakeDb()
    await charge(db, job)
    await charge(db, { id: 'j2', outcome: 'DECLINE' })
    expect(await getChargeStatus(db, 'j1')).toBe('approved')
    expect(await getChargeStatus(db, 'j2')).toBe('declined')
    expect(await getChargeStatus(db, 'inexistente')).toBe('not_found')
    expect(await getChargeStatus(fakeDb({ failSelect: true }), 'j1')).toBe('unknown')
  })
  it('hook pode forçar o estado ou falhar (unknown)', async () => {
    const db = fakeDb()
    expect(await getChargeStatus(db, 'j1', { chargeStatus: () => 'unknown' })).toBe('unknown')
    expect(await getChargeStatus(db, 'j1', { chargeStatus: () => { throw new Error('timeout') } })).toBe('unknown')
  })
})
