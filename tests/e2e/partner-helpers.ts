import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'

export const PARTNER_KEY = process.env.PARTNER_API_KEY || 'catraca-partner-test-key'
export const A = 'organizador.a@catraca.local'
export const CARTAO = (final: string) => `400000000000${final}`
export const unico = (p: string) => `${p} ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

const pad = (n: number) => String(n).padStart(2, '0')
function inDays(days: number) {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T12:00`
}

export async function entrar(page: Page, email: string) {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('catraca123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByTestId('user-info')).toBeVisible()
}

/** Organizador A em contexto próprio. */
export async function organizador(browser: Browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await entrar(page, A)
  return { context, page }
}

export async function criarEvento(page: Page, name: string, o: { capacity?: string; price?: string; publicar?: boolean } = {}) {
  await page.goto('/gestao/eventos/novo')
  await page.getByLabel('Nome').fill(name)
  await page.getByLabel('Início').fill(inDays(30))
  await page.getByLabel('Local').fill('Teatro Central')
  await page.getByLabel('Lotação').fill(o.capacity ?? '2')
  await page.getByLabel('Preço (R$)').fill(o.price ?? '100')
  await page.getByRole('button', { name: 'Criar evento' }).click()
  await expect(page).toHaveURL(/\/gestao\/eventos\/(?!novo)[^/]+$/)
  const id = new URL(page.url()).pathname.split('/').pop()!
  if (o.publicar !== false) {
    await page.getByRole('button', { name: 'Publicar' }).click()
    await expect(page.getByTestId('event-status')).toHaveText('Publicado')
  }
  return id
}

const authHeaders = { 'x-api-key': PARTNER_KEY }

export type PartnerEvent = { id: string; name: string; startsAt: string; priceCents: number; availableSeats: number }

export async function apiListar(request: APIRequestContext): Promise<PartnerEvent[]> {
  const res = await request.get('/api/partner/events', { headers: authHeaders })
  expect(res.status()).toBe(200)
  return res.json()
}

export async function apiVagas(request: APIRequestContext, eventId: string): Promise<number | null> {
  return (await apiListar(request)).find((e) => e.id === eventId)?.availableSeats ?? null
}

export async function apiComprar(request: APIRequestContext, eventId: string, cartao: string, buyerEmail = 'parceiro@example.com') {
  return request.post(`/api/partner/events/${eventId}/purchases`, { headers: authHeaders, data: { buyerEmail, cardNumber: cartao } })
}

export async function apiIngresso(request: APIRequestContext, ticketId: string) {
  const res = await request.get(`/api/partner/tickets/${ticketId}`, { headers: authHeaders })
  return { status: res.status(), body: await res.json() }
}
