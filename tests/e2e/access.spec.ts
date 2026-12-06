import { expect, test, type Page } from '@playwright/test'

async function entrar(page: Page, email: string) {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('catraca123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByTestId('user-info')).toBeVisible()
}

test('visitante em /gestao é redirecionado para /entrar?next=/gestao', async ({ page }) => {
  await page.goto('/gestao')
  await expect(page).toHaveURL(/\/entrar\?next=%2Fgestao$/)
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
})

test('visitante em /meus-ingressos é redirecionado para o login', async ({ page }) => {
  await page.goto('/meus-ingressos')
  await expect(page).toHaveURL(/\/entrar\?next=%2Fmeus-ingressos$/)
})

test('login com next volta para a página pedida', async ({ page }) => {
  await page.goto('/gestao')
  await page.getByLabel('E-mail').fill('organizador.a@catraca.local')
  await page.getByLabel('Senha').fill('catraca123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/gestao$/)
  await expect(page.getByRole('heading', { name: 'Área do organizador' })).toBeVisible()
})

test('participante em /gestao vê acesso negado sem conteúdo do organizador', async ({ page }) => {
  await entrar(page, 'participante@catraca.local')
  await page.goto('/gestao')
  await expect(page).toHaveURL(/\/acesso-negado$/)
  await expect(page.getByRole('heading', { name: 'Acesso negado' })).toBeVisible()
  await expect(page.getByText('Área do organizador')).toHaveCount(0)
})

for (const email of ['organizador.a@catraca.local', 'organizador.b@catraca.local']) {
  test(`organizador ${email} acessa /gestao e a API de gestão`, async ({ page }) => {
    await entrar(page, email)
    await page.goto('/gestao')
    await expect(page.getByRole('heading', { name: 'Área do organizador' })).toBeVisible()
    const res = await page.request.get('/api/gestao/ping')
    expect(res.status()).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })
}

test('visitante recebe 401 em /api/gestao/ping', async ({ page }) => {
  const res = await page.request.get('/api/gestao/ping')
  expect(res.status()).toBe(401)
})

test('participante recebe 403 em /api/gestao/ping', async ({ page }) => {
  await entrar(page, 'participante@catraca.local')
  const res = await page.request.get('/api/gestao/ping')
  expect(res.status()).toBe(403)
  expect(await res.json()).toEqual({ error: 'forbidden' })
})

test('depois de sair, o cookie anterior não acessa mais a gestão', async ({ page }) => {
  await entrar(page, 'organizador.a@catraca.local')
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible()
  const res = await page.request.get('/api/gestao/ping')
  expect(res.status()).toBe(401)
})
