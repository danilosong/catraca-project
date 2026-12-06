import { describe, expect, it } from 'vitest'
import { assertSafeTestDatabaseUrl, isLocalDatabaseHost, testDatabaseUrl } from '@/server/default-db-url'

describe('isLocalDatabaseHost', () => {
  it('aceita somente hosts locais', () => {
    for (const u of ['postgresql://u:p@localhost:5432/d', 'postgresql://u:p@127.0.0.1/d', 'postgresql://u:p@[::1]:5432/d'])
      expect(isLocalDatabaseHost(u), u).toBe(true)
    for (const u of ['postgresql://u:p@db.example.com/d', 'postgresql://u:p@10.0.0.5/d', 'lixo'])
      expect(isLocalDatabaseHost(u), u).toBe(false)
  })
})

describe('assertSafeTestDatabaseUrl', () => {
  it('deriva schema test em host local', () => {
    expect(assertSafeTestDatabaseUrl({ DB_PORT: '5440' })).toBe('postgresql://catraca:catraca@localhost:5440/catraca?schema=test')
  })
  it('recusa URL derivada de DATABASE_URL remota sem TEST_DATABASE_URL', () => {
    expect(() => assertSafeTestDatabaseUrl({ DATABASE_URL: 'postgresql://u:p@db.prod.example.com:5432/app' })).toThrow(/host não local/)
  })
  it('aceita host remoto quando TEST_DATABASE_URL é explícita', () => {
    const t = 'postgresql://u:p@db.example.com/app?schema=test'
    expect(assertSafeTestDatabaseUrl({ TEST_DATABASE_URL: t })).toBe(t)
  })
  it('recusa schema public', () => {
    expect(() => assertSafeTestDatabaseUrl({ TEST_DATABASE_URL: 'postgresql://u:p@localhost/app?schema=public' })).toThrow(/schema separado/)
    expect(() => assertSafeTestDatabaseUrl({ TEST_DATABASE_URL: 'postgresql://u:p@localhost/app' })).toThrow(/schema separado/)
    expect(testDatabaseUrl({})).toContain('schema=test')
  })
})
