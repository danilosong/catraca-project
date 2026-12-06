import { expect, test, type Browser, type Page } from '@playwright/test'
import { CARTAO, apiComprar, apiIngresso, criarEvento, entrar, organizador, unico } from './partner-helpers'

const B = 'organizador.b@catraca.local'
const MSG = {
  invalid: 'Ingresso inválido para este evento',
  cancelled: 'Evento cancelado',
  notConfirmed: 'Ingresso não confirmado',
  alreadyUsed: 'Ingresso já utilizado',
  released: 'Entrada liberada',
}

async function checkIn(page: Page, code: string) {
  await page.getByLabel('Código do ingresso').fill(code)
  await page.getByRole('button', { name: 'Validar entrada' }).click()
  return page.getByTestId('checkin-result')
}

/** Valida e confere a mensagem e o estilo (liberada ou recusada). */
async function esperar(page: Page, code: string, msg: string) {
  const res = await checkIn(page, code)
  await expect(res).toHaveText(msg)
  await expect(res).toHaveAttribute('data-released', msg === MSG.released ? 'true' : 'false')
}

/** Compra pela API e espera o ingresso chegar ao estado final. */
async function comprarApi(request: Parameters<typeof apiComprar>[0], eventId: string, final: string, esperado: string) {
  const b = await (await apiComprar(request, eventId, CARTAO(final))).json()
  await expect.poll(async () => (await apiIngresso(request, b.ticketId)).body.status, { timeout: 10_000, intervals: [500] }).toBe(esperado)
  return b as { ticketId: string; code: string }
}

async function comprarVitrine(browser: Browser, eventId: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const email = `${unico('part').replace(/\s/g, '.')}@catraca.local`
  await page.goto('/cadastro')
  await page.getByLabel('Nome').fill('Participante Check-in')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('catraca123')
  await page.getByRole('button', { name: 'Cadastrar' }).click()
  await expect(page.getByTestId('user-info')).toBeVisible()
  await page.goto(`/eventos/${eventId}`)
  await page.getByLabel('Número do cartão').fill(CARTAO('0001'))
  await page.getByRole('button', { name: 'Comprar ingresso' }).click()
  await expect(page).toHaveURL(/\/meus-ingressos$/)
  await expect(async () => {
    await page.reload()
    await expect(page.getByTestId('ticket-status')).toHaveText('confirmado')
  }).toPass({ timeout: 10_000 })
  const code = await page.getByTestId('ticket-code').textContent()
  await context.close()
  return code!
}

test('CX-09 e passo 10: C1 libera, C1 já utilizado, C2 não confirmado, ZZZZZZZZ inválido; código de outro evento é inválido', async ({ browser, request }) => {
  const org = await organizador(browser)
  const e1 = await criarEvento(org.page, unico('Checkin E1'), { capacity: '3' })
  const e2 = await criarEvento(org.page, unico('Checkin E2'), { capacity: '3' })
  const c1 = await comprarVitrine(browser, e1)
  const c2 = await comprarApi(request, e1, '0002', 'declined')
  const outro = await comprarApi(request, e2, '0001', 'confirmed')

  await org.page.goto(`/gestao/eventos/${e1}`)
  await esperar(org.page, ` ${c1.toLowerCase()} `, MSG.released) // normalização
  await esperar(org.page, c1, MSG.alreadyUsed)
  await esperar(org.page, c2.code, MSG.notConfirmed)
  await esperar(org.page, 'ZZZZZZZZ', MSG.invalid)
  await esperar(org.page, outro.code, MSG.invalid)
  await org.context.close()
})

test('CX-08: B não acessa a gestão do check-in de A nem registra entrada', async ({ browser, request }) => {
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Checkin CX08'), { capacity: '2' })
  const t = await comprarApi(request, id, '0001', 'confirmed')

  await org.page.goto(`/gestao/eventos/${id}`)
  await expect(org.page.getByLabel('Código do ingresso')).toBeVisible()

  const ctxB = await browser.newContext()
  const pb = await ctxB.newPage()
  await entrar(pb, B)
  const res = await pb.goto(`/gestao/eventos/${id}`)
  expect(res?.status()).toBe(404)
  await expect(pb.getByLabel('Código do ingresso')).toHaveCount(0)
  await ctxB.close()

  // Nada foi registrado: A ainda obtém a liberação.
  await esperar(org.page, t.code, MSG.released)
  await org.context.close()
})

test('CX-10: evento cancelado mostra "Evento cancelado" no lugar do campo', async ({ browser, request }) => {
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Checkin CX10'), { capacity: '2' })
  await comprarApi(request, id, '0001', 'confirmed')
  await org.page.goto(`/gestao/eventos/${id}`)
  org.page.once('dialog', (d) => d.accept())
  await org.page.getByRole('button', { name: 'Cancelar evento' }).click()
  await expect(org.page.getByTestId('event-status')).toHaveText('Cancelado')
  await expect(org.page.getByTestId('checkin-cancelled')).toHaveText(MSG.cancelled)
  await expect(org.page.getByLabel('Código do ingresso')).toHaveCount(0)
  await org.context.close()
})

test('CX-18: ingresso da API confirmado libera entrada e a consulta do parceiro mostra confirmed e checkedIn', async ({ browser, request }) => {
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Checkin CX18'), { capacity: '2' })
  const t = await comprarApi(request, id, '0001', 'confirmed')
  expect((await apiIngresso(request, t.ticketId)).body.checkedIn).toBe(false)

  await org.page.goto(`/gestao/eventos/${id}`)
  await esperar(org.page, t.code, MSG.released)
  const { body } = await apiIngresso(request, t.ticketId)
  expect(body).toMatchObject({ status: 'confirmed', checkedIn: true })
  await esperar(org.page, t.code, MSG.alreadyUsed)
  await org.context.close()
})
