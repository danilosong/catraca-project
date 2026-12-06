import { describe, expect, it } from 'vitest'
import { loadEnv } from '@/server/env'
import { testDatabaseUrl } from '@/server/default-db-url'

describe('loadEnv', () => {
  it('deriva DATABASE_URL de DB_PORT', () => {
    expect(loadEnv({ DB_PORT: '5433' }).DATABASE_URL).toBe('postgresql://catraca:catraca@localhost:5433/catraca')
  })

  it('carrega a configuração sem nenhum .env (apenas padrões)', () => {
    const env = loadEnv({})
    expect(env.DATABASE_URL).toBe('postgresql://catraca:catraca@localhost:5432/catraca')
    expect(env.PARTNER_API_KEY).toBe('catraca-partner-test-key')
    expect(env.SESSION_SECRET.length).toBeGreaterThan(0)
    expect(env.WEB_PORT).toBe(3000)
    expect(env.DB_PORT).toBe(5432)
    expect(env.APP_URL).toBe('http://localhost:3000')
    expect(env.APP_TIMEZONE).toBe('America/Sao_Paulo')
  })

  it('respeita valores informados e deriva APP_URL de WEB_PORT', () => {
    const env = loadEnv({ WEB_PORT: '3100', DATABASE_URL: 'postgresql://x/y' })
    expect(env.WEB_PORT).toBe(3100)
    expect(env.DATABASE_URL).toBe('postgresql://x/y')
    expect(env.APP_URL).toBe('http://localhost:3100')
  })

  it('trata string vazia como ausente e rejeita porta inválida', () => {
    expect(loadEnv({ SESSION_SECRET: '' }).SESSION_SECRET).toBeTruthy()
    expect(() => loadEnv({ WEB_PORT: 'abc' })).toThrow()
    expect(() => loadEnv({ APP_TIMEZONE: 'Marte/Olympus' })).toThrow()
  })
})

describe('testDatabaseUrl', () => {
  it('usa DATABASE_URL efetiva com schema=test', () => {
    expect(testDatabaseUrl({})).toBe('postgresql://catraca:catraca@localhost:5432/catraca?schema=test')
    expect(testDatabaseUrl({ DB_PORT: '5433' })).toBe('postgresql://catraca:catraca@localhost:5433/catraca?schema=test')
    expect(testDatabaseUrl({ DATABASE_URL: 'postgresql://u:p@h:1/d' })).toBe('postgresql://u:p@h:1/d?schema=test')
    expect(testDatabaseUrl({ TEST_DATABASE_URL: 'postgresql://z/y?schema=t' })).toBe('postgresql://z/y?schema=t')
  })
})

describe('GATEWAY_DELAY_SCALE', () => {
  it('padrão 1, aceita escala menor e rejeita negativa ou inválida', () => {
    expect(loadEnv({}).GATEWAY_DELAY_SCALE).toBe(1)
    expect(loadEnv({ GATEWAY_DELAY_SCALE: '0.01' }).GATEWAY_DELAY_SCALE).toBe(0.01)
    expect(() => loadEnv({ GATEWAY_DELAY_SCALE: '-1' })).toThrow()
    expect(() => loadEnv({ GATEWAY_DELAY_SCALE: 'x' })).toThrow()
  })
})
