import { z } from 'zod'
import { defaultDatabaseUrl } from './default-db-url'

const schema = z.object({
  DATABASE_URL: z.string().min(1).optional(),
  SESSION_SECRET: z.string().min(1).default('catraca-dev-session-secret-change-me'),
  PARTNER_API_KEY: z.string().min(1).default('catraca-partner-test-key'),
  WEB_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  APP_URL: z.string().min(1).optional(),
  APP_TIMEZONE: z
    .string()
    .min(1)
    .default('America/Sao_Paulo')
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('pt-BR', { timeZone: tz })
        return true
      } catch {
        return false
      }
    }, 'APP_TIMEZONE deve ser um fuso IANA válido'),
  /** Multiplicador dos prazos do gateway simulado (1 = padrão do PRD; testes podem usar escalas menores). */
  GATEWAY_DELAY_SCALE: z.coerce.number().min(0).default(1),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
})

export type Env = Omit<z.infer<typeof schema>, 'DATABASE_URL' | 'APP_URL'> & { APP_URL: string; DATABASE_URL: string }

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // Strings vazias são tratadas como ausentes para que os padrões se apliquem.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ''))
  const parsed = schema.parse(cleaned)
  return {
    ...parsed,
    DATABASE_URL: parsed.DATABASE_URL ?? defaultDatabaseUrl({ DB_PORT: String(parsed.DB_PORT) }),
    APP_URL: parsed.APP_URL ?? `http://localhost:${parsed.WEB_PORT}`,
  }
}

export const env = loadEnv()
