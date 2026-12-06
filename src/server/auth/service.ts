import { createHash, randomBytes } from 'node:crypto'
import { Prisma } from '@/generated/prisma/client'
import type { Role } from '@/generated/prisma/client'
import { prisma } from '@/server/db'
import { hashPassword, verifyPassword } from './password'
import { registerSchema, type FieldErrors } from './validation'

export const SESSION_COOKIE = 'catraca_session'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export type SessionUser = { id: string; name: string; email: string; role: Role }
export type SessionData = { user: SessionUser }

// Hash fixo (bcrypt custo 10) para comparar quando o e-mail não existe e manter tempo similar.
const DUMMY_HASH = '$2b$10$ybZdjvuEjBdvqcOw4xS/.etY4Vv615wN1U.csC7sn7sXhJ6a/S6R.'

export const INVALID_CREDENTIALS = 'E-mail ou senha inválidos'
export const EMAIL_IN_USE = 'E-mail já está em uso'

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Cria sessão no banco; devolve o token opaco (vai no cookie) e a expiração. */
export async function createSessionRecord(userId: string, now = new Date()) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS)
  await prisma.session.create({ data: { id: hashToken(token), userId, expiresAt } })
  return { token, expiresAt }
}

/** Token → usuário, ou null (inexistente, expirado, adulterado). Apaga sessão expirada. */
export async function resolveSession(token: string | undefined | null, now = new Date()): Promise<SessionData | null> {
  if (!token || token.length > 200) return null
  const id = hashToken(token)
  const session = await prisma.session.findUnique({
    where: { id },
    include: { user: { select: { id: true, name: true, email: true, role: true } } },
  })
  if (!session) return null
  if (session.expiresAt.getTime() <= now.getTime()) {
    await prisma.session.deleteMany({ where: { id } })
    return null
  }
  return { user: session.user }
}

export async function deleteSessionByToken(token: string | undefined | null) {
  if (!token) return
  await prisma.session.deleteMany({ where: { id: hashToken(token) } })
}

export type RegisterResult =
  | { ok: true; userId: string }
  | { ok: false; fieldErrors: FieldErrors; message?: string }

/** Cadastro público: o papel é sempre PARTICIPANT; qualquer `role` enviado é ignorado. */
export async function registerParticipant(input: unknown): Promise<RegisterResult> {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  const parsed = registerSchema.safeParse({ name: raw.name, email: raw.email, password: raw.password })
  if (!parsed.success) {
    const fieldErrors: FieldErrors = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof FieldErrors
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message
    }
    return { ok: false, fieldErrors }
  }
  const { name, email, password } = parsed.data
  if (await prisma.user.findUnique({ where: { email } })) {
    return { ok: false, fieldErrors: { email: EMAIL_IN_USE }, message: EMAIL_IN_USE }
  }
  try {
    const user = await prisma.user.create({
      data: { name, email, passwordHash: await hashPassword(password), role: 'PARTICIPANT' },
    })
    return { ok: true, userId: user.id }
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return { ok: false, fieldErrors: { email: EMAIL_IN_USE }, message: EMAIL_IN_USE }
    }
    throw e
  }
}

export type AuthResult = { ok: true; user: SessionUser } | { ok: false; message: string }

export async function authenticate(email: unknown, password: unknown): Promise<AuthResult> {
  const mail = typeof email === 'string' ? email.trim().toLowerCase() : ''
  const pass = typeof password === 'string' ? password : ''
  const user = mail ? await prisma.user.findUnique({ where: { email: mail } }) : null
  const valid = await verifyPassword(pass, user?.passwordHash ?? DUMMY_HASH)
  if (!user || !valid) return { ok: false, message: INVALID_CREDENTIALS }
  return { ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } }
}
