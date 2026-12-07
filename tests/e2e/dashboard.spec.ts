import { expect, test } from '@playwright/test'
import { CARTAO, alterarPreco, apiComprar, apiIngresso, brl, comprarNaVitrine, criarEvento, entrar, lerPainel, novoParticipante, organizador, unico } from './partner-helpers'

const B = 'organizador.b@catraca.local'
const PARTICIPANTE = 'participante@catraca.local'

async function esperarStatus(request: Parameters<typeof apiComprar>[0], ticketId: string, status: string) {
  await expect.poll(async () => (await apiIngresso(request, ticketId)).body.status, { timeout: 10_000, intervals: [500] }).toBe(status)
}

test('CX-11: o painel aparece só ao proprietário; B, o participante e o visitante não veem números pela URL direta', async ({ browser, request }) => {
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Painel CX11'), { capacity: '3', price: '100' })
  const b = await apiComprar(request, id, CARTAO('0001'))
  await esperarStatus(request, (await b.json()).ticketId, 'confirmed')

  await org.page.goto(`/gestao/eventos/${id}`)
  await expect(org.page.getByTestId('dashboard')).toBeVisible()
  await expect(org.page.getByTestId('dash-confirmados')).toHaveText('1')
  await expect(org.page.getByTestId('dash-receita')).toHaveText(brl('100'))

  const ctxB = await browser.newContext()
  const pb = await ctxB.newPage()
  await entrar(pb, B)
  const res = await pb.goto(`/gestao/eventos/${id}`)
  expect(res?.status()).toBe(404)
  await expect(pb.getByTestId('dashboard')).toHaveCount(0)
  await expect(pb.getByText('Receita')).toHaveCount(0)
  await expect(pb.getByText(/R\$\s*100/)).toHaveCount(0)
  await ctxB.close()

  const ctxP = await browser.newContext()
  const pp = await ctxP.newPage()
  await entrar(pp, PARTICIPANTE)
  await pp.goto(`/gestao/eventos/${id}`)
  await expect(pp).toHaveURL(/\/acesso-negado/)
  await expect(pp.getByTestId('dashboard')).toHaveCount(0)
  await ctxP.close()

  const ctxV = await browser.newContext()
  const pv = await ctxV.newPage()
  await pv.goto(`/gestao/eventos/${id}`)
  await expect(pv).toHaveURL(/\/entrar/)
  await expect(pv.getByTestId('dashboard')).toHaveCount(0)
  await ctxV.close()
  await org.context.close()
})

test('AC-07.2, CX-12, CX-19 e CX-14: uma compra da vitrine e duas da API (R$ 100, R$ 100 e R$ 150), depois check-in e repetição', async ({ browser, request }) => {
  test.setTimeout(120_000)
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Painel AC072'), { capacity: '3', price: '100' })
  const p = await novoParticipante(browser)

  // Vitrine a R$ 100.
  await comprarNaVitrine(p.page, id, CARTAO('0001'))
  await expect(async () => {
    await p.page.reload()
    await expect(p.page.getByTestId('ticket-status')).toHaveText('confirmado', { timeout: 500 })
  }).toPass({ timeout: 10_000 })
  const c1 = (await p.page.getByTestId('ticket-code').textContent())!

  // API a R$ 100; depois o preço sobe para R$ 150 e uma terceira compra pela API entra por esse valor.
  const t2 = await (await apiComprar(request, id, CARTAO('0001'))).json()
  await esperarStatus(request, t2.ticketId, 'confirmed')
  await alterarPreco(org.page, id, '150')
  const t3 = await (await apiComprar(request, id, CARTAO('0001'))).json()
  await esperarStatus(request, t3.ticketId, 'confirmed')

  const base = { confirmados: '3', pendentes: '0', vagas: '0', receita: brl('350'), estornados: '0' }
  await expect.poll(() => lerPainel(org.page, id), { timeout: 10_000, intervals: [500] }).toEqual({ ...base, checkins: '0' })

  // Primeira entrada válida: 1 check-in, 3 confirmados.
  await org.page.getByLabel('Código do ingresso').fill(c1)
  await org.page.getByRole('button', { name: 'Validar entrada' }).click()
  await expect(org.page.getByTestId('checkin-message')).toHaveText('Entrada liberada')
  expect(await lerPainel(org.page, id)).toEqual({ ...base, checkins: '1' })

  // Repetição: nada muda.
  await org.page.getByLabel('Código do ingresso').fill(c1)
  await org.page.getByRole('button', { name: 'Validar entrada' }).click()
  await expect(org.page.getByTestId('checkin-message')).toHaveText('Ingresso já utilizado')
  expect(await lerPainel(org.page, id)).toEqual({ ...base, checkins: '1' })

  await p.context.close()
  await org.context.close()
})

test('AC-07.3 e CX-13: cancelamento com confirmado e pendente (0003) zera o painel e mantém 45 s após a compra lenta', async ({ browser }) => {
  test.setTimeout(150_000)
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Painel AC073'), { capacity: '3', price: '50' })
  const p = await novoParticipante(browser)

  await comprarNaVitrine(p.page, id, CARTAO('0001'))
  await expect(async () => {
    await p.page.reload()
    await expect(p.page.getByTestId('ticket-status')).toHaveText('confirmado', { timeout: 500 })
  }).toPass({ timeout: 10_000 })
  await comprarNaVitrine(p.page, id, CARTAO('0003'))
  const compraLenta = Date.now()

  // Antes do cancelamento: 1 confirmado, 1 pendente (ocupa vaga, não soma receita).
  expect(await lerPainel(org.page, id)).toEqual({ confirmados: '1', pendentes: '1', checkins: '0', vagas: '1', receita: brl('50'), estornados: '0' })

  org.page.once('dialog', (d) => d.accept())
  await org.page.getByRole('button', { name: 'Cancelar evento' }).click()
  await expect(org.page.getByTestId('event-status')).toHaveText('Cancelado')

  const zerado = { confirmados: '0', pendentes: '0', checkins: '0', vagas: '0', receita: brl('0'), estornados: '1' }
  await expect.poll(() => lerPainel(org.page, id), { timeout: 10_000, intervals: [500] }).toEqual(zerado)

  // A aprovação tardia do gateway (30-40 s) não muda nada aos 45 s.
  await org.page.waitForTimeout(Math.max(0, 45_000 - (Date.now() - compraLenta)))
  expect(await lerPainel(org.page, id)).toEqual(zerado)

  await p.context.close()
  await org.context.close()
})
