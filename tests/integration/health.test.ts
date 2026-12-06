import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { GET, WORKER_STALE_MS } from '../../app/api/health/route'
import { prisma } from '@/server/db'

beforeAll(() => prisma.workerHeartbeat.deleteMany())
afterAll(async () => {
  await prisma.workerHeartbeat.deleteMany()
  await prisma.$disconnect()
})

describe('/api/health e heartbeat do worker', () => {
  it('sem heartbeat: banco ok e worker down', async () => {
    const body = await (await GET()).json()
    expect(body).toMatchObject({ status: 'ok', db: 'ok', worker: 'down', workerLastBeat: null })
  })
  it('heartbeat recente: worker ok; antigo: worker down', async () => {
    await prisma.workerHeartbeat.upsert({ where: { name: 'gateway' }, create: { name: 'gateway', beatAt: new Date() }, update: { beatAt: new Date() } })
    expect((await (await GET()).json()).worker).toBe('ok')
    const old = new Date(Date.now() - WORKER_STALE_MS - 1000)
    await prisma.workerHeartbeat.update({ where: { name: 'gateway' }, data: { beatAt: old } })
    const body = await (await GET()).json()
    expect(body.worker).toBe('down')
    expect(body.workerLastBeat).toBe(old.toISOString())
  })
})
