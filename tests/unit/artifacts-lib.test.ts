import { describe, expect, it } from 'vitest'
// @ts-expect-error módulo .mjs sem tipos
import { maisRecente, precisaAprovacao, relatorioAprovado } from '../../scripts/artifacts-lib.mjs'

const APROVADO = '# R\n\n| V01 | APROVADO |\n\n## Veredito geral: APROVADO\n'
const REPROVADO = '# R\n\n| V01 | REPROVADO |\n\n## Veredito geral: REPROVADO\n'
const nomes = ['F04-20261206-1000-a.md', 'F04-20261206-1100-a.md', 'F05-20261206-0900-a.md']

describe('check-artifacts: relatórios', () => {
  it('o mais recente de cada feature é o de nome maior', () => {
    expect(maisRecente(nomes, 'F04')).toBe('F04-20261206-1100-a.md')
    expect(maisRecente(nomes, 'F05')).toBe('F05-20261206-0900-a.md')
  })
  it('só o mais recente precisa de aprovação', () => {
    expect(precisaAprovacao(nomes, 'F04-20261206-1000-a.md')).toBe(false)
    expect(precisaAprovacao(nomes, 'F04-20261206-1100-a.md')).toBe(true)
  })
  it('um REPROVADO antigo seguido de um APROVADO novo passa; o inverso falha', () => {
    const ok = (textos: Record<string, string>) => Object.keys(textos).every((n) => !precisaAprovacao(Object.keys(textos), n) || relatorioAprovado(textos[n]))
    expect(ok({ 'F04-20261206-1000-a.md': REPROVADO, 'F04-20261206-1100-a.md': APROVADO })).toBe(true)
    expect(ok({ 'F04-20261206-1000-a.md': APROVADO, 'F04-20261206-1100-a.md': REPROVADO })).toBe(false)
  })
  it('aprovado com item REPROVADO no corpo não passa', () => {
    expect(relatorioAprovado(APROVADO.replace('| APROVADO |', '| REPROVADO |'))).toBe(false)
  })
})
