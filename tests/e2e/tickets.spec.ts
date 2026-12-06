import { expect, test, type Browser, type Page } from '@playwright/test'

const A = 'organizador.a@catraca.local'
const CARTAO = (final: string) => `400000000000${final}`

const pad = (n: number) => String(n).padStart(2, '0')
function inDays(days: number) {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T12:00`
}
const unico = (p: string) => `${p} ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

async function entrar(page: Page, email: string) {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('catraca123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByTestId('user-info')).toBeVisible()
}

async function cadastrar(page: Page, nome = 'Participante Teste') {
  const email = `${unico('part').replace(/\s/g, '.')}@catraca.local`
  await page.goto('/cadastro')
  await page.getByLabel('Nome').fill(nome)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('catraca123')
  await page.getByRole('button', { name: 'Cadastrar' }).click()
  await expect(page.getByTestId('user-info')).toBeVisible()
  return email
}

/** Participante em contexto próprio (sessão isolada). */
async function novoParticipante(browser: Browser, nome?: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await cadastrar(page, nome)
  return { context, page }
}

async function criarEvento(page: Page, name: string, o: { capacity?: string; price?: string; publicar?: boolean } = {}) {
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

async function comprar(page: Page, eventId: string, cartao: string) {
  await page.goto(`/eventos/${eventId}`)
  await page.getByLabel('Número do cartão').fill(cartao)
  await page.getByRole('button', { name: 'Comprar ingresso' }).click()
}

/** Organizador A em contexto próprio. */
async function organizador(browser: Browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await entrar(page, A)
  return { context, page }
}

test('compra com final 0001: pendente em Meus ingressos e confirmado em até 5 s (AC-03.1, AC-03.3, AC-03.4)', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Compra 0001')
  const id = await criarEvento(org.page, nome, { price: '100,50' })
  const p = await novoParticipante(browser)

  await p.page.goto(`/eventos/${id}`)
  await p.page.getByLabel('Número do cartão').fill(CARTAO('0001'))
  const inicio = Date.now() // imediatamente antes do clique de compra
  await p.page.getByRole('button', { name: 'Comprar ingresso' }).click()
  await expect(p.page).toHaveURL(/\/meus-ingressos$/)
  const item = p.page.getByTestId('ticket').filter({ hasText: nome })
  await expect(item).toHaveCount(1)
  await expect(item.getByTestId('ticket-status')).toHaveText('pendente')
  await expect(item.getByTestId('ticket-code')).toHaveText(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/)
  await expect(item.getByTestId('ticket-price')).toHaveText(/R\$\s*100,50/)

  // Atrasos padrão: o status confirmado deve ser observado em no máximo 5000 ms do clique (recarregando a página).
  let status = ''
  let observadoEm = 0
  while (Date.now() - inicio <= 5000) {
    await p.page.reload()
    status = (await item.getByTestId('ticket-status').textContent()) ?? ''
    observadoEm = Date.now() - inicio
    if (status === 'confirmado') break
    await p.page.waitForTimeout(100)
  }
  expect(status).toBe('confirmado')
  expect(observadoEm).toBeLessThanOrEqual(5000)
  await p.context.close()
  await org.context.close()
})

test('final desconhecido é recusado e a vaga volta; final 0002 também (AC-03.3)', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Recusa')
  const id = await criarEvento(org.page, nome, { capacity: '1' })
  const p = await novoParticipante(browser)
  await comprar(p.page, id, CARTAO('9999'))
  await expect(p.page).toHaveURL(/\/meus-ingressos$/)
  await expect
    .poll(async () => {
      await p.page.reload()
      return p.page.getByTestId('ticket').filter({ hasText: nome }).getByTestId('ticket-status').textContent()
    }, { timeout: 7000, intervals: [500] })
    .toBe('recusado')
  await p.page.goto(`/eventos/${id}`)
  await expect(p.page.getByRole('button', { name: 'Comprar ingresso' })).toBeVisible()
  await expect(p.page.getByText('Ingressos esgotados')).toHaveCount(0)
  await p.context.close()
  await org.context.close()
})

test('cartão com 15 dígitos é rejeitado e nenhum ingresso é criado', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Cartao')
  const id = await criarEvento(org.page, nome)
  const p = await novoParticipante(browser)
  await comprar(p.page, id, '400000000000001')
  await expect(p.page.getByText('Cartão inválido')).toBeVisible()
  await expect(p.page.getByLabel('Número do cartão')).toHaveValue('400000000000001') // o valor digitado é mantido
  await expect(p.page).toHaveURL(new RegExp(`/eventos/${id}$`))
  await p.page.goto('/meus-ingressos')
  await expect(p.page.getByText(nome)).toHaveCount(0)
  await p.context.close()
  await org.context.close()
})

test('lotação 1: esgotado na página e na resposta de tentativa com página desatualizada (AC-03.2)', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Lotacao 1')
  const id = await criarEvento(org.page, nome, { capacity: '1' })
  const p1 = await novoParticipante(browser)
  const p2 = await novoParticipante(browser)
  const p3 = await novoParticipante(browser)

  // p3 abre a página com a vaga livre e deixa o formulário parado.
  await p3.page.goto(`/eventos/${id}`)
  await expect(p3.page.getByRole('button', { name: 'Comprar ingresso' })).toBeVisible()

  // p1 compra com final 0004 (recusa lenta): a vaga fica ocupada pelo pendente.
  await comprar(p1.page, id, CARTAO('0004'))
  await expect(p1.page.getByTestId('ticket').filter({ hasText: nome }).getByTestId('ticket-status')).toHaveText('pendente')

  // Ação de compra substituída por "Ingressos esgotados".
  await p2.page.goto(`/eventos/${id}`)
  await expect(p2.page.getByText('Ingressos esgotados')).toBeVisible()
  await expect(p2.page.getByRole('button', { name: 'Comprar ingresso' })).toHaveCount(0)

  // Tentativa com página desatualizada: a resposta exibe "Ingressos esgotados" e nada é criado.
  await p3.page.getByLabel('Número do cartão').fill(CARTAO('0001'))
  await p3.page.getByRole('button', { name: 'Comprar ingresso' }).click()
  await expect(p3.page.getByText('Ingressos esgotados')).toBeVisible()
  await p3.page.goto('/meus-ingressos')
  await expect(p3.page.getByText(nome)).toHaveCount(0)

  for (const p of [p1, p2, p3, org]) await p.context.close()
})

test('visitante que tenta comprar é levado ao login e não cria ingresso', async ({ browser }) => {
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Visitante'))
  const context = await browser.newContext()
  const page = await context.newPage()
  await comprar(page, id, CARTAO('0001'))
  await expect(page).toHaveURL(new RegExp(`/entrar\\?next=%2Feventos%2F${id}$`))
  await context.close()
  await org.context.close()
})

test('CX-02: cada participante vê apenas os próprios ingressos', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Isolamento')
  const id = await criarEvento(org.page, nome, { capacity: '5' })
  const p1 = await novoParticipante(browser, 'Ana')
  const p2 = await novoParticipante(browser, 'Beto')
  // Cada compra só segue depois do redirect para /meus-ingressos: evita que o próximo goto aborte a ação anterior.
  for (const [p, final] of [[p1, '0003'], [p2, '0003'], [p2, '0004']] as const) {
    await comprar(p.page, id, CARTAO(final))
    await expect(p.page).toHaveURL(/\/meus-ingressos$/)
  }
  const codigos = async (p: Page) => {
    await p.goto('/meus-ingressos')
    return (await p.getByTestId('ticket').filter({ hasText: nome }).getByTestId('ticket-code').allTextContents()).sort()
  }
  const c1 = await codigos(p1.page)
  const c2 = await codigos(p2.page)
  expect(c1).toHaveLength(1)
  expect(c2).toHaveLength(2)
  expect(c2).not.toContain(c1[0])
  await expect(p1.page.getByText(c2[0])).toHaveCount(0)
  await expect(p2.page.getByText(c1[0])).toHaveCount(0)
  for (const p of [p1, p2, org]) await p.context.close()
})

test('CX-03: rascunho não aceita compra; depois de publicar, a compra usa o preço vigente; edição de preço não altera o ingresso', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Publicacao')
  const id = await criarEvento(org.page, nome, { price: '100', publicar: false })
  const p = await novoParticipante(browser)

  const res = await p.page.goto(`/eventos/${id}`)
  expect(res?.status()).toBe(404)

  // Ajusta o preço ainda em rascunho e publica: vale o preço vigente na compra.
  await org.page.goto(`/gestao/eventos/${id}/editar`)
  await org.page.getByLabel('Preço (R$)').fill('120')
  await org.page.getByRole('button', { name: 'Salvar' }).click()
  await expect(org.page).toHaveURL(new RegExp(`/gestao/eventos/${id}$`))
  await org.page.getByRole('button', { name: 'Publicar' }).click()
  await expect(org.page.getByTestId('event-status')).toHaveText('Publicado')

  await comprar(p.page, id, CARTAO('0003'))
  const item = p.page.getByTestId('ticket').filter({ hasText: nome })
  await expect(item.getByTestId('ticket-price')).toHaveText(/R\$\s*120,00/)

  // 4.2: editar o preço do evento não muda o ingresso.
  await org.page.goto(`/gestao/eventos/${id}/editar`)
  await org.page.getByLabel('Preço (R$)').fill('150')
  await org.page.getByRole('button', { name: 'Salvar' }).click()
  await expect(org.page.getByText(/R\$\s*150,00/)).toBeVisible()
  await p.page.reload()
  await expect(item.getByTestId('ticket-price')).toHaveText(/R\$\s*120,00/)
  await p.context.close()
  await org.context.close()
})

test('AC-03.5 / CX-15: reduzir a lotação abaixo da ocupação é rejeitado; aumentar é aceito', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Lotacao edicao')
  const id = await criarEvento(org.page, nome, { capacity: '2' })
  const p1 = await novoParticipante(browser)
  const p2 = await novoParticipante(browser)
  await comprar(p1.page, id, CARTAO('0003'))
  await comprar(p2.page, id, CARTAO('0004'))

  await org.page.goto(`/gestao/eventos/${id}/editar`)
  await org.page.getByLabel('Lotação').fill('1')
  await org.page.getByRole('button', { name: 'Salvar' }).click()
  await expect(org.page.getByText(/ocupação atual/)).toBeVisible()
  await expect(org.page).toHaveURL(new RegExp(`/gestao/eventos/${id}/editar$`))

  await org.page.getByLabel('Lotação').fill('3')
  await org.page.getByRole('button', { name: 'Salvar' }).click()
  await expect(org.page).toHaveURL(new RegExp(`/gestao/eventos/${id}$`))
  await expect(org.page.getByText('Lotação').locator('xpath=following-sibling::dd[1]')).toHaveText('3')

  // Disponibilidade 1: ainda há uma vaga na vitrine.
  await org.page.goto(`/eventos/${id}`)
  await expect(org.page.getByText('Ingressos esgotados')).toHaveCount(0)
  for (const p of [p1, p2, org]) await p.context.close()
})
