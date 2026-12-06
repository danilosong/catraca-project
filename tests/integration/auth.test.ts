import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { checkAccess } from '@/server/auth/guards-core'
import {
  INVALID_CREDENTIALS,
  EMAIL_IN_USE,
  authenticate,
  createSessionRecord,
  deleteSessionByToken,
  hashToken,
  registerParticipant,
  resolveSession,
} from '@/server/auth/service'
import { SEED_PASSWORD, SEED_USERS, runSeed } from '../../prisma/seed-lib'

const org = SEED_USERS.find((u) => u.role === 'ORGANIZER')!
const part = SEED_USERS.find((u) => u.role === 'PARTICIPANT')!

beforeAll(async () => {
  await prisma.session.deleteMany()
  await prisma.ticket.deleteMany()
  await prisma.event.deleteMany()
  await prisma.user.deleteMany()
  await runSeed(prisma)
})
afterAll(() => prisma.$disconnect())

const userId = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).id

describe('sessão', () => {
  it('guarda apenas o hash do token e resolve o usuário', async () => {
    const { token } = await createSessionRecord(await userId(org.email))
    expect(await prisma.session.findUnique({ where: { id: token } })).toBeNull()
    expect(await prisma.session.findUnique({ where: { id: hashToken(token) } })).not.toBeNull()
    const s = await resolveSession(token)
    expect(s?.user).toMatchObject({ email: org.email, role: 'ORGANIZER' })
  })
  it('inexistente, vazio e adulterado → visitante', async () => {
    const { token } = await createSessionRecord(await userId(part.email))
    expect(await resolveSession(undefined)).toBeNull()
    expect(await resolveSession('')).toBeNull()
    expect(await resolveSession('nao-existe')).toBeNull()
    expect(await resolveSession(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'))).toBeNull()
    expect(await resolveSession(hashToken(token))).toBeNull() // o hash armazenado não serve como token
  })
  it('expirada → visitante e linha apagada', async () => {
    const { token } = await createSessionRecord(await userId(part.email), new Date(Date.now() - 8 * 24 * 3600 * 1000))
    expect(await resolveSession(token)).toBeNull()
    expect(await prisma.session.findUnique({ where: { id: hashToken(token) } })).toBeNull()
  })
  it('logout invalida o token no servidor', async () => {
    const { token } = await createSessionRecord(await userId(part.email))
    await deleteSessionByToken(token)
    expect(await resolveSession(token)).toBeNull()
  })
})

describe('cadastro', () => {
  it('válido cria participante com e-mail em minúsculas e senha com hash', async () => {
    const r = await registerParticipant({ name: ' Maria ', email: ' Maria@Teste.com ', password: 'senha-forte-1' })
    expect(r.ok).toBe(true)
    const u = await prisma.user.findUniqueOrThrow({ where: { email: 'maria@teste.com' } })
    expect(u).toMatchObject({ name: 'Maria', role: 'PARTICIPANT' })
    expect(u.passwordHash).not.toBe('senha-forte-1')
  })
  it('inválido não cria conta e indica o campo', async () => {
    const before = await prisma.user.count()
    const r = await registerParticipant({ name: '', email: 'x', password: 'curta' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.fieldErrors).sort()).toEqual(['email', 'name', 'password'])
    expect(await prisma.user.count()).toBe(before)
  })
  it('e-mail duplicado (com maiúsculas) é recusado', async () => {
    const before = await prisma.user.count()
    const r = await registerParticipant({ name: 'Outra', email: 'MARIA@TESTE.COM', password: 'senha-forte-1' })
    expect(r).toMatchObject({ ok: false, message: EMAIL_IN_USE })
    expect(await prisma.user.count()).toBe(before)
  })
  it('corrida: cadastros simultâneos criam uma só conta', async () => {
    const mk = () => registerParticipant({ name: 'C', email: 'corrida@teste.com', password: 'senha-forte-1' })
    const rs = await Promise.all([mk(), mk(), mk()])
    expect(rs.filter((r) => r.ok)).toHaveLength(1)
    expect(await prisma.user.count({ where: { email: 'corrida@teste.com' } })).toBe(1)
  })
  it('campo role é ignorado', async () => {
    const r = await registerParticipant({ name: 'Eve', email: 'eve@teste.com', password: 'senha-forte-1', role: 'ORGANIZER' })
    expect(r.ok).toBe(true)
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'eve@teste.com' } })).role).toBe('PARTICIPANT')
  })
})

describe('login', () => {
  it('organizador e participante de seed autenticam', async () => {
    const a = await authenticate(org.email, SEED_PASSWORD)
    expect(a.ok && a.user.role).toBe('ORGANIZER')
    const b = await authenticate(part.email.toUpperCase(), SEED_PASSWORD)
    expect(b.ok && b.user.role).toBe('PARTICIPANT')
  })
  it('mensagem idêntica para senha errada e e-mail inexistente', async () => {
    const wrong = await authenticate(org.email, 'errada-errada')
    const missing = await authenticate('ninguem@catraca.local', SEED_PASSWORD)
    expect(wrong).toEqual({ ok: false, message: INVALID_CREDENTIALS })
    expect(missing).toEqual(wrong)
    expect(await authenticate(undefined, undefined)).toEqual(wrong)
  })
})

describe('guards (decisão sobre sessão real)', () => {
  it('visitante, participante e organizador na área de organizador', async () => {
    const o = await createSessionRecord(await userId(org.email))
    const p = await createSessionRecord(await userId(part.email))
    expect(checkAccess(await resolveSession(undefined), 'ORGANIZER')).toEqual({ ok: false, reason: 'unauthorized' })
    expect(checkAccess(await resolveSession(p.token), 'ORGANIZER')).toEqual({ ok: false, reason: 'forbidden' })
    expect(checkAccess(await resolveSession(o.token), 'ORGANIZER').ok).toBe(true)
    expect(checkAccess(await resolveSession(p.token), 'PARTICIPANT').ok).toBe(true)
    expect(checkAccess(await resolveSession(o.token), 'PARTICIPANT')).toEqual({ ok: false, reason: 'forbidden' })
  })
})
