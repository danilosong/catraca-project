import { NextResponse } from 'next/server'
import { EventNotAvailableError, InvalidCardError, SoldOutError } from '@/server/tickets'

export type PartnerErrorCode = 'unauthorized' | 'invalid_request' | 'event_not_available' | 'sold_out' | 'ticket_not_found' | 'internal_error'

/** Resposta de erro no formato fixo da seção 6 do PRD: `{"error":"código"}`. */
export function errorResponse(error: PartnerErrorCode, status: number) {
  return NextResponse.json({ error }, { status })
}

/** Tabela única: erro de domínio da F03 → status HTTP e código da API. */
export const partnerErrorMap: ReadonlyArray<{
  match: (e: unknown) => boolean
  status: number
  error: PartnerErrorCode
}> = [
  { match: (e) => e instanceof InvalidCardError, status: 422, error: 'invalid_request' },
  { match: (e) => e instanceof EventNotAvailableError, status: 404, error: 'event_not_available' },
  { match: (e) => e instanceof SoldOutError, status: 409, error: 'sold_out' },
]

/** Traduz um erro conhecido; erros desconhecidos são relançados e `withPartnerAuth` os converte em `500 internal_error`. */
export function translateError(e: unknown) {
  const hit = partnerErrorMap.find((m) => m.match(e))
  if (!hit) throw e
  return errorResponse(hit.error, hit.status)
}
