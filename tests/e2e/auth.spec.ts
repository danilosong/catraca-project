import { expect, test, type Page } from '@playwright/test'

const SENHA = 'catraca123'
const SEED = [
  { email: 'organizador.a@catraca.local', role: 'Organizador', gestao: true },
  { email: 'organizador.b@catraca.local', role: 'Organizador', gestao: true },
  { email: 'participante@catraca.local', role: 'Participante', gestao: false },
]
const INVALIDO = 'E-mail ou senha inválidos'
const unico = (p: string) => `${p}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@catraca.local`

async function entrar(page: Page, email: string, senha: string) {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

async function sair(page: Page) {
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible()
}

test('visitante vê Entrar/Cadastrar e nenhum link de gestão', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Principal' })
  await expect(nav.getByRole('link', { name: 'Entrar' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Cadastrar' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Gestão' })).toHaveCount(0)
  await expect(nav.getByRole('button', { name: 'Sair' })).toHaveCount(0)
})

test('cadastro cria participante autenticado e permite sair', async ({ page }) => {
  const email = unico('novo')
  await page.goto('/cadastro')
  await page.getByLabel('Nome').fill('Pessoa Nova')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(SENHA)
  await page.getByRole('button', { name: 'Cadastrar' }).click()

  const nav = page.getByRole('navigation', { name: 'Principal' })
  await expect(nav.getByTestId('user-info')).toContainText('Pessoa Nova')
  await expect(nav.getByTestId('user-info')).toContainText('Participante')
  await expect(nav.getByRole('link', { name: 'Gestão' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Meus ingressos' })).toBeVisible()

  await sair(page)
  // Após sair, a área protegida volta a exigir login.
  await page.goto('/meus-ingressos')
  await expect(page).toHaveURL(/\/entrar\?next=/)

  // A conta criada consegue entrar de novo.
  await entrar(page, email, SENHA)
  await expect(page.getByTestId('user-info')).toContainText('Pessoa Nova')
})

test('cadastro com e-mail já existente (ignorando maiúsculas) é rejeitado', async ({ page }) => {
  await page.goto('/cadastro')
  await page.getByLabel('Nome').fill('Duplicado')
  await page.getByLabel('E-mail').fill('PARTICIPANTE@Catraca.Local')
  await page.getByLabel('Senha').fill(SENHA)
  await page.getByRole('button', { name: 'Cadastrar' }).click()
  await expect(page.locator('main').getByRole('alert').first()).toContainText('E-mail já está em uso')
  await expect(page.getByTestId('user-info')).toHaveCount(0)
})

for (const u of SEED) {
  test(`login e logout de ${u.email}`, async ({ page }) => {
    await entrar(page, u.email, SENHA)
    const nav = page.getByRole('navigation', { name: 'Principal' })
    await expect(nav.getByTestId('user-info')).toContainText(u.role)
    await expect(nav.getByRole('link', { name: 'Gestão' })).toHaveCount(u.gestao ? 1 : 0)
    await expect(nav.getByRole('link', { name: 'Meus ingressos' })).toHaveCount(u.gestao ? 0 : 1)
    await expect(nav.getByRole('link', { name: 'Entrar' })).toHaveCount(0)
    await sair(page)
    await expect(page.getByTestId('user-info')).toHaveCount(0)
  })
}

test('senha errada e e-mail inexistente exibem a mesma mensagem genérica', async ({ page }) => {
  await entrar(page, 'participante@catraca.local', 'senha-errada-123')
  await expect(page.locator('main').getByRole('alert')).toHaveText(INVALIDO)
  await entrar(page, unico('inexistente'), SENHA)
  await expect(page.locator('main').getByRole('alert')).toHaveText(INVALIDO)
  await expect(page.getByTestId('user-info')).toHaveCount(0)
})
