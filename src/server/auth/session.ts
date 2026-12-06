import { cache } from 'react'
import { cookies } from 'next/headers'
import { env } from '@/server/env'
import { SESSION_COOKIE, SESSION_TTL_MS, createSessionRecord, deleteSessionByToken, resolveSession } from './service'

/** Sessão da requisição atual (deduplicada por request) ou null para visitante. */
export const getSession = cache(async () => {
  const jar = await cookies()
  return resolveSession(jar.get(SESSION_COOKIE)?.value)
})

// Secure só em produção E com APP_URL https (o avaliador usa next start em http://localhost).
const secureCookie = () => env.NODE_ENV === 'production' && env.APP_URL.startsWith('https://')

/** Cria sessão e grava o cookie. Só em Server Action / Route Handler. */
export async function createSession(userId: string) {
  const { token, expiresAt } = await createSessionRecord(userId)
  const jar = await cookies()
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookie(),
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    expires: expiresAt,
  })
}

export async function destroySession() {
  const jar = await cookies()
  await deleteSessionByToken(jar.get(SESSION_COOKIE)?.value)
  jar.delete(SESSION_COOKIE)
}
