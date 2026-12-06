import { describe, expect, it } from 'vitest'
import { createAdapter } from '@/server/db-url'
import { assertValidSchemaName } from '@/server/default-db-url'
import { workerPoolConfig } from '../../scripts/worker-core.mjs'

const url = (schema?: string) => `postgresql://catraca:catraca@localhost:5432/catraca${schema ? `?schema=${schema}` : ''}`

describe('nome de schema (search_path)', () => {
  it('aceita minúsculas, dígitos e _', () => {
    for (const s of ['test', 'test_1', '_x']) {
      expect(assertValidSchemaName(s)).toBe(s)
      expect(workerPoolConfig(url(s)).options).toBe(`-c search_path=${s}`)
      expect(() => createAdapter(url(s))).not.toThrow()
    }
    expect(workerPoolConfig(url()).options).toBeUndefined()
  })
  it('rejeita maiúsculas e caracteres inválidos no app e no worker', () => {
    for (const s of ['Test', 'a-b', '1a', 'a b', 'a;b']) {
      expect(() => assertValidSchemaName(s), s).toThrow(/schema inválido/)
      expect(() => workerPoolConfig(url(s)), s).toThrow(/schema inválido/)
      expect(() => createAdapter(url(s)), s).toThrow(/schema inválido/)
    }
  })
})
