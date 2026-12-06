import { PrismaPg } from '@prisma/adapter-pg'
import { defaultDatabaseUrl } from './default-db-url'

export const DEFAULT_DATABASE_URL = defaultDatabaseUrl()

/** Cria o adapter pg respeitando o parâmetro `?schema=` (o adapter não o interpreta sozinho). */
export function createAdapter(databaseUrl: string = DEFAULT_DATABASE_URL) {
  const url = new URL(databaseUrl)
  const schema = url.searchParams.get('schema') ?? undefined
  url.searchParams.delete('schema')
  if (schema && !/^[A-Za-z0-9_]+$/.test(schema)) throw new Error(`Nome de schema inválido: ${schema}`)
  // `options` aplica o search_path também às consultas SQL cruas ($queryRaw), que o adapter não qualifica
  // (necessário para o lock `FOR UPDATE` e para o schema de teste). `max` comporta rajadas de compras simultâneas.
  return new PrismaPg(
    { connectionString: url.toString(), max: 20, ...(schema ? { options: `-c search_path=${schema}` } : {}) },
    schema ? { schema } : undefined,
  )
}
