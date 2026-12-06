import { createHash, timingSafeEqual } from 'node:crypto'
import type { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/server/db'
import { errorResponse } from './errors'

export const API_KEY_HEADER = 'x-api-key'

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')

/** Valida a chave: hash SHA-256 buscado no banco e conferido em tempo constante. */
export async function isValidPartnerKey(key: string | null): Promise<boolean> {
  if (!key) return false
  const hash = sha256(key)
  const row = await prisma.partnerApiKey.findUnique({ where: { keyHash: hash } })
  if (!row || !row.active) return false
  const a = Buffer.from(row.keyHash, 'utf8')
  const b = Buffer.from(hash, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

type Handler<C> = (request: NextRequest, context: C) => Promise<NextResponse | Response>

/** Envolve a rota: sem chave ativa → 401 antes de ler o corpo ou validar qualquer coisa. */
export function withPartnerAuth<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    if (!(await isValidPartnerKey(request.headers.get(API_KEY_HEADER)))) return errorResponse('unauthorized', 401)
    return handler(request, context)
  }
}
