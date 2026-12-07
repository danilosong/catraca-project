// npm run check-artifacts — confere os artefatos da entrega (PRD seções 9 e 10, passo 18):
//   PRD (IDs de AC e CX, atribuição de contratos), contratos (cada critério mapeado), relatórios (formato, veredito e
//   integridade pelo histórico do git), tracking, AGENTS.md, README (itens exigidos e links) e PRs paralelos.
// Uso: node scripts/check-artifacts.mjs [--strict]
//   Por padrão aceita que `docs/tracking.md` mostre a F07 como `em avaliação` (ou `em implementação`) sem relatório,
//   porque a F07 só pode ser avaliada depois do código pronto. Com --strict, F01 a F07 precisam estar `concluída`,
//   cada uma com o relatório mais recente existente (use depois da avaliação da F07).
// Código ≠ 0 se algum item falhar. Roda na raiz do repositório, com o histórico git completo (não use clone raso).
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { maisRecente, precisaAprovacao, relatorioAprovado } from './artifacts-lib.mjs'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const STRICT = process.argv.includes('--strict')
const FEATURES = ['F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F07']
const STATUS = ['pendente', 'em implementação', 'em avaliação', 'concluída']

const falhas = []
const oks = []
const ok = (m) => oks.push(m)
const bad = (m) => falhas.push(m)
const check = (cond, okMsg, badMsg) => (cond ? ok(okMsg) : bad(badMsg))
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const exists = (p) => existsSync(join(ROOT, p))
const git = (...args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' })
const celulas = (linha) => linha.split('|').slice(1, -1).map((c) => c.trim())

// ---- PRD ------------------------------------------------------------------------------------------------------
const prd = read('docs/PRD_Catraca.md')
const secao4 = prd.slice(prd.indexOf('## 4.'), prd.indexOf('## 5.'))
const acs = [...secao4.matchAll(/^- \*\*(AC-(\d\d)\.\d+)/gm)].map((m) => ({ id: m[1], feature: `F${m[2]}` }))
check(new Set(acs.map((a) => a.id)).size === acs.length, `PRD: ${acs.length} IDs de AC únicos`, 'PRD: IDs de AC duplicados')
for (const f of FEATURES) check(acs.some((a) => a.feature === f), `PRD: ${f} tem critérios AC`, `PRD: ${f} sem critérios AC`)

const secao7 = prd.slice(prd.indexOf('## 7.'), prd.indexOf('## 8.'))
const cxs = secao7
  .split('\n')
  .filter((l) => /^\| CX-\d\d \|/.test(l))
  .map((l) => {
    const c = celulas(l)
    return { id: c[0], contrato: c[c.length - 1], arestas: c[1] }
  })
const cxEsperados = Array.from({ length: 19 }, (_, i) => `CX-${String(i + 1).padStart(2, '0')}`)
check(JSON.stringify(cxs.map((c) => c.id)) === JSON.stringify(cxEsperados), 'PRD: CX-01 a CX-19 presentes, sem repetição', `PRD: IDs CX inesperados: ${cxs.map((c) => c.id).join(', ')}`)
for (const c of cxs) {
  check(FEATURES.includes(c.contrato), `PRD: ${c.id} atribuído ao contrato ${c.contrato}`, `PRD: ${c.id} com contrato inválido "${c.contrato}"`)
  for (const f of c.arestas.match(/F\d\d/g) ?? []) check(FEATURES.includes(f), `PRD: ${c.id} referencia ${f}`, `PRD: ${c.id} referencia feature inexistente ${f}`)
}
const arestasGrafo = [...prd.slice(prd.indexOf('### Grafo'), prd.indexOf('## 4.')).matchAll(/\bF\d\d\b/g)].map((m) => m[0])
check(arestasGrafo.every((f) => FEATURES.includes(f)), 'PRD: grafo de dependências só cita F01 a F07', 'PRD: grafo cita feature inexistente')

// ---- Contratos ------------------------------------------------------------------------------------------------
for (const f of FEATURES) {
  const caminho = `docs/contracts/${f}.md`
  if (!exists(caminho)) {
    bad(`Contrato ${f}: ${caminho} não existe`)
    continue
  }
  const texto = read(caminho)
  const mapa = texto.slice(texto.indexOf('## Mapeamento'))
  check(texto.includes('## Mapeamento') && /\| V\d\d/.test(texto), `Contrato ${f}: verificações e mapeamento presentes`, `Contrato ${f}: sem verificações ou sem mapeamento`)
  const ids = [...acs.filter((a) => a.feature === f).map((a) => a.id), ...cxs.filter((c) => c.contrato === f).map((c) => c.id)]
  for (const id of ids) {
    const linha = mapa.split('\n').find((l) => l.startsWith('|') && l.includes(id))
    check(linha && /V\d\d/.test(linha), `Contrato ${f}: ${id} mapeado`, `Contrato ${f}: ${id} sem verificação no mapeamento`)
  }
}

// ---- Relatórios e tracking ------------------------------------------------------------------------------------
const relatorios = readdirSync(join(ROOT, 'docs/reports')).filter((n) => /^F\d\d-\d{8}-\d{4}-.+\.md$/.test(n))
for (const n of relatorios) {
  const p = `docs/reports/${n}`
  const t = read(p)
  for (const campo of ['Data', 'Commit', 'Ferramenta', 'Modelo']) check(new RegExp(`^- ${campo}[^:]*:`, 'm').test(t), `Relatório ${n}: campo ${campo}`, `Relatório ${n}: falta o campo ${campo}`)
  if (precisaAprovacao(relatorios, n)) check(relatorioAprovado(t), `Relatório ${n}: mais recente da feature, aprovado em todos os itens`, `Relatório ${n}: mais recente da feature sem "Veredito geral: APROVADO" ou com item REPROVADO`)
  const log = git('log', '--follow', '--format=%h', '--', p)
  const commits = log.stdout.split('\n').filter(Boolean)
  check(log.status === 0 && commits.length === 1, `Relatório ${n}: intacto (1 commit no histórico)`, `Relatório ${n}: histórico com ${commits.length} commits (esperado só o de criação)${log.status === 0 ? '' : ` [${log.stderr.trim()}]`}`)
}

const tracking = read('docs/tracking.md')
const linhasTracking = tracking.split('\n').filter((l) => /^\| F\d\d \|/.test(l)).map(celulas)
check(JSON.stringify(linhasTracking.map((l) => l[0])) === JSON.stringify(FEATURES), 'Tracking: F01 a F07 presentes', 'Tracking: linhas F01 a F07 ausentes ou fora de ordem')
for (const [id, , , change, status, rel] of linhasTracking) {
  const sem = (s) => s.replaceAll('`', '').trim()
  check(STATUS.includes(status), `Tracking ${id}: status "${status}" válido`, `Tracking ${id}: status "${status}" inválido`)
  check(exists(sem(change)), `Tracking ${id}: change ${sem(change)} existe`, `Tracking ${id}: change ${sem(change)} não existe`)
  const caminho = sem(rel)
  const temRelatorio = caminho !== '—' && caminho !== ''
  const maisRecenteDaFeature = maisRecente(relatorios, id)
  if (status === 'concluída') {
    check(temRelatorio && exists(caminho) && caminho === `docs/reports/${maisRecenteDaFeature}`, `Tracking ${id}: concluída com o relatório mais recente existente`, `Tracking ${id}: concluída sem relatório existente ou que não é o mais recente (${caminho}; mais recente: ${maisRecenteDaFeature})`)
  } else if (id === 'F07' && !STRICT) {
    check(!temRelatorio || exists(caminho), 'Tracking F07: aceito sem conclusão (F07 ainda não avaliada; use --strict depois)', `Tracking F07: relatório ${caminho} não existe`)
  } else {
    bad(`Tracking ${id}: status "${status}" (a entrega exige concluída${id === 'F07' ? '; use --strict só depois da avaliação' : ''})`)
  }
}

// ---- AGENTS.md ------------------------------------------------------------------------------------------------
const agents = read('AGENTS.md')
for (const cmd of ['npm run up', 'npm run down', 'npm run gates', 'npm run official-flow', 'npm run check-artifacts']) check(agents.includes(cmd), `AGENTS.md: documenta ${cmd}`, `AGENTS.md: não documenta ${cmd}`)
const mapa = agents.slice(agents.indexOf('## Mapa de artefatos'))
for (const m of mapa.matchAll(/^\| `([^`]+)` \|/gm)) check(exists(m[1]), `AGENTS.md: ${m[1]} existe`, `AGENTS.md: caminho do mapa ausente: ${m[1]}`)

// ---- README ---------------------------------------------------------------------------------------------------
const readme = read('README.md')
const exige = (rotulo, ...trechos) => check(trechos.every((t) => readme.includes(t)), `README: ${rotulo}`, `README: falta ${rotulo} (${trechos.filter((t) => !readme.includes(t)).join(' | ')})`)
exige('pré-requisitos', '## Pré-requisitos', 'Docker', 'Git', 'Node.js')
exige('comandos de subir, derrubar e gates', 'npm run up', 'npm run down', 'npm run gates')
exige('comandos do roteiro e dos artefatos', 'npm run official-flow', 'npm run check-artifacts')
exige('endereços web e API', 'http://localhost:3000', 'http://localhost:3000/api')
exige('credenciais da seed', 'organizador.a@catraca.local', 'organizador.b@catraca.local', 'participante@catraca.local', 'catraca123')
exige('chave de parceiro', 'catraca-partner-test-key')
exige('mapa do PRD e dos artefatos', 'docs/PRD_Catraca.md', 'docs/contracts/', 'docs/reports/', 'docs/tracking.md', 'AGENTS.md', 'openspec/')
exige('justificativa da stack', '## Stack e decisões')
exige('justificativa do controle de concorrência', '## Controle de concorrência')
exige('justificativa do gateway assíncrono', '## Gateway de pagamento assíncrono')
exige('justificativa do isolamento do avaliador', '## Isolamento do avaliador')
exige('PRs paralelos', '## PRs paralelos')
for (const m of readme.matchAll(/\]\((?!https?:|#)([^)#\s]+)/g)) check(exists(m[1]), `README: link ${m[1]} existe`, `README: link para caminho inexistente ${m[1]}`)

// ---- PRs paralelos (F04 e F05) --------------------------------------------------------------------------------
const prs = [...new Set([...readme.matchAll(/github\.com\/[\w.-]+\/[\w.-]+\/pull\/(\d+)/g)].map((m) => Number(m[1])))]
check(prs.length >= 2, `README: ${prs.length} links de PR`, 'README: links dos PRs paralelos ausentes')
const mergeLog = git('log', '--merges', '--format=%s').stdout
for (const n of prs) check(new RegExp(`Merge pull request #${n}\\b`).test(mergeLog), `PR #${n}: mergeado (commit de merge no histórico)`, `PR #${n}: sem commit de merge no histórico`)
const linhaPr = (f) => readme.split('\n').find((l) => l.startsWith(`| ${f} |`) && l.includes('/pull/') && l.includes('`'))
const tempo = (h) => {
  const r = git('show', '-s', '--format=%ct', h)
  return r.status === 0 ? Number(r.stdout.trim()) : null
}
const janela = {}
for (const f of ['F04', 'F05']) {
  const linha = linhaPr(f)
  const hashes = linha ? [...linha.matchAll(/`([0-9a-f]{7,40})`/g)].map((m) => m[1]) : []
  const ts = hashes.map(tempo)
  if (hashes.length !== 2 || ts.some((t) => t === null)) bad(`PRs: linha de ${f} sem dois commits válidos no README`)
  else janela[f] = { primeiro: ts[0], ultimo: ts[1] }
}
if (janela.F04 && janela.F05) check(janela.F04.primeiro < janela.F05.ultimo && janela.F05.primeiro < janela.F04.ultimo, 'PRs: o primeiro commit de cada PR é anterior ao último do outro (F04 e F05)', 'PRs: F04 e F05 sem sobreposição de commits')

// ---- Resultado ------------------------------------------------------------------------------------------------
for (const m of oks) console.log(`  ok     ${m}`)
for (const m of falhas) console.log(`  FALHOU ${m}`)
console.log(`\nArtefatos${STRICT ? ' (--strict)' : ''}: ${oks.length} verificações ok, ${falhas.length} falhas`)
process.exit(falhas.length ? 1 : 0)
