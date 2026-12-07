// npm run worker — worker do gateway de pagamentos simulado (D3). Iniciado por `npm run up`, encerrado por `npm run down`.
import 'dotenv/config'
import pg from 'pg'
import { beat, processDueJobs, workerPoolConfig } from './worker-core.mjs'

const POLL_MS = 100
const HEARTBEAT_MS = 1000

const port = process.env.DB_PORT || 5432
const pool = new pg.Pool(workerPoolConfig(process.env.DATABASE_URL || `postgresql://catraca:catraca@localhost:${port}/catraca`))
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
      for (const j of jobs) {
        if (j.failed) console.error(`[worker] ingresso ${j.ticketId}: falha ${j.uncertain ? 'incerta' : 'definitiva'} (${j.error})${j.gaveUp ? `; tentativas esgotadas, job em ${j.jobState}` : '; nova tentativa em breve'}`)
        else if (j.retryLater) console.warn(`[worker] ingresso ${j.ticketId}: reconciliação sem resposta conclusiva; ingresso segue pendente, nova consulta em breve`)
        else if (j.phase === 'exhausted' || j.phase === 'reconcile') console.log(`[worker] ingresso ${j.ticketId}: ${j.phase === 'exhausted' ? 'tentativas esgotadas' : 'reconciliado'}${j.applied ? ` (${j.declineReason ?? 'aprovado'})` : ' (ignorado: não estava pendente)'}`)
        else console.log(`[worker] ingresso ${j.ticketId}: ${j.outcome}${j.applied ? '' : ' (ignorado: não estava pendente)'}`)
      }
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
