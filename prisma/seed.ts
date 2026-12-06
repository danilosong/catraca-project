import 'dotenv/config'
import { PrismaClient } from '../src/generated/prisma/client'
import { createAdapter } from '../src/server/db-url'
import { effectiveDatabaseUrl } from '../src/server/default-db-url'
import { runSeed } from './seed-lib'

const prisma = new PrismaClient({ adapter: createAdapter(effectiveDatabaseUrl()) })

runSeed(prisma)
  .then(() => console.log('Seed concluída.'))
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
