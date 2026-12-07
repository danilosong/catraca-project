import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error módulo .mjs sem tipos
import { NODE_RANGE, nodeVersionOk } from '../../scripts/lib.mjs'

describe('versão do Node aceita por up e gates', () => {
  it('aceita 22.12+, 24 e 26+', () => {
    for (const v of ['22.12.0', '22.20.1', '24.0.0', '24.11.0', '26.0.0', '26.2.0', '28.1.0']) expect(nodeVersionOk(v)).toBe(true)
  })
  it('recusa 20, 22 antigo, 23 e 25', () => {
    for (const v of ['20.9.0', '20.19.5', '22.11.0', '23.5.0', '25.1.0']) expect(nodeVersionOk(v)).toBe(false)
  })
  it('a faixa é a mesma do engines do package.json e da raiz do lockfile', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
    expect(pkg.engines.node).toBe(NODE_RANGE)
    expect(lock.packages[''].engines.node).toBe(NODE_RANGE)
  })
})
