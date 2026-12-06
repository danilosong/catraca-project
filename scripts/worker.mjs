// npm run worker — worker do gateway de pagamentos simulado (D3). Iniciado por `npm run up`, encerrado por `npm run down`.
import 'dotenv/config'
import pg from 'pg'
import { beat, processDueJobs } from './worker-core.mjs'

const POLL_MS = 250
const HEARTBEAT_MS = 1000

const port = process.env.DB_PORT || 5432
const url = new URL(process.env.DATABASE_URL || `postgresql://catraca:catraca@localhost:${port}/catraca`)
const schema = url.searchParams.get('schema')
url.searchParams.delete('schema')
const pool = new pg.Pool({
  connectionString: url.toString(),
  max: 3,
  ...(schema && /^[A-Za-z0-9_]+$/.test(schema) ? { options: `-c search_path=${schema}` } : {}),
})
pool.on('error', (e) => console.error('[worker] erro no pool:', e.message))

let stopping = false
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { stopping = true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  console.log(`[worker] iniciado (pid ${process.pid})`)
  let lastBeat = 0
  while (!stopping) {
    try {
      if (Date.now() - lastBeat >= HEARTBEAT_MS) {
        await beat(pool)
        lastBeat = Date.now()
      }
      const jobs = await processDueJobs(pool)
      for (const j of jobs) console.log(`[worker] ingresso ${j.ticketId}: ${j.outcome}${j.applied ? '' : ' (ignorado: não estava pendente)'}`)
    } catch (e) {
      console.error('[worker] erro:', e.message)
      await sleep(1000)
    }
    await sleep(POLL_MS)
  }
  await pool.end().catch(() => {})
  console.log('[worker] encerrado')
}

main()
