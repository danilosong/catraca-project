// Utilitários compartilhados por up.mjs e down.mjs (apenas built-ins do Node).
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import net from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const RUN_DIR = join(ROOT, '.run')
export const PID_FILE = join(RUN_DIR, 'web.pid')
export const LOG_FILE = join(RUN_DIR, 'web.log')
export const WORKER_PID_FILE = join(RUN_DIR, 'worker.pid')
export const WORKER_LOG_FILE = join(RUN_DIR, 'worker.log')
export const WORKER_SCRIPT = join(ROOT, 'scripts', 'worker.mjs')

export const WEB_PORT = Number(process.env.WEB_PORT || 3000)
export const E2E_PORT = Number(process.env.E2E_PORT || 3100)
export const DB_PORT = Number(process.env.DB_PORT || 5432)
export const DATABASE_URL =
  process.env.DATABASE_URL || `postgresql://catraca:catraca@localhost:${DB_PORT}/catraca`

export const childEnv = () => ({
  ...process.env,
  WEB_PORT: String(WEB_PORT),
  DB_PORT: String(DB_PORT),
  E2E_PORT: String(E2E_PORT),
  DATABASE_URL,
})

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: childEnv(), ...opts })
  if (r.error) throw r.error
  return r.status ?? 1
}

export function runOrDie(cmd, args, opts) {
  const code = run(cmd, args, opts)
  if (code !== 0) {
    console.error(`\n[erro] "${cmd} ${args.join(' ')}" terminou com código ${code}`)
    process.exit(code)
  }
}

/** true se algo aceita conexão TCP na porta (localhost). */
export function portOpen(port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host: '127.0.0.1' })
    const done = (v) => {
      sock.destroy()
      resolve(v)
    }
    sock.setTimeout(timeoutMs)
    sock.once('connect', () => done(true))
    sock.once('timeout', () => done(false))
    sock.once('error', () => done(false))
  })
}

export function readPid(file = PID_FILE) {
  if (!existsSync(file)) return null
  const n = Number(readFileSync(file, 'utf8').trim())
  return Number.isInteger(n) && n > 0 ? n : null
}

export function pidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

/** PIDs escutando na porta (via lsof, ou ss como alternativa). Pode retornar [] se nenhum utilitário existir. */
export function pidsListeningOn(port) {
  const lsof = spawnSync('lsof', ['-t', `-iTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' })
  if (!lsof.error && lsof.stdout) {
    return lsof.stdout.split('\n').map(Number).filter((n) => n > 0)
  }
  const ss = spawnSync('ss', ['-ltnpH', `sport = :${port}`], { encoding: 'utf8' })
  if (!ss.error && ss.stdout) {
    return [...ss.stdout.matchAll(/pid=(\d+)/g)].map((m) => Number(m[1]))
  }
  return []
}

export function commandLine(pid) {
  const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
  return (r.stdout || '').trim()
}

/** O processo pertence a este projeto (cwd ou linha de comando referencia ROOT / next start)? */
export function isProjectProcess(pid) {
  const cmd = commandLine(pid)
  if (cmd.includes(ROOT + '/') || cmd.endsWith(ROOT) || cmd.includes(ROOT + ' ')) return true
  const cwd = spawnSync('readlink', [`/proc/${pid}/cwd`], { encoding: 'utf8' }).stdout?.trim()
  if (cwd && (cwd === ROOT || cwd.startsWith(ROOT + '/'))) return true
  const lsofCwd = spawnSync('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { encoding: 'utf8' }).stdout || ''
  return lsofCwd.split('\n').some((l) => l.startsWith('n') && (l.slice(1) === ROOT || l.slice(1).startsWith(ROOT + '/')))
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function healthOk(port = WEB_PORT) {
  try {
    const res = await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(3000) })
    return res.status === 200
  } catch {
    return false
  }
}

/** Corpo JSON de /api/health (ou null se indisponível). */
export async function healthBody(port = WEB_PORT) {
  try {
    const res = await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(3000) })
    return res.status === 200 ? await res.json() : null
  } catch {
    return null
  }
}

/** O worker do gateway está com heartbeat recente segundo /api/health? */
export async function workerHealthy(port = WEB_PORT) {
  return (await healthBody(port))?.worker === 'ok'
}

/**
 * Versões de Node aceitas (Vitest 5 exige ^22.12 || ^24 || >=26). Fonte única: NODE_RANGE e nodeVersionOk
 * derivam desta tabela, e o teste confere que o "engines" do package.json e do lockfile é igual a NODE_RANGE.
 * `orLater`: aceita também as majors seguintes (versões mais novas que a última LTS).
 */
export const NODE_SUPPORTED = [
  { major: 22, minor: 12 },
  { major: 24, minor: 0 },
  { major: 26, minor: 0, orLater: true },
]

export const NODE_RANGE = NODE_SUPPORTED.map(({ major, minor, orLater }) =>
  orLater ? `>=${major}.${minor}.0` : `^${major}.${minor}.0`,
).join(' || ')

export function nodeVersionOk(version = process.versions.node) {
  const [maj, min] = version.split('.').map(Number)
  return NODE_SUPPORTED.some(({ major, minor, orLater }) =>
    orLater ? maj > major || (maj === major && min >= minor) : maj === major && min >= minor,
  )
}

/** Encerra com mensagem clara se o Node não for suportado (ex.: Node 20, em que o Vitest dos gates não roda). */
export function assertNodeVersion() {
  if (nodeVersionOk()) return
  console.error(`Node.js ${process.versions.node} não é suportado. Use Node.js LTS 22.12+, 24 ou 26 ou mais recente (${NODE_RANGE}).`)
  process.exit(1)
}
