// npm run gates — lint → typecheck → banco → migrate/seed → vitest → build → playwright.
// Para no primeiro erro (código ≠ 0). Não derruba ambiente que já estava ativo (npm run up).
import { spawn, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { E2E_PORT, ROOT, assertNodeVersion, WEB_PORT, WORKER_SCRIPT, childEnv, portOpen, readPid, pidAlive, run, sleep } from './lib.mjs'

assertNodeVersion()

const GATES_DIST = '.next-gates'
const results = []
let dbStartedByGates = false
let gatesWorker = null

/** Worker do gateway próprio dos gates (os E2E de status confirmado dependem dele); encerrado no fim. */
function startWorker() {
  gatesWorker = spawn(process.execPath, [WORKER_SCRIPT], { cwd: ROOT, env: childEnv(), stdio: ['ignore', 'inherit', 'inherit'] })
  gatesWorker.on('error', (e) => console.error('[erro] worker dos gates:', e.message))
}

async function stopWorker() {
  const w = gatesWorker
  gatesWorker = null
  if (!w || w.exitCode !== null || w.signalCode !== null) return
  w.kill('SIGTERM')
  for (let i = 0; i < 20 && w.exitCode === null && w.signalCode === null; i++) await sleep(200)
  if (w.exitCode === null && w.signalCode === null) w.kill('SIGKILL')
}

function composeDbRunning() {
  const r = spawnSync('docker', ['compose', 'ps', '--status', 'running', '--services'], { cwd: ROOT, encoding: 'utf8' })
  return r.status === 0 && r.stdout.split('\n').map((s) => s.trim()).includes('db')
}

async function step(name, fn) {
  const t0 = Date.now()
  console.log(`\n=== ${name} ===`)
  let code
  try {
    code = await fn()
  } catch (e) {
    console.error(e)
    code = 1
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1)
  results.push({ name, ok: code === 0, secs })
  if (code !== 0) throw Object.assign(new Error(`${name} falhou`), { exitCode: code || 1 })
}

function summary() {
  console.log('\n=== Resumo dos gates ===')
  for (const r of results) console.log(`  ${r.ok ? 'OK    ' : 'FALHOU'}  ${r.name.padEnd(28)} ${r.secs}s`)
}

async function teardown(appWasUp) {
  if (!dbStartedByGates) return
  if (appWasUp) return
  console.log('\nDerrubando o banco iniciado pelos gates...')
  run('docker', ['compose', 'down', '--remove-orphans'])
}

async function main() {
  const pid = readPid()
  const appWasUp = (pid && pidAlive(pid)) || (await portOpen(WEB_PORT))
  const env = { ...childEnv(), NEXT_DIST_DIR: GATES_DIST }
  let exitCode = 0
  try {
    await step('lint', () => run('npm', ['run', '--silent', 'lint']))
    await step('typecheck', () => {
      // Tipos de rotas gerados por builds anteriores podem referenciar páginas removidas.
      for (const d of [`${GATES_DIST}/types`, `${GATES_DIST}/dev/types`, '.next/types', '.next/dev/types'])
        rmSync(`${ROOT}/${d}`, { recursive: true, force: true })
      return run('npm', ['run', '--silent', 'typecheck'])
    })
    await step('banco (docker compose)', () => {
      const wasRunning = composeDbRunning()
      const code = run('docker', ['compose', 'up', '-d', '--wait', 'db'])
      if (code === 0 && !wasRunning) dbStartedByGates = true
      return code
    })
    await step('migrate + seed (public)', () => {
      const c = run('npx', ['prisma', 'migrate', 'deploy'])
      return c !== 0 ? c : run('npx', ['prisma', 'db', 'seed'])
    })
    await step('vitest (unit + integração)', () => run('npx', ['vitest', 'run']))
    await step('next build', () => run('npx', ['next', 'build'], { env }))
    await step('playwright browsers', () => {
      const code = run('npx', ['playwright', 'install', 'chromium'])
      if (code !== 0) console.error('[erro] Falha ao instalar o Chromium do Playwright. Rode manualmente: npx playwright install chromium (sem --with-deps; se faltarem bibliotecas do sistema, instale-as com o gerenciador de pacotes).')
      return code
    })
    await step('playwright (E2E)', async () => {
      if (await portOpen(E2E_PORT)) {
        console.error(`[erro] A porta E2E ${E2E_PORT} já está em uso. Libere-a ou defina outra, ex.: E2E_PORT=3101 npm run gates`)
        return 1
      }
      startWorker()
      return run('npx', ['playwright', 'test'], { env })
    })
  } catch (e) {
    exitCode = e.exitCode ?? 1
  }
  await stopWorker()
  summary()
  await teardown(appWasUp)
  console.log(exitCode === 0 ? '\nGATES: OK' : '\nGATES: FALHOU')
  process.exit(exitCode)
}

main()
