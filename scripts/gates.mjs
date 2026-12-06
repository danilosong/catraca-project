// npm run gates — lint → typecheck → banco → migrate/seed → vitest → build → playwright.
// Para no primeiro erro (código ≠ 0). Não derruba ambiente que já estava ativo (npm run up).
import { spawnSync } from 'node:child_process'
import { ROOT, WEB_PORT, childEnv, portOpen, readPid, pidAlive, run } from './lib.mjs'

const GATES_DIST = '.next-gates'
const results = []
let dbStartedByGates = false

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
    await step('typecheck', () => run('npm', ['run', '--silent', 'typecheck']))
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
    await step('playwright (E2E)', () => run('npx', ['playwright', 'test'], { env }))
  } catch (e) {
    exitCode = e.exitCode ?? 1
  }
  summary()
  await teardown(appWasUp)
  console.log(exitCode === 0 ? '\nGATES: OK' : '\nGATES: FALHOU')
  process.exit(exitCode)
}

main()
