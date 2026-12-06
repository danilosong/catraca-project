import { expect, test, type Page } from '@playwright/test'

const A = 'organizador.a@catraca.local'
const B = 'organizador.b@catraca.local'
const PART = 'participante@catraca.local'

const pad = (n: number) => String(n).padStart(2, '0')
/** Valor de datetime-local (horário de parede) daqui a `days` dias, ao meio-dia. */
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

async function preencher(page: Page, v: { name: string; startsAt: string; venue: string; capacity: string; price: string }) {
  await page.getByLabel('Nome').fill(v.name)
  await page.getByLabel('Início').fill(v.startsAt)
  await page.getByLabel('Local').fill(v.venue)
  await page.getByLabel('Lotação').fill(v.capacity)
  await page.getByLabel('Preço (R$)').fill(v.price)
}

async function criarEvento(page: Page, name: string, over: Partial<Parameters<typeof preencher>[1]> = {}) {
  await page.goto('/gestao/eventos/novo')
  await preencher(page, { name, startsAt: inDays(30), venue: 'Teatro Central', capacity: '2', price: '100', ...over })
  await page.getByRole('button', { name: 'Criar evento' }).click()
  await expect(page).toHaveURL(/\/gestao\/eventos\/(?!novo)[^/]+$/)
  return new URL(page.url()).pathname.split('/').pop()!
}

test('criação válida gera rascunho com editar/publicar e fora da vitrine', async ({ page }) => {
  const nome = unico('Rascunho')
  await entrar(page, A)
  const id = await criarEvento(page, nome, { price: '100,50' })
  await expect(page.getByRole('heading', { name: nome })).toBeVisible()
  await expect(page.getByTestId('event-status')).toHaveText('Rascunho')
  await expect(page.getByText(/R\$\s*100,50/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Editar' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Publicar' })).toBeVisible()

  await page.goto('/gestao')
  await expect(page.getByRole('link', { name: nome })).toBeVisible()

  // Vitrine pública: fora para visitante; detalhe público = 404.
  await page.context().clearCookies()
  await page.goto('/')
  await expect(page.getByText(nome)).toHaveCount(0)
  const res = await page.goto(`/eventos/${id}`)
  expect(res?.status()).toBe(404)
  await expect(page.getByText(nome)).toHaveCount(0)
})

test('início ontem é rejeitado com mensagem no campo e nada é gravado', async ({ page }) => {
  const nome = unico('Passado')
  await entrar(page, A)
  await page.goto('/gestao/eventos/novo')
  await preencher(page, { name: nome, startsAt: inDays(-1), venue: 'Local', capacity: '2', price: '100' })
  await page.getByRole('button', { name: 'Criar evento' }).click()
  await expect(page.getByText('O início deve ser no futuro')).toBeVisible()
  await expect(page).toHaveURL(/\/gestao\/eventos\/novo$/)
  await page.goto('/gestao')
  await expect(page.getByText(nome)).toHaveCount(0)
})

test('lotação e preço inválidos exibem erro no campo', async ({ page }) => {
  await entrar(page, A)
  await page.goto('/gestao/eventos/novo')
  await preencher(page, { name: unico('Invalido'), startsAt: inDays(5), venue: 'Local', capacity: '0', price: '0' })
  await page.getByRole('button', { name: 'Criar evento' }).click()
  await expect(page.getByText('A lotação deve ser de pelo menos 1')).toBeVisible()
  await expect(page.getByText('O preço deve ser maior que zero')).toBeVisible()
  await page.getByLabel('Lotação').fill('1,5')
  await page.getByLabel('Preço (R$)').fill('10,555')
  await page.getByRole('button', { name: 'Criar evento' }).click()
  await expect(page.getByText('A lotação deve ser um número inteiro')).toBeVisible()
  await expect(page.getByText(/Preço inválido/)).toBeVisible()
})

test('publicar faz o evento aparecer na vitrine e no detalhe público', async ({ page }) => {
  const nome = unico('Publicado')
  await entrar(page, A)
  const id = await criarEvento(page, nome, { venue: 'Casa de Shows', price: '45' })
  await page.getByRole('button', { name: 'Publicar' }).click()
  await expect(page.getByTestId('event-status')).toHaveText('Publicado')
  await expect(page.getByRole('button', { name: 'Publicar' })).toHaveCount(0)

  await page.context().clearCookies()
  await page.goto('/')
  const item = page.getByRole('listitem').filter({ hasText: nome })
  await expect(item).toContainText('Casa de Shows')
  await expect(item).toContainText(/R\$\s*45,00/)
  await item.getByRole('link', { name: nome }).click()
  await expect(page).toHaveURL(new RegExp(`/eventos/${id}$`))
  await expect(page.getByRole('heading', { name: nome })).toBeVisible()
  await expect(page.getByText('Casa de Shows')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Compra' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Comprar ingresso' })).toBeVisible()
})

test('evento inexistente responde 404 na vitrine', async ({ page }) => {
  const res = await page.goto('/eventos/nao-existe-123')
  expect(res?.status()).toBe(404)
})

test('edição válida atualiza e inválida mantém os dados anteriores', async ({ page }) => {
  const nome = unico('Edicao')
  await entrar(page, A)
  const id = await criarEvento(page, nome)
  await page.getByRole('link', { name: 'Editar' }).click()
  await expect(page).toHaveURL(new RegExp(`/gestao/eventos/${id}/editar$`))
  await expect(page.getByLabel('Nome')).toHaveValue(nome)
  await expect(page.getByLabel('Início')).toHaveValue(inDays(30))

  await page.getByLabel('Nome').fill(`${nome} v2`)
  await page.getByLabel('Preço (R$)').fill('50,25')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page).toHaveURL(new RegExp(`/gestao/eventos/${id}$`))
  await expect(page.getByRole('heading', { name: `${nome} v2` })).toBeVisible()
  await expect(page.getByText(/R\$\s*50,25/)).toBeVisible()

  await page.goto(`/gestao/eventos/${id}/editar`)
  await page.getByLabel('Nome').fill('Nome que não deve ser salvo')
  await page.getByLabel('Início').fill(inDays(-2))
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('O início deve ser no futuro')).toBeVisible()
  await page.goto(`/gestao/eventos/${id}`)
  await expect(page.getByRole('heading', { name: `${nome} v2` })).toBeVisible()
})

test('CX-01: B não vê o evento de A na lista e recebe 404 sem dados na URL direta', async ({ page }) => {
  const nome = unico('Segredo de A')
  await entrar(page, A)
  const id = await criarEvento(page, nome)
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible()

  await entrar(page, B)
  await page.goto('/gestao')
  await expect(page.getByRole('heading', { name: 'Área do organizador' })).toBeVisible()
  await expect(page.getByText(nome)).toHaveCount(0)

  for (const sufixo of ['', '/editar']) {
    const res = await page.goto(`/gestao/eventos/${id}${sufixo}`)
    expect(res?.status()).toBe(404)
    await expect(page.getByText(nome)).toHaveCount(0)
    await expect(page.getByText(/R\$/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Publicar' })).toHaveCount(0)
    expect(await page.content()).not.toContain(nome)
  }
  // Mesma resposta de um evento inexistente.
  const inexistente = await page.goto('/gestao/eventos/nao-existe-123')
  expect(inexistente?.status()).toBe(404)
})

test('CX-01: participante e visitante pela URL direta não recebem dados', async ({ page }) => {
  const nome = unico('Segredo de A')
  await entrar(page, A)
  const id = await criarEvento(page, nome)
  await page.context().clearCookies()

  for (const sufixo of ['', '/editar']) {
    await page.goto(`/gestao/eventos/${id}${sufixo}`)
    await expect(page).toHaveURL(new RegExp(`/entrar\\?next=${encodeURIComponent(`/gestao/eventos/${id}${sufixo}`).replaceAll('/', '%2F')}$`, 'i'))
    expect(await page.content()).not.toContain(nome)
  }

  await entrar(page, PART)
  for (const sufixo of ['', '/editar']) {
    await page.goto(`/gestao/eventos/${id}${sufixo}`)
    await expect(page).toHaveURL(/\/acesso-negado$/)
    expect(await page.content()).not.toContain(nome)
  }
  await page.goto('/gestao/eventos/novo')
  await expect(page).toHaveURL(/\/acesso-negado$/)
})
