import { NextResponse } from 'next/server'
import { withPartnerAuth, listPartnerEvents } from '@/server/partner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = withPartnerAuth(async () => NextResponse.json(await listPartnerEvents()))
