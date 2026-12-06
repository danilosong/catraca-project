// Conversões de data/hora no fuso do app (APP_TIMEZONE), usando apenas Intl.
import { env } from '@/server/env'

const DEFAULT_TZ = () => env.APP_TIMEZONE

function zonedParts(ms: number, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const p: Record<string, number> = {}
  for (const part of fmt.formatToParts(new Date(ms))) if (part.type !== 'literal') p[part.type] = Number(part.value)
  return p
}

/** Deslocamento (ms) do fuso em relação a UTC no instante `ms`. */
function offsetMs(ms: number, timeZone: string) {
  const p = zonedParts(ms, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - Math.floor(ms / 1000) * 1000
}

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/

/**
 * Interpreta "YYYY-MM-DDTHH:mm" (valor de `datetime-local`) como horário de parede em `timeZone`
 * e devolve o instante UTC. Devolve null para texto inválido ou data inexistente (ex.: 31/02).
 */
export function parseLocalDateTime(value: string, timeZone: string = DEFAULT_TZ()): Date | null {
  const m = LOCAL_RE.exec(value.trim())
  if (!m) return null
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number)
  const wall = Date.UTC(y, mo - 1, d, h, mi, s)
  const check = new Date(wall)
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d ||
    check.getUTCHours() !== h ||
    check.getUTCMinutes() !== mi
  )
    return null
  // Iteração de ponto fixo: o deslocamento depende do instante final (cobre fusos com e sem horário de verão).
  let utc = wall - offsetMs(wall, timeZone)
  utc = wall - offsetMs(utc, timeZone)
  // Horário inexistente (ex.: salto de horário de verão): a conversão de volta não reproduz o que foi digitado.
  const back = zonedParts(utc, timeZone)
  if (back.year !== y || back.month !== mo || back.day !== d || back.hour !== h || back.minute !== mi) return null
  return new Date(utc)
}

/** Formata um instante como valor de `datetime-local` ("YYYY-MM-DDTHH:mm") no fuso. */
export function toLocalInputValue(date: Date, timeZone: string = DEFAULT_TZ()): string {
  const p = zonedParts(date.getTime(), timeZone)
  const z = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${z(p.year, 4)}-${z(p.month)}-${z(p.day)}T${z(p.hour)}:${z(p.minute)}`
}

/** Exibição pt-BR no fuso do app, ex.: "15/01/2027 20:00". */
export function formatEventDateTime(date: Date, timeZone: string = DEFAULT_TZ()): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(date)
}
