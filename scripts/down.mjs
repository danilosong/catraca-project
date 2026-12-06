// npm run down — derruba web e containers do projeto e libera as portas. Idempotente.
import { existsSync, unlinkSync } from 'node:fs'
import {
  DB_PORT, PID_FILE, WEB_PORT, WORKER_PID_FILE,
  isProjectProcess, pidAlive, pidsListeningOn, portOpen, readPid, run, sleep,
} from './lib.mjs'

function signal(pid, sig) {
  // Process group primeiro (o web foi iniciado destacado = líder de grupo), depois o PID.
  try { process.kill(-pid, sig); return } catch {}
  try { process.kill(pid, sig) } catch {}
}

async function terminate(pid) {
  if (!pidAlive(pid)) return
  signal(pid, 'SIGTERM')
  for (let i = 0; i < 20 && pidAlive(pid); i++) await sleep(250)
  if (pidAlive(pid)) {
    signal(pid, 'SIGKILL')
    await sleep(300)
  }
}

async function main() {
  const pid = readPid()
  if (pid) {
    if (pidAlive(pid) && !isProjectProcess(pid)) {
      console.warn(`[aviso] PID ${pid} de .run/web.pid não pertence ao projeto (PID reutilizado?); não será encerrado.`)
    } else {
      await terminate(pid)
    }
  }
  if (existsSync(PID_FILE)) unlinkSync(PID_FILE)

  // Worker do gateway: só encerra o PID registrado se for processo do projeto (PID reutilizado não é tocado).
  const wpid = readPid(WORKER_PID_FILE)
  if (wpid) {
    if (pidAlive(wpid) && !isProjectProcess(wpid)) {
      console.warn(`[aviso] PID ${wpid} de .run/worker.pid não pertence ao projeto (PID reutilizado?); não será encerrado.`)
    } else {
      await terminate(wpid)
    }
  }
  if (existsSync(WORKER_PID_FILE)) unlinkSync(WORKER_PID_FILE)

  // Fallback: qualquer processo do projeto ainda escutando na porta web.
  for (const p of pidsListeningOn(WEB_PORT)) {
    if (isProjectProcess(p)) await terminate(p)
    else console.warn(`[aviso] PID ${p} usa a porta ${WEB_PORT} mas não pertence ao projeto; não será encerrado.`)
  }

  const code = run('docker', ['compose', 'down', '--remove-orphans'])
  if (code !== 0) {
    console.error('[erro] docker compose down falhou')
    process.exit(code)
  }

  let failed = false
  for (const [name, port] of [['web', WEB_PORT], ['banco', DB_PORT]]) {
    let open = await portOpen(port)
    for (let i = 0; open && i < 10; i++) {
      await sleep(500)
      open = await portOpen(port)
    }
    if (open) {
      console.error(`[erro] A porta ${port} (${name}) ainda aceita conexões.`)
      failed = true
    }
  }
  if (failed) process.exit(1)
  console.log(`Ambiente derrubado. Portas ${WEB_PORT} e ${DB_PORT} livres.`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
