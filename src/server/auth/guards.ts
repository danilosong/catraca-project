import { redirect } from 'next/navigation'
import type { Role } from '@/generated/prisma/client'
import { checkAccess } from './guards-core'
import { getSession } from './session'
import { safeNext } from './validation'

function loginUrl(next?: string) {
  const n = safeNext(next)
  return n ? `/entrar?next=${encodeURIComponent(n)}` : '/entrar'
}

/** Páginas e Server Actions: sem sessão → /entrar; devolve o usuário. */
export async function requireUser(next?: string) {
  const d = checkAccess(await getSession())
  if (!d.ok) redirect(loginUrl(next))
  return d.user
}

/** Páginas e Server Actions: sem sessão → /entrar; papel errado → /acesso-negado. */
export async function requireRole(role: Role, next?: string) {
  const d = checkAccess(await getSession(), role)
  if (!d.ok) redirect(d.reason === 'unauthorized' ? loginUrl(next) : '/acesso-negado')
  return d.user
}

/** Route Handlers: { user } ou { response } 401/403 JSON. */
export async function requireRoleApi(role: Role) {
  const d = checkAccess(await getSession(), role)
  if (d.ok) return { user: d.user, response: null } as const
  const status = d.reason === 'unauthorized' ? 401 : 403
  return { user: null, response: Response.json({ error: d.reason }, { status }) } as const
}
