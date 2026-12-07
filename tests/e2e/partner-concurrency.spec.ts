import { execFileSync, spawn } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { CARTAO, PARTNER_KEY, apiIngresso, apiVagas, criarEvento, lerPainel, organizador, unico } from './partner-helpers'

// AC-05.3: duas rodadas de 30 compras simultâneas em evento novo de lotação 5 → 5×202 e 25×409 sold_out;
// em até 10 s os 5 aceitos estão confirmados e as vagas são zero, na API e no painel do evento (AC-07.4).
// Usa scripts/partner-load.mjs.
type Carga = { byStatus: Record<string, number>; accepted: string[]; ok: boolean; code: number | null }
function rodar(base: string, eventId: string, extra: string[] = []): Promise<Carga> {
  return new Promise((resolve, reject) => {
    const args = ['scripts/partner-load.mjs', '--event', eventId, '--n', '30', '--card', CARTAO('0001'), '--base', base, '--key', PARTNER_KEY, ...extra]
    const p = spawn(process.execPath, args)
    let out = ''
    let err = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (err += d))
    p.on('error', reject)
    p.on('close', (code) => {
      try {
        resolve({ ...JSON.parse(out.trim().split('\n').pop() ?? ''), code })
      } catch {
        reject(new Error(`partner-load.mjs saiu com código ${code}; stdout: ${out}; stderr: ${err}`))
      }
    })
  })
}

test('AC-05.3: duas rodadas de 30 compras simultâneas pela API', async ({ browser, request, baseURL }) => {
  test.setTimeout(120_000)
  const org = await organizador(browser)
  for (const rodada of [1, 2]) {
    const id = await criarEvento(org.page, unico(`Carga ${rodada}`), { capacity: '5' })
    const r = await rodar(baseURL!, id)
    expect(r.byStatus).toEqual({ 202: 5, 409: 25 })
    expect(r.code).toBe(0)
    expect(r.accepted).toHaveLength(5)
    const inicio = Date.now()
    await expect
      .poll(
        async () => {
          const st = await Promise.all(r.accepted.map(async (t) => (await apiIngresso(request, t)).body.status))
          return st.every((s) => s === 'confirmed')
        },
        { timeout: 10_000, intervals: [250] },
      )
      .toBe(true)
    expect(Date.now() - inicio).toBeLessThanOrEqual(10_500)
    expect(await apiVagas(request, id)).toBe(0)
    // AC-07.4: o painel da gestão mostra 5 confirmados e 0 vagas em até 10 s depois da rodada (prazo contado de `inicio`).
    await expect
      .poll(async () => {
        const p = await lerPainel(org.page, id)
        return { confirmados: p.confirmados, pendentes: p.pendentes, vagas: p.vagas }
      }, { timeout: Math.max(1_000, 10_000 - (Date.now() - inicio)), intervals: [500] })
      .toEqual({ confirmados: '5', pendentes: '0', vagas: '0' })
    expect(Date.now() - inicio).toBeLessThanOrEqual(11_000)
  }
  await org.context.close()
})

test('partner-load.mjs aceita só 202 (--expect-conflict 0) e só 409 em evento esgotado (--expect-ok 0)', async ({ browser, baseURL }) => {
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Carga extremos'), { capacity: '5' })
  const so202 = await rodar(baseURL!, id, ['--n', '5', '--expect-ok', '5', '--expect-conflict', '0'])
  expect(so202.code).toBe(0)
  expect(so202.byStatus).toEqual({ 202: 5 })
  const so409 = await rodar(baseURL!, id, ['--n', '4', '--expect-ok', '0', '--expect-conflict', '4'])
  expect(so409.code).toBe(0)
  expect(so409.byStatus).toEqual({ 409: 4 })
  expect(so409.ok).toBe(true)
  await org.context.close()
})

test('partner-load.mjs sai com código 1 e ok=false quando a contagem não é a esperada', async ({ browser, baseURL }) => {
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Carga falha'), { capacity: '5' })
  // Lotação 5 mas esperando 4×202: o script deve acusar divergência.
  let erro: { status: number | null; stdout: Buffer } | null = null
  try {
    execFileSync(process.execPath, ['scripts/partner-load.mjs', '--event', id, '--n', '10', '--expect-ok', '4', '--expect-conflict', '6', '--base', baseURL!, '--key', PARTNER_KEY], { stdio: 'pipe' })
  } catch (e) {
    erro = e as { status: number | null; stdout: Buffer }
  }
  expect(erro).not.toBeNull()
  expect(erro!.status).toBe(1)
  const saida = JSON.parse(erro!.stdout.toString().trim())
  expect(saida.ok).toBe(false)
  expect(saida.byStatus).toEqual({ 202: 5, 409: 5 })
  await org.context.close()
})
