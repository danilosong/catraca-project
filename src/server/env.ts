import { z } from 'zod'

const schema = z.object({
  DATABASE_URL: z.string().min(1).default('postgresql://catraca:catraca@localhost:5432/catraca'),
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
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
})

export type Env = z.infer<typeof schema> & { APP_URL: string }

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // Strings vazias são tratadas como ausentes para que os padrões se apliquem.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ''))
  const parsed = schema.parse(cleaned)
  return { ...parsed, APP_URL: parsed.APP_URL ?? `http://localhost:${parsed.WEB_PORT}` }
}

export const env = loadEnv()
