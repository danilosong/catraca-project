import { NextResponse } from 'next/server'
import { errorResponse, parsePurchaseBody, purchaseForPartner, translateError, withPartnerAuth } from '@/server/partner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ eventId: string }> }

export const POST = withPartnerAuth<Ctx>(async (request, { params }) => {
  const { eventId } = await params
  const body = parsePurchaseBody(await request.text())
  if (!body) return errorResponse('invalid_request', 422)
  try {
    return NextResponse.json(await purchaseForPartner(eventId, body), { status: 202 })
  } catch (e) {
    return translateError(e)
  }
})
