// npm run official-flow — automatiza o roteiro oficial de validação (PRD seção 10, 18 passos) contra o ambiente padrão.
// Os passos 1 a 17 usam HTTP (API de parceiros), Playwright (UI) e os atrasos padrão do gateway; o passo 18 chama
// scripts/check-artifacts.mjs. Leva alguns minutos (esperas de 45 s e os gates). Fica fora de `npm run gates` (design F07 D4).
// Uso (na raiz de um clone limpo, sem nada rodando): node scripts/official-flow.mjs [--skip-gates]
//   --skip-gates  pula só a execução dos gates dentro do passo 17 (derrubada, nova subida e seed continuam).
//   --relaxed     passo 18 sem --strict: aceita a F07 "em avaliação" no tracking (antes da avaliação da F07). Imprime AVISO e
//                 termina com "ROTEIRO: OK (18/18, modo relaxado...)", que não vale como aceite final.
// Respeita WEB_PORT, DB_PORT, E2E_PORT e COMPOSE_PROJECT_NAME. Código ≠ 0 se algum passo falhar.
import { spawnSync } from 'node:child_process'
import { DB_PORT, E2E_PORT, ROOT, WEB_PORT, portOpen, run, sleep } from './lib.mjs'
import { runLoad } from './partner-load.mjs'

const BASE = `http://localhost:${WEB_PORT}`
const KEY = process.env.PARTNER_API_KEY || 'catraca-partner-test-key'
const SENHA = 'catraca123'
const A = 'organizador.a@catraca.local'
const B = 'organizador.b@catraca.local'
const PARTICIPANTE = 'participante@catraca.local'
const SKIP_GATES = process.argv.includes('--skip-gates')
const RELAXED = process.argv.includes('--relaxed')
const CARTAO = (final) => `400000000000${final}`

const fail = (msg) => {
  throw new Error(msg)
}
const assert = (cond, msg) => cond || fail(msg)
const eq = (got, want, what) => assert(JSON.stringify(got) === JSON.stringify(want), `${what}: esperado ${JSON.stringify(want)}, obtido ${JSON.stringify(got)}`)
const unico = (p) => `${p} ${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const pad = (n) => String(n).padStart(2, '0')
const emDias = (dias) => {
  const d = new Date(Date.now() + dias * 24 * 3600 * 1000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T12:00`
}
const brl = (reais) => `R$ ${reais},00`
const norm = (s) => s.replace(/\s/g, ' ')

async function api(method, path, { key = KEY, body } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (key !== null) headers['x-api-key'] = key
  const res = await fetch(`${BASE}/api/partner${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: res.status, body: await res.json().catch(() => null) }
}
const apiComprar = (eventId, final) => api('POST', `/events/${eventId}/purchases`, { body: { buyerEmail: 'parceiro@example.com', cardNumber: CARTAO(final) } })
const apiIngresso = (id) => api('GET', `/tickets/${id}`)
const apiEventos = async () => (await api('GET', '/events')).body
const vagasApi = async (id) => (await apiEventos()).find((e) => e.id === id)?.availableSeats ?? null

/** Repete `fn` até devolver um valor verdadeiro ou estourar `ms`. Devolve o tempo gasto. */
async function ate(ms, desc, fn, intervalo = 500) {
  const t0 = Date.now()
  let ultimo
  while (Date.now() - t0 <= ms) {
    try {
      ultimo = await fn()
      if (ultimo) return Date.now() - t0
    } catch (e) {
      ultimo = e.message
    }
    await sleep(intervalo)
  }
  return fail(`${desc}: não ocorreu em ${ms / 1000} s (último valor: ${JSON.stringify(ultimo)})`)
}

// ---- UI -------------------------------------------------------------------------------------------------------
let browser
// Importação tardia: num clone limpo o `npm run up` do passo 1 é quem instala as dependências (npm ci).
async function abrirNavegador() {
  if (browser) return browser
  assert(run('npx', ['playwright', 'install', 'chromium']) === 0, 'não foi possível instalar o Chromium do Playwright')
  const { chromium } = await import('@playwright/test')
  browser = await chromium.launch()
  return browser
}
async function sessao() {
  const context = await (await abrirNavegador()).newContext({ baseURL: BASE })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  return { context, page }
}
async function entrar(page, email) {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(SENHA)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByTestId('user-info').waitFor()
}
async function sessaoComo(email) {
  const s = await sessao()
  await entrar(s.page, email)
  return s
}
async function preencherEvento(page, v) {
  await page.getByLabel('Nome').fill(v.name)
  await page.getByLabel('Início').fill(v.startsAt)
  await page.getByLabel('Local').fill('Teatro Central')
  await page.getByLabel('Lotação').fill(String(v.capacity))
  await page.getByLabel('Preço (R$)').fill(v.price)
}
async function criarEvento(page, name, { capacity, price, publicar = true, startsAt = emDias(30) }) {
  await page.goto('/gestao/eventos/novo')
  await preencherEvento(page, { name, startsAt, capacity, price })
  await page.getByRole('button', { name: 'Criar evento' }).click()
  await page.waitForURL(/\/gestao\/eventos\/(?!novo)[^/]+$/)
  const id = new URL(page.url()).pathname.split('/').pop()
  if (publicar) {
    await page.getByRole('button', { name: 'Publicar' }).click()
    await page.getByTestId('event-status').filter({ hasText: 'Publicado' }).waitFor()
  }
  return id
}
async function painel(page, eventId) {
  await page.goto(`/gestao/eventos/${eventId}`)
  const get = async (k) => norm(await page.getByTestId(`dash-${k}`).innerText())
  return { confirmados: await get('confirmados'), pendentes: await get('pendentes'), checkins: await get('checkins'), vagas: await get('vagas'), receita: await get('receita'), estornados: await get('estornados') }
}
async function checkIn(page, codigo) {
  await page.getByLabel('Código do ingresso').fill(codigo)
  const resposta = page.waitForResponse((r) => r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Validar entrada' }).click()
  await resposta
  // O resultado é o desta tentativa: o código normalizado exibido é o enviado (o anterior some enquanto a ação roda).
  const normalizado = codigo.replace(/\s+/g, '').toUpperCase()
  await page.getByTestId('checkin-code').filter({ hasText: normalizado }).waitFor()
  return (await page.getByTestId('checkin-message').innerText()).trim()
}
async function meusIngressos(page) {
  await page.goto('/meus-ingressos')
  return page.getByTestId('ticket').evaluateAll((els) =>
    els.map((el) => ({ texto: el.textContent, status: el.querySelector('[data-testid=ticket-status]')?.textContent, code: el.querySelector('[data-testid=ticket-code]')?.textContent })),
  )
}
async function comprarNaVitrine(page, eventId, final) {
  await page.goto(`/eventos/${eventId}`)
  await page.getByLabel('Número do cartão').fill(CARTAO(final))
  await page.getByRole('button', { name: 'Comprar ingresso' }).click()
  await page.waitForURL(/\/meus-ingressos$/)
}
async function listaDaVitrine(page) {
  await page.goto('/')
  return page.locator('body').innerText()
}

// ---- Passos ---------------------------------------------------------------------------------------------------
const ctx = {} // estado compartilhado entre os passos
const passos = []
const passo = (n, titulo, fn) => passos.push({ n, titulo, fn })

passo(1, 'Ambiente sobe sem configuração adicional; web, API e seed disponíveis', async () => {
  // `up` é idempotente: roda sempre, mesmo que o ambiente já responda.
  assert(run('npm', ['run', 'up']) === 0, 'npm run up falhou')
  const h = await fetch(`${BASE}/api/health`).then((r) => r.json())
  eq([h.status, h.db, h.worker], ['ok', 'ok', 'ok'], 'saúde')
  const s = await sessaoComo(A)
  await s.context.close()
  eq((await api('GET', '/events')).status, 200, 'API de parceiros')
  return 'saúde ok/db ok/worker ok; login de A com a seed'
})

passo(2, 'Rascunho E1 fora da vitrine e da API', async () => {
  ctx.orgA = await sessaoComo(A)
  ctx.nomeE1 = unico('E1 Roteiro')
  ctx.E1 = await criarEvento(ctx.orgA.page, ctx.nomeE1, { capacity: 2, price: '100', publicar: false })
  const anon = await sessao()
  const texto = await listaDaVitrine(anon.page)
  await anon.context.close()
  assert(!texto.includes(ctx.nomeE1), 'E1 em rascunho apareceu na vitrine')
  assert(!(await apiEventos()).some((e) => e.id === ctx.E1), 'E1 em rascunho apareceu na API')
  return `E1=${ctx.E1} ausente da vitrine e da API`
})

passo(3, 'Evento com início ontem é rejeitado', async () => {
  const { page } = ctx.orgA
  await page.goto('/gestao/eventos/novo')
  await preencherEvento(page, { name: unico('Ontem'), startsAt: emDias(-1), capacity: 2, price: '100' })
  await page.getByRole('button', { name: 'Criar evento' }).click()
  await page.getByText(/passado|futuro/i).first().waitFor()
  assert(/\/gestao\/eventos\/novo$/.test(page.url()), 'a criação com data passada não deveria sair do formulário')
  return 'criação rejeitada com mensagem de erro de data'
})

passo(4, 'Publicar E1: aparece nos dois canais com availableSeats 2 e priceCents 10000', async () => {
  const { page } = ctx.orgA
  await page.goto(`/gestao/eventos/${ctx.E1}`)
  await page.getByRole('button', { name: 'Publicar' }).click()
  await page.getByTestId('event-status').filter({ hasText: 'Publicado' }).waitFor()
  const anon = await sessao()
  const texto = await listaDaVitrine(anon.page)
  await anon.context.close()
  assert(texto.includes(ctx.nomeE1), 'E1 não apareceu na vitrine')
  const e = (await apiEventos()).find((x) => x.id === ctx.E1)
  assert(e, 'E1 não apareceu na API')
  eq([e.availableSeats, e.priceCents], [2, 10000], 'E1 na API')
  return 'vitrine e API mostram E1 (2 vagas, 10000 centavos)'
})

passo(5, 'Participante novo compra pela vitrine (0001): pendente e depois confirmado em até 5 s', async () => {
  ctx.part = await sessao()
  const email = `${unico('part').replace(/\s/g, '.')}@catraca.local`
  const p = ctx.part.page
  await p.goto('/cadastro')
  await p.getByLabel('Nome').fill('Participante Roteiro')
  await p.getByLabel('E-mail').fill(email)
  await p.getByLabel('Senha').fill(SENHA)
  await p.getByRole('button', { name: 'Cadastrar' }).click()
  await p.getByTestId('user-info').waitFor()
  const t0 = Date.now()
  await comprarNaVitrine(p, ctx.E1, '0001')
  let lista = await meusIngressos(p)
  eq(lista.length, 1, 'ingressos do participante')
  assert(lista[0].texto.includes(ctx.nomeE1), 'o evento não aparece em "Meus ingressos"')
  ctx.C1 = lista[0].code
  eq(lista[0].status, 'pendente', 'status inicial')
  const dt = await ate(Math.max(1000, 5500 - (Date.now() - t0)), 'C1 confirmado', async () => (await meusIngressos(p))[0].status === 'confirmado', 250)
  return `C1=${ctx.C1}: pendente e depois confirmado (${((Date.now() - t0) / 1000).toFixed(1)} s desde a compra; +${dt} ms de espera)`
})

passo(6, 'Compra pela API (0004): 202 pending e vagas 0', async () => {
  const r = await apiComprar(ctx.E1, '0004')
  eq(r.status, 202, 'status da compra')
  eq(r.body.status, 'pending', 'status do ingresso')
  ctx.T2 = r.body.ticketId
  ctx.C2 = r.body.code
  ctx.t2 = Date.now()
  eq(await vagasApi(ctx.E1), 0, 'vagas na listagem')
  return `T2=${ctx.T2} C2=${ctx.C2}, 202 pending, 0 vagas`
})

passo(7, 'Antes de 30 s: compra pela API é 409 sold_out e a vitrine mostra "Ingressos esgotados"', async () => {
  assert(Date.now() - ctx.t2 < 30_000, 'passou de 30 s desde T2 antes de testar')
  const r = await apiComprar(ctx.E1, '0001')
  eq([r.status, r.body.error], [409, 'sold_out'], 'compra com E1 esgotado')
  const p = ctx.part.page
  await p.goto(`/eventos/${ctx.E1}`)
  await p.getByText('Ingressos esgotados').first().waitFor()
  return '409 sold_out e "Ingressos esgotados" na vitrine'
})

passo(8, 'Após 45 s: T2 declined, E1 com 1 vaga; nova compra T3 (0001) confirma em até 5 s', async () => {
  await sleep(Math.max(0, 45_000 - (Date.now() - ctx.t2)))
  const t = await apiIngresso(ctx.T2)
  eq(t.body.status, 'declined', 'status de T2')
  eq(await vagasApi(ctx.E1), 1, 'vagas')
  const r = await apiComprar(ctx.E1, '0001')
  eq(r.status, 202, 'compra de T3')
  ctx.T3 = r.body.ticketId
  const dt = await ate(5500, 'T3 confirmado', async () => (await apiIngresso(ctx.T3)).body.status === 'confirmed', 250)
  return `T2 declined, 1 vaga; T3 confirmado em ${dt} ms`
})

passo(9, 'Reduzir lotação para 1 é rejeitado; lotação 3 e preço 150; T4 confirma; painel 3/0/0/0/R$ 350/0', async () => {
  const { page } = ctx.orgA
  await page.goto(`/gestao/eventos/${ctx.E1}/editar`)
  await page.getByLabel('Lotação').fill('1')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByText(/lotação não pode ser menor/i).waitFor()
  await page.getByLabel('Lotação').fill('3')
  await page.getByLabel('Preço (R$)').fill('150')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForURL(new RegExp(`/gestao/eventos/${ctx.E1}$`))
  const r = await apiComprar(ctx.E1, '0001')
  eq(r.status, 202, 'compra de T4')
  await ate(6000, 'T4 confirmado', async () => (await apiIngresso(r.body.ticketId)).body.status === 'confirmed', 250)
  const p = await painel(page, ctx.E1)
  eq(p, { confirmados: '3', pendentes: '0', checkins: '0', vagas: '0', receita: brl('350'), estornados: '0' }, 'painel')
  return `painel ${JSON.stringify(p)}`
})

passo(10, 'Check-in C1, C1, C2, ZZZZZZZZ; painel com 1 check-in', async () => {
  const { page } = ctx.orgA
  await page.goto(`/gestao/eventos/${ctx.E1}`)
  const msgs = []
  for (const c of [ctx.C1, ctx.C1, ctx.C2, 'ZZZZZZZZ']) msgs.push(await checkIn(page, c))
  eq(msgs, ['Entrada liberada', 'Ingresso já utilizado', 'Ingresso não confirmado', 'Ingresso inválido para este evento'], 'mensagens do check-in')
  ctx.urlE1 = `${BASE}/gestao/eventos/${ctx.E1}`
  const p = await painel(page, ctx.E1)
  eq(p.checkins, '1', 'check-ins')
  eq(p.confirmados, '3', 'confirmados')
  return `${msgs.join(' | ')}; painel ${JSON.stringify(p)}`
})

passo(11, 'B não vê E1; B cria E2 e compra pela API (C3); participante e visitante sem acesso; A obtém "inválido" com C3', async () => {
  const b = await sessaoComo(B)
  await b.page.goto('/gestao')
  const lista = await b.page.locator('body').innerText()
  assert(!lista.includes(ctx.nomeE1), 'E1 apareceu na lista de gestão de B')
  const res = await b.page.goto(ctx.urlE1)
  eq(res.status(), 404, 'B na URL de E1')
  const corpo = await b.page.locator('body').innerText()
  assert(!corpo.includes(ctx.nomeE1) && (await b.page.getByTestId('dashboard').count()) === 0, 'a URL de E1 revelou dados para B')
  const E2 = await criarEvento(b.page, unico('E2 Roteiro'), { capacity: 1, price: '20' })
  const r = await apiComprar(E2, '0001')
  eq(r.status, 202, 'compra de C3')
  ctx.C3 = r.body.code
  await b.context.close()

  const pt = await sessaoComo(PARTICIPANTE)
  await pt.page.goto(ctx.urlE1)
  assert(/\/acesso-negado/.test(pt.page.url()), `participante não foi barrado: ${pt.page.url()}`)
  await pt.context.close()
  const anon = await sessao()
  await anon.page.goto(ctx.urlE1)
  assert(/\/entrar/.test(anon.page.url()), `visitante não foi levado ao login: ${anon.page.url()}`)
  await anon.context.close()

  await ctx.orgA.page.goto(`/gestao/eventos/${ctx.E1}`)
  eq(await checkIn(ctx.orgA.page, ctx.C3), 'Ingresso inválido para este evento', 'C3 em E1')
  return `B: 404 sem dados; E2 criado, C3=${ctx.C3}; participante e visitante barrados; C3 inválido em E1`
})

passo(12, 'E3 (5 vagas, R$ 50): T5 (0003), T6 (0001) confirma, cancelar E3 antes de 30 s da compra de T5', async () => {
  ctx.nomeE3 = unico('E3 Roteiro')
  ctx.E3 = await criarEvento(ctx.orgA.page, ctx.nomeE3, { capacity: 5, price: '50' })
  const r5 = await apiComprar(ctx.E3, '0003')
  ctx.t5 = Date.now()
  ctx.T5 = r5.body.ticketId
  const r6 = await apiComprar(ctx.E3, '0001')
  ctx.T6 = r6.body.ticketId
  ctx.C6 = r6.body.code
  await ate(6000, 'T6 confirmado', async () => (await apiIngresso(ctx.T6)).body.status === 'confirmed', 250)
  await ctx.orgA.page.goto(`/gestao/eventos/${ctx.E3}`)
  ctx.orgA.page.once('dialog', (d) => d.accept())
  await ctx.orgA.page.getByRole('button', { name: 'Cancelar evento' }).click()
  ctx.tCancelamento = Date.now()
  await ctx.orgA.page.getByTestId('event-status').filter({ hasText: 'Cancelado' }).waitFor()
  const dt = ctx.tCancelamento - ctx.t5
  assert(dt < 30_000, `cancelamento ocorreu ${dt} ms depois da compra de T5 (limite 30 s)`)
  return `T5=${ctx.T5}, T6=${ctx.T6} C6=${ctx.C6}; cancelado ${(dt / 1000).toFixed(1)} s após T5`
})

passo(13, 'E3 some das vitrines, compra 404 event_not_available, edição bloqueada, T6 refunded e T5 cancelled em até 10 s', async () => {
  const anon = await sessao()
  const texto = await listaDaVitrine(anon.page)
  await anon.context.close()
  assert(!texto.includes(ctx.nomeE3), 'E3 cancelado ainda na vitrine')
  assert(!(await apiEventos()).some((e) => e.id === ctx.E3), 'E3 cancelado ainda na API')
  const r = await apiComprar(ctx.E3, '0001')
  eq([r.status, r.body.error], [404, 'event_not_available'], 'compra em E3 cancelado')
  const ed = await ctx.orgA.page.goto(`/gestao/eventos/${ctx.E3}/editar`)
  eq(ed.status(), 404, 'edição de E3 cancelado')
  const dt = await ate(Math.max(500, 10_000 - (Date.now() - ctx.tCancelamento)), 'T6 refunded e T5 cancelled', async () => (await apiIngresso(ctx.T6)).body.status === 'refunded' && (await apiIngresso(ctx.T5)).body.status === 'cancelled', 250)
  return `fora dos canais, 404 event_not_available, edição 404; T6 refunded e T5 cancelled ${((Date.now() - ctx.tCancelamento) / 1000).toFixed(1)} s após o cancelamento (+${dt} ms de espera)`
})

passo(14, 'Aos 45 s T5 segue cancelled; C6 não libera; gestão "Evento cancelado"; painel 0/0/0/0/R$ 0/1', async () => {
  await sleep(Math.max(0, 45_000 - (Date.now() - ctx.t5)))
  eq((await apiIngresso(ctx.T5)).body.status, 'cancelled', 'T5 aos 45 s')
  eq((await apiIngresso(ctx.T6)).body.status, 'refunded', 'T6 aos 45 s')
  const { page } = ctx.orgA
  await page.goto(`/gestao/eventos/${ctx.E3}`)
  eq((await page.getByTestId('checkin-cancelled').innerText()).trim(), 'Evento cancelado', 'mensagem da gestão')
  eq(await page.getByLabel('Código do ingresso').count(), 0, 'campo de check-in em evento cancelado')
  eq((await apiIngresso(ctx.T6)).body.checkedIn, false, 'C6 não registrou entrada')
  const p = await painel(page, ctx.E3)
  eq(p, { confirmados: '0', pendentes: '0', checkins: '0', vagas: '0', receita: brl('0'), estornados: '1' }, 'painel de E3')
  return `painel ${JSON.stringify(p)}`
})

async function bateria(rotulo) {
  const id = await criarEvento(ctx.orgA.page, unico(`${rotulo} Roteiro`), { capacity: 5, price: '10' })
  const r = await runLoad({ base: BASE, key: KEY, event: id, n: 30, card: CARTAO('0001'), expectOk: 5, expectConflict: 25 })
  eq(r.byStatus, { 202: 5, 409: 25 }, `${rotulo}: respostas`)
  assert(r.ok, `${rotulo}: bateria não ok`)
  const dt = await ate(10_000, `${rotulo}: painel com 5 confirmados e 0 vagas`, async () => {
    const p = await painel(ctx.orgA.page, id)
    return p.confirmados === '5' && p.vagas === '0'
  })
  return `${rotulo}: 5x202 e 25x409; painel 5/0 em ${dt} ms`
}
passo(15, 'Duas baterias de 30 compras simultâneas (E4 e E5)', async () => {
  const a = await bateria('E4')
  const b = await bateria('E5')
  return `${a}; ${b}`
})

passo(16, 'Erros da API: 401 (sem chave e chave inválida), 422 e 404', async () => {
  const rotas = [
    ['GET', '/events'],
    ['POST', `/events/${ctx.E1}/purchases`, { buyerEmail: 'x@example.com', cardNumber: CARTAO('0001') }],
    ['GET', `/tickets/${ctx.T2}`],
  ]
  for (const [m, path, body] of rotas) {
    for (const key of [null, 'chave-invalida']) {
      const r = await api(m, path, { key, body })
      eq([r.status, r.body?.error], [401, 'unauthorized'], `${m} ${path} com chave ${key === null ? 'ausente' : 'inválida'}`)
    }
  }
  const e422 = await api('POST', `/events/${ctx.E1}/purchases`, { body: { buyerEmail: 'x@example.com', cardNumber: '123' } })
  eq([e422.status, e422.body?.error], [422, 'invalid_request'], 'cartão 123')
  const e404 = await api('GET', '/tickets/id-inexistente')
  eq([e404.status, e404.body?.error], [404, 'ticket_not_found'], 'ingresso inexistente')
  return '401 em 3 rotas (ausente e inválida), 422 invalid_request, 404 ticket_not_found'
})

passo(17, 'Gates passam; derrubada libera portas e containers; nova subida e seed válidas', async () => {
  for (const s of ['orgA', 'part']) await ctx[s]?.context.close().catch(() => {})
  let gates = 'gates pulados (--skip-gates)'
  if (!SKIP_GATES) {
    assert(run('npm', ['run', 'gates']) === 0, 'npm run gates falhou')
    gates = 'gates com código 0'
  }
  assert(run('npm', ['run', 'down']) === 0, 'npm run down falhou')
  for (const port of [WEB_PORT, E2E_PORT, DB_PORT]) assert(!(await portOpen(port)), `a porta ${port} ainda responde após o down`)
  const ps = spawnSync('docker', ['compose', 'ps', '-q'], { cwd: ROOT, encoding: 'utf8' })
  eq([ps.status, ps.stdout.trim()], [0, ''], 'containers do projeto em execução')
  assert(run('npm', ['run', 'up']) === 0, 'npm run up (segunda subida) falhou')
  const h = await fetch(`${BASE}/api/health`).then((r) => r.json())
  eq([h.status, h.db, h.worker], ['ok', 'ok', 'ok'], 'saúde após nova subida')
  for (const email of [A, B, PARTICIPANTE]) {
    const s = await sessaoComo(email)
    await s.context.close()
  }
  return `${gates}; portas ${WEB_PORT}/${E2E_PORT}/${DB_PORT} livres e sem containers após o down; nova subida saudável; logins A, B e participante`
})

passo(18, 'Artefatos: PRD, contratos, relatórios, tracking, AGENTS.md e PRs (check-artifacts)', async () => {
  // Por padrão exige tudo (--strict): F01 a F07 concluídas, com os relatórios mais recentes. --relaxed aceita a F07 ainda em avaliação.
  const r = spawnSync(process.execPath, ['scripts/check-artifacts.mjs', ...(RELAXED ? [] : ['--strict'])], { cwd: ROOT, encoding: 'utf8' })
  process.stdout.write(r.stdout)
  process.stderr.write(r.stderr)
  assert(r.status === 0, 'check-artifacts falhou')
  if (RELAXED) console.log('  AVISO: modo relaxado, o tracking da F07 não foi exigido (sem --strict)')
  return `check-artifacts${RELAXED ? '' : ' --strict'} com código 0`
})

// ---- Execução -------------------------------------------------------------------------------------------------
async function main() {
  console.log(`Roteiro oficial contra ${BASE} (API ${BASE}/api/partner)\n`)
  const resultados = []
  let falhou = false
  for (const p of passos) {
    const t0 = Date.now()
    process.stdout.write(`[passo ${p.n}] ${p.titulo}\n`)
    try {
      const evidencia = await p.fn()
      resultados.push({ n: p.n, ok: true, evidencia })
      console.log(`  OK (${((Date.now() - t0) / 1000).toFixed(1)} s): ${evidencia}`)
    } catch (e) {
      resultados.push({ n: p.n, ok: false, evidencia: e.message })
      console.log(`  FALHOU: ${e.message}`)
      falhou = true
      break
    }
  }
  await browser?.close().catch(() => {})
  console.log('\n=== Resumo do roteiro oficial ===')
  for (const r of resultados) console.log(`  passo ${String(r.n).padStart(2)}  ${r.ok ? 'OK    ' : 'FALHOU'}`)
  const completo = !falhou && resultados.length === passos.length
  if (!completo) console.log('\nROTEIRO: FALHOU')
  else if (RELAXED) console.log('\nAVISO: modo relaxado, o roteiro NÃO vale como aceite final.\nROTEIRO: OK (18/18, modo relaxado: tracking da F07 não exigido)')
  else console.log('\nROTEIRO: OK (18/18)')
  process.exit(falhou ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
