import { describe, expect, it } from 'vitest'
import { loadEnv } from '@/server/env'

describe('loadEnv', () => {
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
