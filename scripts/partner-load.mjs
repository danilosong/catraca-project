// Carga na API de parceiros: dispara N compras simultâneas no mesmo evento e confere a contagem por status HTTP.
// Uso: node scripts/partner-load.mjs --event <id> [--n 30] [--card 4000000000000001] [--expect-ok 5] [--expect-conflict 25]
//        [--base http://localhost:3000] [--key catraca-partner-test-key]
// Saída: JSON com a contagem por status e os ticketIds aceitos. Código ≠ 0 se a contagem não for a esperada.
import { pathToFileURL } from 'node:url'

export function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i]
  }
  return out
}

export async function runLoad({ base, key, event, n, card, expectOk, expectConflict }) {
  const url = `${base}/api/partner/events/${encodeURIComponent(event)}/purchases`
  const one = async (i) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ buyerEmail: `carga${i}@example.com`, cardNumber: card }),
    })
    return { status: res.status, body: await res.json().catch(() => null) }
  }
  const results = await Promise.all(Array.from({ length: n }, (_, i) => one(i)))
  const byStatus = {}
  for (const r of results) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1
  const accepted = results.filter((r) => r.status === 202).map((r) => r.body?.ticketId)
  const acceptedOk = accepted.every((id) => typeof id === 'string' && id.length > 0)
  const soldOutOk = results.filter((r) => r.status === 409).every((r) => r.body?.error === 'sold_out')
  const onlyKnown = results.every((r) => r.status === 202 || r.status === 409)
  const ok =
    onlyKnown && acceptedOk && soldOutOk && (byStatus[202] ?? 0) === expectOk && (byStatus[409] ?? 0) === expectConflict
  return { byStatus, accepted, ok }
}

async function main() {
  const a = parseArgs(process.argv.slice(2))
  if (!a.event) {
    console.error('Uso: node scripts/partner-load.mjs --event <id> [--n 30] [--card 4000000000000001]')
    process.exit(2)
  }
  const base = a.base || `http://localhost:${process.env.WEB_PORT || 3000}`
  const result = await runLoad({
    base,
    key: a.key || process.env.PARTNER_API_KEY || 'catraca-partner-test-key',
    event: a.event,
    n: Number(a.n ?? 30),
    card: a.card || '4000000000000001',
    expectOk: Number(a['expect-ok'] ?? 5),
    expectConflict: Number(a['expect-conflict'] ?? 25),
  })
  console.log(JSON.stringify(result))
  if (!result.ok) {
    console.error(`Contagem inesperada: ${JSON.stringify(result.byStatus)}`)
    process.exit(1)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main()
