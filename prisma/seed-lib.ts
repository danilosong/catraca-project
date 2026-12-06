import { createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { PrismaClient } from '../src/generated/prisma/client'

export const SEED_PASSWORD = 'catraca123'
export const DEFAULT_PARTNER_KEY = 'catraca-partner-test-key'

/** Chave de parceiro da seed: PARTNER_API_KEY ou o padrão de teste. */
export function partnerKey(source: Record<string, string | undefined> = process.env) {
  return source.PARTNER_API_KEY || DEFAULT_PARTNER_KEY
}

export const SEED_USERS = [
  { name: 'Organizador A', email: 'organizador.a@catraca.local', role: 'ORGANIZER' },
  { name: 'Organizador B', email: 'organizador.b@catraca.local', role: 'ORGANIZER' },
  { name: 'Participante Seed', email: 'participante@catraca.local', role: 'PARTICIPANT' },
] as const

export function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export async function runSeed(prisma: PrismaClient) {
  for (const u of SEED_USERS) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } })
    const passwordOk = existing ? await bcrypt.compare(SEED_PASSWORD, existing.passwordHash) : false
    const passwordHash = passwordOk && existing ? existing.passwordHash : await bcrypt.hash(SEED_PASSWORD, 10)
    await prisma.user.upsert({
      where: { email: u.email },
      create: { name: u.name, email: u.email, role: u.role, passwordHash },
      update: { name: u.name, role: u.role, passwordHash },
    })
  }
  const keyHash = sha256(partnerKey())
  await prisma.partnerApiKey.upsert({
    where: { keyHash },
    create: { name: 'Parceiro de teste', keyHash, active: true },
    update: { active: true },
  })
}
