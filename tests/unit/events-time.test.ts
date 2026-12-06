import { describe, expect, it } from 'vitest'
import { loadEnv } from '@/server/env'
import { formatEventDateTime, parseLocalDateTime, toLocalInputValue } from '@/server/events/time'

const SP = 'America/Sao_Paulo'

describe('parseLocalDateTime', () => {
  it('interpreta horário de parede em São Paulo (UTC-3, sem horário de verão)', () => {
    expect(parseLocalDateTime('2027-01-15T20:00', SP)?.toISOString()).toBe('2027-01-15T23:00:00.000Z')
    expect(parseLocalDateTime('2027-07-15T20:00', SP)?.toISOString()).toBe('2027-07-15T23:00:00.000Z')
  })
  it('usa APP_TIMEZONE (padrão São Paulo) quando o fuso não é informado', () => {
    const tz = loadEnv({}).APP_TIMEZONE
    expect(tz).toBe(SP)
    expect(parseLocalDateTime('2027-01-15T20:00', tz)?.toISOString()).toBe('2027-01-15T23:00:00.000Z')
  })
  it('rejeita horário inexistente no salto do horário de verão', () => {
    expect(parseLocalDateTime('2027-03-14T02:30', 'America/New_York')).toBeNull()
    expect(parseLocalDateTime('2027-03-14T03:30', 'America/New_York')?.toISOString()).toBe('2027-03-14T07:30:00.000Z')
    expect(parseLocalDateTime('2027-03-14T12:30', 'America/New_York')).not.toBeNull()
  })
  it('respeita fusos com horário de verão', () => {
    expect(parseLocalDateTime('2027-07-01T12:00', 'America/New_York')?.toISOString()).toBe('2027-07-01T16:00:00.000Z')
    expect(parseLocalDateTime('2027-01-15T12:00', 'America/New_York')?.toISOString()).toBe('2027-01-15T17:00:00.000Z')
  })
  it('aceita segundos e rejeita texto ou datas inexistentes', () => {
    expect(parseLocalDateTime('2027-01-15T20:00:30', SP)?.toISOString()).toBe('2027-01-15T23:00:30.000Z')
    for (const bad of ['', 'amanhã', '2027-02-31T10:00', '2027-13-01T10:00', '2027-01-15T25:00', '15/01/2027 20:00'])
      expect(parseLocalDateTime(bad, SP), bad).toBeNull()
  })
})

describe('toLocalInputValue e formatEventDateTime', () => {
  it('é o inverso de parseLocalDateTime', () => {
    for (const tz of [SP, 'America/New_York', 'UTC']) {
      const d = parseLocalDateTime('2027-03-20T08:05', tz)!
      expect(toLocalInputValue(d, tz)).toBe('2027-03-20T08:05')
    }
  })
  it('formata em pt-BR no fuso do app', () => {
    const d = new Date('2027-01-15T23:00:00.000Z')
    expect(formatEventDateTime(d, SP)).toMatch(/^15\/01\/2027,? 20:00$/)
    expect(formatEventDateTime(d, 'UTC')).toMatch(/^15\/01\/2027,? 23:00$/)
  })
})
