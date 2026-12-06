import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPrisma } from '@/server/db'
import { verifyPassword } from '@/server/auth/password'
import { partnerKey, SEED_PASSWORD, SEED_USERS, runSeed, sha256 } from '../../prisma/seed-lib'

const prisma = createPrisma(process.env.DATABASE_URL)

async function counts() {
  return {
    organizers: await prisma.user.count({ where: { role: 'ORGANIZER' } }),
    participants: await prisma.user.count({ where: { role: 'PARTICIPANT' } }),
    keys: await prisma.partnerApiKey.count({ where: { active: true } }),
  }
}

describe('seed', () => {
  beforeAll(async () => {
    await prisma.session.deleteMany()
    await prisma.ticket.deleteMany()
    await prisma.event.deleteMany()
    await prisma.user.deleteMany()
    await prisma.partnerApiKey.deleteMany()
  })
  afterAll(() => prisma.$disconnect())

  it('grava no schema de teste, não no public', async () => {
    await runSeed(prisma)
    const [{ n }] = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "test"."User"`
    expect(Number(n)).toBe(3)
  })

  it('é idempotente: duas execuções mantêm as contagens e as senhas válidas', async () => {
    await runSeed(prisma)
    const first = await counts()
    expect(first).toEqual({ organizers: 2, participants: 1, keys: 1 })
    const hashesBefore = await prisma.user.findMany({ orderBy: { email: 'asc' }, select: { passwordHash: true } })

    await expect(runSeed(prisma)).resolves.toBeUndefined()
    expect(await counts()).toEqual(first)
    expect(await prisma.user.count()).toBe(3)
    expect(await prisma.partnerApiKey.count()).toBe(1)

    // senha não é re-hasheada quando confere
    const hashesAfter = await prisma.user.findMany({ orderBy: { email: 'asc' }, select: { passwordHash: true } })
    expect(hashesAfter).toEqual(hashesBefore)

    for (const u of SEED_USERS) {
      const user = await prisma.user.findUniqueOrThrow({ where: { email: u.email } })
      expect(user.role).toBe(u.role)
      expect(await verifyPassword(SEED_PASSWORD, user.passwordHash)).toBe(true)
    }
    const key = await prisma.partnerApiKey.findUniqueOrThrow({ where: { keyHash: sha256(partnerKey()) } })
    expect(key.active).toBe(true)
  })

  it('repara senha divergente da seed', async () => {
    await prisma.user.update({ where: { email: SEED_USERS[0].email }, data: { passwordHash: 'x' } })
    await runSeed(prisma)
    const user = await prisma.user.findUniqueOrThrow({ where: { email: SEED_USERS[0].email } })
    expect(await verifyPassword(SEED_PASSWORD, user.passwordHash)).toBe(true)
  })
})
