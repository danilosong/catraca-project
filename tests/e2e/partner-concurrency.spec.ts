import { execFileSync, spawn } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { CARTAO, PARTNER_KEY, apiIngresso, apiVagas, criarEvento, organizador, unico } from './partner-helpers'

// AC-05.3: duas rodadas de 30 compras simultâneas em evento novo de lotação 5 → 5×202 e 25×409 sold_out;
// em até 10 s os 5 aceitos estão confirmados e as vagas são zero. Usa scripts/partner-load.mjs.
function rodar(base: string, eventId: string): Promise<{ byStatus: Record<string, number>; accepted: string[]; ok: boolean; code: number | null }> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['scripts/partner-load.mjs', '--event', eventId, '--n', '30', '--card', CARTAO('0001'), '--base', base, '--key', PARTNER_KEY])
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.on('error', reject)
    p.on('close', (code) => resolve({ ...JSON.parse(out.trim().split('\n').pop() ?? '{}'), code }))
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
  }
  await org.context.close()
})

test('partner-load.mjs sai com código ≠ 0 quando a contagem não é a esperada', async ({ browser, baseURL }) => {
  const org = await organizador(browser)
  const id = await criarEvento(org.page, unico('Carga falha'), { capacity: '5' })
  // Lotação 5 mas esperando 4×202: o script deve acusar divergência.
  expect(() =>
    execFileSync(process.execPath, ['scripts/partner-load.mjs', '--event', id, '--n', '10', '--expect-ok', '4', '--expect-conflict', '6', '--base', baseURL!, '--key', PARTNER_KEY], { stdio: 'pipe' }),
  ).toThrow()
  await org.context.close()
})
