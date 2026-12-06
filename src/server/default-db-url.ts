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

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]']

/** O host da URL é a máquina local? (proteção contra apagar schema de banco remoto) */
export function isLocalDatabaseHost(url: string): boolean {
  try {
    return LOCAL_HOSTS.includes(new URL(url).hostname.toLowerCase())
  } catch {
    return false
  }
}

/**
 * Valida a URL do banco de testes antes de qualquer DROP: schema separado de `public` e, se a URL
 * foi derivada automaticamente (sem TEST_DATABASE_URL), host local. Lança Error com mensagem clara.
 */
export function assertSafeTestDatabaseUrl(source: EnvLike = process.env): string {
  const url = testDatabaseUrl(source)
  const schema = new URL(url).searchParams.get('schema')
  if (!schema || schema === 'public') throw new Error('TEST_DATABASE_URL deve apontar para um schema separado (?schema=test), nunca public')
  if (!source.TEST_DATABASE_URL && !isLocalDatabaseHost(url)) {
    throw new Error(
      `Recusado: o banco de testes derivado de DATABASE_URL aponta para um host não local (${new URL(url).hostname}). ` +
        'O schema de teste é recriado (DROP SCHEMA). Defina TEST_DATABASE_URL explicitamente para confirmar o destino.',
    )
  }
  return url
}

/** Nomes de schema aceitos: minúsculas, dígitos e `_` (o Postgres converte identificadores sem aspas para minúsculas, o que quebraria o search_path). */
export const SCHEMA_NAME_PATTERN = /^[a-z_][a-z0-9_]*$/

export function assertValidSchemaName(schema: string): string {
  if (!SCHEMA_NAME_PATTERN.test(schema)) throw new Error(`Nome de schema inválido: ${schema} (use minúsculas, dígitos e _)`)
  return schema
}
