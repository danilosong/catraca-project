import { NextResponse } from 'next/server'
import { prisma } from '@/server/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Heartbeat mais antigo que isso (ms) indica worker parado (o worker bate a cada 1 s). */
export const WORKER_STALE_MS = 5000

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`
  } catch {
    return NextResponse.json({ status: 'error', db: 'error' }, { status: 503 })
  }
  // O worker é reportado, mas não derruba o health: o banco é o que torna a API utilizável.
  let worker: 'ok' | 'down' = 'down'
  let workerLastBeat: string | null = null
  try {
    const hb = await prisma.workerHeartbeat.findUnique({ where: { name: 'gateway' } })
    if (hb) {
      workerLastBeat = hb.beatAt.toISOString()
      if (Date.now() - hb.beatAt.getTime() <= WORKER_STALE_MS) worker = 'ok'
    }
  } catch {
    // tabela ausente (migração pendente): worker 'down'
  }
  return NextResponse.json({ status: 'ok', db: 'ok', worker, workerLastBeat })
}
