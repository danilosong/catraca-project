// Sem dependências: usado também por prisma.config.ts, vitest.config.ts e pelos testes de integração.
type EnvLike = Record<string, string | undefined>

/** URL padrão do banco do compose, derivada de DB_PORT (padrão 5432). */
export function defaultDatabaseUrl(source: EnvLike = process.env): string {
  const port = source.DB_PORT && source.DB_PORT !== '' ? source.DB_PORT : '5432'
  return `postgresql://catraca:catraca@localhost:${port}/catraca`
}

/** DATABASE_URL efetiva (variável ou padrão derivado de DB_PORT). */
export function effectiveDatabaseUrl(source: EnvLike = process.env): string {
  return source.DATABASE_URL ? source.DATABASE_URL : defaultDatabaseUrl(source)
}

/** URL do banco de testes: TEST_DATABASE_URL ou a DATABASE_URL efetiva com `?schema=test`. */
export function testDatabaseUrl(source: EnvLike = process.env): string {
  if (source.TEST_DATABASE_URL) return source.TEST_DATABASE_URL
  const url = new URL(effectiveDatabaseUrl(source))
  url.searchParams.set('schema', 'test')
  return url.toString()
}
