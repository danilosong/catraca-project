import { NextResponse } from 'next/server'
import { getTicket } from '@/server/tickets'
import { errorResponse, withPartnerAuth } from '@/server/partner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ ticketId: string }> }

export const GET = withPartnerAuth<Ctx>(async (_request, { params }) => {
  const { ticketId } = await params
  const ticket = await getTicket(ticketId)
  if (!ticket) return errorResponse('ticket_not_found', 404)
  // DTO explícito: nenhum campo além dos da seção 6.
  const { code, eventId, status, checkedIn } = ticket
  return NextResponse.json({ ticketId: ticket.ticketId, code, eventId, status, checkedIn })
})
