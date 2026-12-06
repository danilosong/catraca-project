import { describe, expect, it } from 'vitest'
import { checkAccess } from '@/server/auth/guards-core'
import { registerSchema, safeNext } from '@/server/auth/validation'

describe('registerSchema', () => {
  it('normaliza nome e e-mail', () => {
    const r = registerSchema.parse({ name: '  Ana ', email: '  Ana@Exemplo.COM ', password: '12345678' })
    expect(r).toEqual({ name: 'Ana', email: 'ana@exemplo.com', password: '12345678' })
  })
  it.each([
    [{ name: '   ', email: 'a@b.co', password: '12345678' }, 'name'],
    [{ name: 'A', email: 'nao-e-email', password: '12345678' }, 'email'],
    [{ name: 'A', email: 'a@b.co', password: '1234567' }, 'password'],
    [{ name: 'A', email: undefined, password: '12345678' }, 'email'],
  ])('rejeita %j', (input, field) => {
    const r = registerSchema.safeParse(input)
    expect(r.success).toBe(false)
    expect(r.error?.issues.some((i) => i.path[0] === field)).toBe(true)
  })
})

describe('safeNext', () => {
  it('aceita só caminhos relativos seguros', () => {
    expect(safeNext('/gestao')).toBe('/gestao')
    expect(safeNext('/a?b=1')).toBe('/a?b=1')
    expect(safeNext('/ok?x=1')).toBe('/ok?x=1')
    for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', decodeURIComponent('/%09/evil.com'), '/a\\b', '/\\\\evil.com', 'gestao', '', undefined, null, ['/x']]) {
      expect(safeNext(bad)).toBeNull()
    }
  })
})

describe('checkAccess', () => {
  const user = (role: 'ORGANIZER' | 'PARTICIPANT') => ({ user: { id: '1', name: 'x', email: 'x@y.z', role } })
  it('decide por sessão e papel', () => {
    expect(checkAccess(null, 'ORGANIZER')).toEqual({ ok: false, reason: 'unauthorized' })
    expect(checkAccess(user('PARTICIPANT'), 'ORGANIZER')).toEqual({ ok: false, reason: 'forbidden' })
    expect(checkAccess(user('ORGANIZER'), 'ORGANIZER').ok).toBe(true)
    expect(checkAccess(user('PARTICIPANT')).ok).toBe(true)
  })
})
