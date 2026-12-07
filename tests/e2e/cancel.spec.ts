import { expect, test, type Browser, type Page } from '@playwright/test'

const A = 'organizador.a@catraca.local'
const B = 'organizador.b@catraca.local'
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


async function cancelar(page: Page, id: string) {
  await page.goto(`/gestao/eventos/${id}`)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Cancelar evento' }).click()
  await expect(page.getByTestId('event-status')).toHaveText('Cancelado')
}

async function comprarEIr(page: Page, id: string, cartao: string) {
  await comprar(page, id, cartao)
  await expect(page).toHaveURL(/\/meus-ingressos$/)
}

test('CX-04: só o proprietário cancela; B recebe 404 e depois o evento some da vitrine e bloqueia edição', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Cancelar CX04')
  const id = await criarEvento(org.page, nome)

  const ctxB = await browser.newContext()
  const pb = await ctxB.newPage()
  await entrar(pb, B)
  const res = await pb.goto(`/gestao/eventos/${id}`)
  expect(res?.status()).toBe(404)
  await expect(pb.getByText(nome)).toHaveCount(0)
  await ctxB.close()

  // A confirmação é obrigatória: recusar o diálogo mantém o evento publicado.
  await org.page.goto(`/gestao/eventos/${id}`)
  org.page.once('dialog', (d) => d.dismiss())
  await org.page.getByRole('button', { name: 'Cancelar evento' }).click()
  await expect(org.page.getByTestId('event-status')).toHaveText('Publicado')

  await cancelar(org.page, id)
  await expect(org.page.getByTestId('event-cancelled-notice')).toBeVisible()
  await expect(org.page.getByRole('button', { name: 'Cancelar evento' })).toHaveCount(0)
  await expect(org.page.getByRole('button', { name: 'Publicar' })).toHaveCount(0)
  await expect(org.page.getByRole('link', { name: 'Editar' })).toHaveCount(0)

  // Edição por URL direta também é bloqueada.
  expect((await org.page.goto(`/gestao/eventos/${id}/editar`))?.status()).toBe(404)

  // Vitrine pública: fora da lista e detalhe 404.
  const anon = await browser.newContext()
  const v = await anon.newPage()
  await v.goto('/')
  await expect(v.getByText(nome)).toHaveCount(0)
  expect((await v.goto(`/eventos/${id}`))?.status()).toBe(404)
  await anon.close()
  await org.context.close()
})

test('CX-16: evento cancelado continua na lista de gestão de A e fora da vitrine', async ({ browser }) => {
  const org = await organizador(browser)
  const nome = unico('Cancelado CX16')
  const id = await criarEvento(org.page, nome)
  await cancelar(org.page, id)

  await org.page.goto('/gestao')
  await expect(org.page.getByText(nome)).toBeVisible()
  await org.page.goto(`/gestao/eventos/${id}`)
  await expect(org.page.getByRole('heading', { name: nome })).toBeVisible()
  await expect(org.page.getByTestId('event-status')).toHaveText('Cancelado')

  await org.page.goto('/')
  await expect(org.page.getByText(nome)).toHaveCount(0)
  await org.context.close()
})

test('CX-05: confirmado vira estornado e pendente (0003) vira cancelado em até 10 s e segue cancelado após 45 s da compra lenta', async ({ browser }) => {
  test.setTimeout(120_000)
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Cancelar CX05'), { capacity: '3' })
  const p = await novoParticipante(browser)

  await comprarEIr(p.page, id, CARTAO('0001'))
  await expect(async () => {
    await p.page.reload()
    await expect(p.page.getByTestId('ticket-status')).toHaveText('confirmado', { timeout: 500 })
  }).toPass({ timeout: 8_000 })
  await comprarEIr(p.page, id, CARTAO('0003'))
  const compraLenta = Date.now()
  await expect(p.page.getByTestId('ticket-status').filter({ hasText: 'pendente' })).toHaveCount(1)

  await org.page.goto(`/gestao/eventos/${id}`)
  org.page.once('dialog', (d) => d.accept())
  const inicio = Date.now() // imediatamente antes do clique em "Cancelar evento"
  await org.page.getByRole('button', { name: 'Cancelar evento' }).click()
  await expect(org.page.getByTestId('event-status')).toHaveText('Cancelado')
  await expect(async () => {
    await p.page.reload()
    const st = await p.page.getByTestId('ticket-status').allTextContents()
    expect(st.sort()).toEqual(['cancelado', 'estornado'])
  }).toPass({ timeout: 10_000 })
  expect(Date.now() - inicio).toBeLessThan(10_000)
  // Evento cancelado não está à venda: o nome aparece como texto simples, sem link para /eventos/<id> (404).
  await expect(p.page.getByTestId('ticket').first().getByRole('link')).toHaveCount(0)
  await expect(p.page.getByTestId('ticket-event-name')).toHaveCount(2)

  // Resposta tardia do gateway (aprovação aos 30-40 s): nada muda aos 45 s.
  await p.page.waitForTimeout(Math.max(0, 45_000 - (Date.now() - compraLenta)))
  await p.page.reload()
  expect((await p.page.getByTestId('ticket-status').allTextContents()).sort()).toEqual(['cancelado', 'estornado'])
  await p.context.close()
  await org.context.close()
})
