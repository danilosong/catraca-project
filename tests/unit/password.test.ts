import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '@/server/auth/password'

describe('password', () => {
  it('hash difere da senha e verifica corretamente', async () => {
    const hash = await hashPassword('segredo123')
    expect(hash).not.toBe('segredo123')
    expect(await verifyPassword('segredo123', hash)).toBe(true)
    expect(await verifyPassword('outra-senha', hash)).toBe(false)
  })
  it('hashes distintos para a mesma senha (salt)', async () => {
    expect(await hashPassword('abcdefgh')).not.toBe(await hashPassword('abcdefgh'))
  })
})
