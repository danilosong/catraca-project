import type { Role } from '@/generated/prisma/client'
import type { SessionData, SessionUser } from './service'

export type AccessDecision =
  | { ok: true; user: SessionUser }
  | { ok: false; reason: 'unauthorized' | 'forbidden' }

/** Decisão pura de acesso: sem sessão → unauthorized; papel errado → forbidden. */
export function checkAccess(session: SessionData | null, role?: Role): AccessDecision {
  if (!session) return { ok: false, reason: 'unauthorized' }
  if (role && session.user.role !== role) return { ok: false, reason: 'forbidden' }
  return { ok: true, user: session.user }
}
