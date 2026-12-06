import { requireRoleApi } from '@/server/auth/guards'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { response } = await requireRoleApi('ORGANIZER')
  if (response) return response
  return Response.json({ ok: true })
}
