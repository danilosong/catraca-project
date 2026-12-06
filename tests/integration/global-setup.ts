import { execSync } from 'node:child_process'
import pg from 'pg'
import { assertSafeTestDatabaseUrl } from '../../src/server/default-db-url'

// Recria o schema `test` (isolado do schema `public` usado pelo app) e aplica as migrações.
export default async function setup() {
  const TEST_URL = assertSafeTestDatabaseUrl() // aborta antes de qualquer DROP
  const url = new URL(TEST_URL)
  const schema = url.searchParams.get('schema')!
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
