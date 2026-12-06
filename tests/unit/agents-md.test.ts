import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const agents = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')

function mapaDeArtefatos() {
  const start = agents.indexOf('## Mapa de artefatos')
  expect(start).toBeGreaterThanOrEqual(0)
  const rest = agents.slice(start + 1)
  const next = rest.indexOf('\n## ')
  return next === -1 ? rest : rest.slice(0, next)
}

describe('AGENTS.md', () => {
  it.each(['npm run up', 'npm run down', 'npm run gates'])('lista o comando %s', (cmd) => {
    expect(agents).toContain(cmd)
  })

  it('todo caminho listado no mapa de artefatos existe', () => {
    const caminhos = [...mapaDeArtefatos().matchAll(/`([^`]+)`/g)].map((m) => m[1])
    expect(caminhos.length).toBeGreaterThanOrEqual(8)
    for (const c of caminhos) expect(existsSync(join(ROOT, c)), `caminho ausente: ${c}`).toBe(true)
  })

  it('o mapa cobre os artefatos exigidos', () => {
    const mapa = mapaDeArtefatos()
    for (const c of ['docs/PRD_Catraca.md', 'openspec/changes/', 'openspec/specs/', 'docs/contracts/', 'docs/reports/', 'docs/handoff/', 'docs/tracking.md']) {
      expect(mapa).toContain(`\`${c}\``)
    }
  })

  it('CLAUDE.md apenas aponta para AGENTS.md', () => {
    expect(readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8')).toMatch(/^@AGENTS\.md$/m)
  })
})
