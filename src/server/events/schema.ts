import { z } from 'zod'
import { parsePriceToCents } from './money'
import { parseLocalDateTime } from './time'
import { env } from '@/server/env'

export const EVENT_FIELDS = ['name', 'startsAt', 'venue', 'capacity', 'price'] as const
export type EventField = (typeof EVENT_FIELDS)[number]
export type EventFieldErrors = Partial<Record<EventField, string>>

/** Entrada bruta (texto de formulário). */
export type RawEventInput = Record<EventField, string>

export type EventData = { name: string; startsAt: Date; venue: string; capacity: number; priceCents: number }

const MAX_CAPACITY = 1_000_000

export type SchemaOptions = { now?: Date; timeZone?: string }

/** Schema compartilhado por criar e editar (D3). `now` e `timeZone` são injetáveis para teste. */
export function eventInputSchema({ now = new Date(), timeZone = env.APP_TIMEZONE }: SchemaOptions = {}) {
  return z.object({
    name: z.string().trim().min(1, 'Informe o nome'),
    startsAt: z
      .string()
      .trim()
      .min(1, 'Informe a data e a hora de início')
      .transform((v, ctx) => {
        const d = parseLocalDateTime(v, timeZone)
        if (!d) {
          ctx.addIssue({ code: 'custom', message: 'Data e hora inválidas' })
          return z.NEVER
        }
        if (d.getTime() <= now.getTime()) {
          ctx.addIssue({ code: 'custom', message: 'O início deve ser no futuro' })
          return z.NEVER
        }
        return d
      }),
    venue: z.string().trim().min(1, 'Informe o local'),
    capacity: z
      .string()
      .trim()
      .regex(/^\d+$/, 'A lotação deve ser um número inteiro')
      .transform(Number)
      .pipe(
        z
          .number()
          .min(1, 'A lotação deve ser de pelo menos 1')
          .max(MAX_CAPACITY, `A lotação máxima é ${MAX_CAPACITY}`),
      ),
    price: z
      .string()
      .trim()
      .transform((v, ctx) => {
        const cents = parsePriceToCents(v)
        if (cents === null) {
          ctx.addIssue({ code: 'custom', message: 'Preço inválido: use reais com até 2 casas (ex.: 100,50)' })
          return z.NEVER
        }
        if (cents <= 0) {
          ctx.addIssue({ code: 'custom', message: 'O preço deve ser maior que zero' })
          return z.NEVER
        }
        return cents
      }),
  })
}

export type ParseResult = { ok: true; data: EventData } | { ok: false; fieldErrors: EventFieldErrors }

export function parseEventInput(raw: Partial<Record<EventField, unknown>>, options?: SchemaOptions): ParseResult {
  const input = Object.fromEntries(EVENT_FIELDS.map((f) => [f, typeof raw[f] === 'string' ? raw[f] : '']))
  const r = eventInputSchema(options).safeParse(input)
  if (r.success) {
    const { name, startsAt, venue, capacity, price } = r.data
    return { ok: true, data: { name, startsAt, venue, capacity, priceCents: price } }
  }
  const fieldErrors: EventFieldErrors = {}
  for (const issue of r.error.issues) {
    const f = issue.path[0] as EventField
    if (EVENT_FIELDS.includes(f) && !fieldErrors[f]) fieldErrors[f] = issue.message
  }
  return { ok: false, fieldErrors }
}
