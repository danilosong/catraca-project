import { createHash } from 'node:crypto'
import type { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/server/db'
import { errorResponse } from './errors'

export const API_KEY_HEADER = 'x-api-key'

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')

/** Valida a chave: busca pelo hash SHA-256 (índice único); a chave em claro nunca é comparada nem guardada. */
export async function isValidPartnerKey(key: string | null): Promise<boolean> {
  if (!key) return false
  const hash = sha256(key)
  const row = await prisma.partnerApiKey.findUnique({ where: { keyHash: hash } })
  return !!row && row.active
}

type Handler<C> = (request: NextRequest, context: C) => Promise<NextResponse | Response>

/**
 * Envolve a rota: sem chave ativa → 401 antes de ler o corpo ou validar qualquer coisa.
 * Qualquer erro inesperado (inclusive na busca da chave) é registrado e vira `500 {"error":"internal_error"}`.
 */
export function withPartnerAuth<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      if (!(await isValidPartnerKey(request.headers.get(API_KEY_HEADER)))) return errorResponse('unauthorized', 401)
      return await handler(request, context)
    } catch (e) {
      console.error('[partner] erro inesperado:', e)
      return errorResponse('internal_error', 500)
    }
  }
}
