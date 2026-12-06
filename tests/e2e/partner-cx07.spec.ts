import { expect, test } from '@playwright/test'
import { CARTAO, apiComprar, apiIngresso, apiVagas, criarEvento, organizador, unico } from './partner-helpers'

// CX-07: evento de 1 vaga; compra pendente pela API ocupa a vaga da vitrine; após a recusa (final 0004, 30-40 s) a vaga volta nos dois canais.
test('CX-07: compra da API ocupa a vaga da vitrine e a recusa devolve a vaga nos dois canais', async ({ browser, request, page }) => {
  test.setTimeout(120_000)
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('CX07'), { capacity: '1' })

  expect(await apiVagas(request, id)).toBe(1)
  const res = await apiComprar(request, id, CARTAO('0004'))
  expect(res.status()).toBe(202)
  const { ticketId } = await res.json()
  expect((await apiIngresso(request, ticketId)).body.status).toBe('pending')

  // Vitrine (visitante): esgotado.
  await page.goto(`/eventos/${id}`)
  await expect(page.getByTestId('sold-out')).toHaveText('Ingressos esgotados')
  expect(await apiVagas(request, id)).toBe(0)
  const segunda = await apiComprar(request, id, CARTAO('0001'))
  expect(segunda.status()).toBe(409)
  expect(await segunda.json()).toEqual({ error: 'sold_out' })

  // Recusa lenta: 45 s após a compra o ingresso está declined e a vaga voltou.
  await expect
    .poll(async () => (await apiIngresso(request, ticketId)).body.status, { timeout: 60_000, intervals: [1000] })
    .toBe('declined')
  expect(await apiVagas(request, id)).toBe(1)
  await page.goto(`/eventos/${id}`)
  await expect(page.getByTestId('availability')).toHaveText('Vagas disponíveis: 1')
  await expect(page.getByTestId('sold-out')).toHaveCount(0)
  await org.context.close()
})
