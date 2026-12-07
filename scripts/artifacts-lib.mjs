// Funções puras usadas por check-artifacts.mjs (separadas para teste unitário).

/** Relatório mais recente de uma feature (nome `F0N-AAAAMMDD-HHMM-ferramenta.md`; ordem lexicográfica = cronológica). */
export function maisRecente(relatorios, feature) {
  return relatorios.filter((n) => n.startsWith(`${feature}-`)).sort().pop()
}

/** Aprovado: "Veredito geral: APROVADO" e nenhum item REPROVADO fora da linha do veredito. */
export function relatorioAprovado(texto) {
  return /^## Veredito geral: APROVADO/m.test(texto) && !/REPROVADO/.test(texto.replace(/^## Veredito geral.*$/m, ''))
}

/** Só o relatório mais recente de cada feature precisa estar aprovado (relatórios antigos reprovados são histórico). */
export function precisaAprovacao(relatorios, nome) {
  return maisRecente(relatorios, nome.slice(0, 3)) === nome
}
