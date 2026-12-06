import { PrismaClient } from '@/generated/prisma/client'
import { createAdapter } from '@/server/db-url'
import { env } from '@/server/env'

export function createPrisma(databaseUrl: string = env.DATABASE_URL) {
  return new PrismaClient({ adapter: createAdapter(databaseUrl) })
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export const prisma = globalForPrisma.prisma ?? createPrisma()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
