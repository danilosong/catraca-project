import { execSync } from 'node:child_process'
import pg from 'pg'

const TEST_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://catraca:catraca@localhost:5432/catraca?schema=test'

// Recria o schema `test` (isolado do schema `public` usado pelo app) e aplica as migrações.
export default async function setup() {
  const url = new URL(TEST_URL)
  const schema = url.searchParams.get('schema')
  if (!schema || schema === 'public') throw new Error('TEST_DATABASE_URL deve apontar para um schema separado (?schema=test)')
  url.searchParams.delete('schema')

  const client = new pg.Client({ connectionString: url.toString() })
  await client.connect()
  try {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    await client.query(`CREATE SCHEMA "${schema}"`)
  } finally {
    await client.end()
  }

  try {
    execSync('npx prisma migrate deploy', {
      env: { ...process.env, DATABASE_URL: TEST_URL },
      stdio: 'pipe',
      encoding: 'utf8',
    })
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string }
    throw new Error(`Falha ao migrar o schema de teste:\n${err.stdout ?? ''}\n${err.stderr ?? ''}`)
  }
}
