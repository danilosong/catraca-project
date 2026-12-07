// npm run up — sobe o ambiente local completo (D2). Idempotente.
import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  assertNodeVersion,
  DB_PORT, LOG_FILE, PID_FILE, ROOT, RUN_DIR, WEB_PORT, WORKER_LOG_FILE, WORKER_PID_FILE, WORKER_SCRIPT,
  childEnv, healthBody, healthOk, workerHealthy, isProjectProcess, pidAlive, pidsListeningOn, portOpen, readPid, run, runOrDie, sleep,
} from './lib.mjs'

assertNodeVersion()

function printInfo() {
  console.log(`
Catraca no ar.
  Web:     http://localhost:${WEB_PORT}
  API:     http://localhost:${WEB_PORT}/api
  Saúde:   http://localhost:${WEB_PORT}/api/health
  Banco:   localhost:${DB_PORT} (postgres: catraca/catraca)

Credenciais de seed (senha: catraca123)
  Organizador A: organizador.a@catraca.local
  Organizador B: organizador.b@catraca.local
  Participante:  participante@catraca.local
Chave de parceiro de teste: catraca-partner-test-key
`)
}

function newestMtime(path) {
  if (!existsSync(path)) return 0
  const st = statSync(path)
  if (!st.isDirectory()) return st.mtimeMs
  let max = st.mtimeMs
  for (const name of readdirSync(path)) {
    if (name === 'generated' || name === 'node_modules') continue
    max = Math.max(max, newestMtime(join(path, name)))
  }
  return max
}

function buildIsFresh() {
  const buildId = join(ROOT, '.next', 'BUILD_ID')
  if (!existsSync(buildId)) return false
  const built = statSync(buildId).mtimeMs
  const envFiles = readdirSync(ROOT).filter((n) => n === '.env' || n.startsWith('.env.'))
  const inputs = ['app', 'src', 'prisma', 'public', 'proxy.ts', 'middleware.ts', 'package.json', 'package-lock.json', 'tsconfig.json', 'next.config.ts', 'next.config.js', 'next.config.mjs', ...envFiles]
  return inputs.every((p) => newestMtime(join(ROOT, p)) <= built)
}

/** Inicia o worker do gateway (PID em .run/worker.pid) se ainda não houver um do projeto em execução. */
function ensureWorker() {
  const wpid = readPid(WORKER_PID_FILE)
  if (wpid && pidAlive(wpid) && isProjectProcess(wpid)) return
  mkdirSync(RUN_DIR, { recursive: true })
  const out = openSync(WORKER_LOG_FILE, 'a')
  const child = spawn(process.execPath, [WORKER_SCRIPT], { cwd: ROOT, env: childEnv(), detached: true, stdio: ['ignore', out, out] })
  child.unref()
  closeSync(out)
  writeFileSync(WORKER_PID_FILE, String(child.pid))
  console.log(`Worker do gateway iniciado (PID ${child.pid}).`)
}

async function waitWorker() {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (await workerHealthy()) return
    await sleep(500)
  }
  console.error(`[erro] O worker do gateway não enviou heartbeat em 30 s. Veja ${WORKER_LOG_FILE}`)
  process.exit(1)
}

async function main() {
  // Já rodando e saudável: migra (idempotente) e garante o worker. Se o health não traz o campo `worker`
  // (build de antes da F03), cai no caminho completo: migração, seed, rebuild e restart da web.
  const pid = readPid()
  if (pid && pidAlive(pid) && (await healthOk())) {
    if ('worker' in ((await healthBody()) ?? {})) {
      runOrDie('docker', ['compose', 'up', '-d', '--wait', 'db'])
      runOrDie('npx', ['prisma', 'migrate', 'deploy'])
      ensureWorker()
      await waitWorker()
      console.log('Ambiente já está em execução e saudável (nada a fazer).')
      printInfo()
      return
    }
    console.log('O build em execução é anterior ao worker do gateway; refazendo build e reiniciando a web.')
  }

  if (!existsSync(join(ROOT, 'node_modules'))) runOrDie('npm', ['ci'])

  // Porta web: precisa estar livre (ou ocupada por um processo nosso, que será reiniciado).
  if (await portOpen(WEB_PORT)) {
    const owners = pidsListeningOn(WEB_PORT)
    const ours = owners.length > 0 && owners.every(isProjectProcess)
    if (!ours && !(pid && owners.includes(pid))) {
      console.error(`[erro] A porta ${WEB_PORT} já está em uso por outro processo${owners.length ? ` (PID ${owners.join(', ')})` : ''}.`)
      console.error('Libere a porta ou defina outra, ex.: WEB_PORT=3001 npm run up')
      process.exit(1)
    }
    console.log(`Processo anterior do projeto na porta ${WEB_PORT}; reiniciando via "npm run down" parcial...`)
    for (const p of owners) {
      try { process.kill(-p, 'SIGTERM') } catch { try { process.kill(p, 'SIGTERM') } catch {} }
    }
    await sleep(1500)
    if (await portOpen(WEB_PORT)) {
      console.error(`[erro] Não foi possível liberar a porta ${WEB_PORT}. Execute "npm run down".`)
      process.exit(1)
    }
  }

  runOrDie('docker', ['compose', 'up', '-d', '--wait', 'db'])
  runOrDie('npx', ['prisma', 'generate'])
  runOrDie('npx', ['prisma', 'migrate', 'deploy'])
  runOrDie('npx', ['prisma', 'db', 'seed'])

  // Worker do gateway (F03): PID em .run/worker.pid; encerrado por scripts/down.mjs.
  ensureWorker()

  if (buildIsFresh()) {
    console.log('Build existente está atualizado; pulando "next build".')
  } else {
    runOrDie('npx', ['next', 'build'])
  }

  mkdirSync(RUN_DIR, { recursive: true })
  const out = openSync(LOG_FILE, 'a')
  const child = spawn(process.execPath, [join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(WEB_PORT)], {
    cwd: ROOT,
    env: { ...childEnv(), NODE_ENV: 'production' },
    detached: true,
    stdio: ['ignore', out, out],
  })
  child.unref()
  closeSync(out)
  writeFileSync(PID_FILE, String(child.pid))

  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    if (await healthOk()) {
      await waitWorker()
      printInfo()
      return
    }
    if (!pidAlive(child.pid)) {
      console.error(`[erro] O servidor web encerrou durante a subida. Veja ${LOG_FILE}`)
      process.exit(1)
    }
    await sleep(1000)
  }
  console.error(`[erro] /api/health não respondeu 200 em 120 s. Veja ${LOG_FILE}`)
  process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
