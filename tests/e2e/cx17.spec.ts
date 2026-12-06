import { expect, test } from '@playwright/test'
import { CARTAO, apiComprar, apiIngresso, apiListar, criarEvento, organizador, unico } from './partner-helpers'

// CX-17 (F04 -> F05): cancelamento pela gestão refletido na API de parceiros.
// PENDENTE: depende da F04 (cancelamento) na base. Esta suíte foi escrita na branch da F05, onde o botão de cancelar não existe;
// remova o `test.fixme` no PR que integrar por último (após os dois merges) e confirme que passa na main.
test.fixme('CX-17: cancelamento com duas compras da API reflete na listagem, na compra e na consulta', async ({ browser, request }) => {
  test.setTimeout(150_000)
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('CX17'), { capacity: '3' })

  const confirmada = await (await apiComprar(request, id, CARTAO('0001'))).json()
  await expect
    .poll(async () => (await apiIngresso(request, confirmada.ticketId)).body.status, { timeout: 10_000, intervals: [500] })
    .toBe('confirmed')
  const lenta = await (await apiComprar(request, id, CARTAO('0003'))).json() // aprova só em 30-40 s
  const compraLenta = Date.now()
  expect((await apiIngresso(request, lenta.ticketId)).body.status).toBe('pending')

  // Cancelamento pela gestão (F04). Ajustar o seletor ao nome real do botão da F04, se diferir.
  await org.page.goto(`/gestao/eventos/${id}`)
  org.page.once('dialog', (d) => d.accept())
  await org.page.getByRole('button', { name: /Cancelar evento/ }).click()
  await expect(org.page.getByTestId('event-status')).toHaveText('Cancelado')

  expect((await apiListar(request)).some((e) => e.id === id)).toBe(false)
  const nova = await apiComprar(request, id, CARTAO('0001'))
  expect(nova.status()).toBe(404)
  expect(await nova.json()).toEqual({ error: 'event_not_available' })
  await expect
    .poll(async () => [(await apiIngresso(request, confirmada.ticketId)).body.status, (await apiIngresso(request, lenta.ticketId)).body.status], { timeout: 10_000, intervals: [500] })
    .toEqual(['refunded', 'cancelled'])

  // Resposta tardia do gateway (45 s após a compra lenta): estados mantidos.
  await new Promise((r) => setTimeout(r, Math.max(0, 45_000 - (Date.now() - compraLenta))))
  expect((await apiIngresso(request, confirmada.ticketId)).body.status).toBe('refunded')
  expect((await apiIngresso(request, lenta.ticketId)).body.status).toBe('cancelled')
  await org.context.close()
})
