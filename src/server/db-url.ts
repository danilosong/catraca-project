import { PrismaPg } from '@prisma/adapter-pg'

export const DEFAULT_DATABASE_URL = 'postgresql://catraca:catraca@localhost:5432/catraca'

/** Cria o adapter pg respeitando o parâmetro `?schema=` (o adapter não o interpreta sozinho). */
export function createAdapter(databaseUrl: string = DEFAULT_DATABASE_URL) {
  const url = new URL(databaseUrl)
  const schema = url.searchParams.get('schema') ?? undefined
  url.searchParams.delete('schema')
  return new PrismaPg({ connectionString: url.toString() }, schema ? { schema } : undefined)
}
