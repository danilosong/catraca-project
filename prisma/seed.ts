import 'dotenv/config'
import { PrismaClient } from '../src/generated/prisma/client'
import { createAdapter, DEFAULT_DATABASE_URL } from '../src/server/db-url'
import { runSeed } from './seed-lib'

const prisma = new PrismaClient({ adapter: createAdapter(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL) })

runSeed(prisma)
  .then(() => console.log('Seed concluída.'))
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
