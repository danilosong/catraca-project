// Preço: texto em reais → centavos inteiros, sem ponto flutuante.

const MAX_CENTS = 2_147_483_647 // limite do INTEGER do PostgreSQL

// "100", "100,5", "100.50", "1.234,56" (milhar com ponto opcional).
// Um único "x.yyy" sem vírgula é ambíguo (3 casas decimais) e é rejeitado; milhar exige vírgula ou 2+ grupos.
const WITH_THOUSANDS = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/
const PLAIN = /^(\d+)(?:[.,](\d{1,2}))?$/

/** Converte texto em reais para centavos. Devolve null se o formato for inválido (inclui 3+ casas e negativos). */
export function parsePriceToCents(text: string): number | null {
  const t = text.trim().replace(/^R\$\s*/, '')
  const m = WITH_THOUSANDS.exec(t) ?? PLAIN.exec(t)
  if (!m) return null
  if (m[1].includes('.') && m[2] === undefined && m[1].split('.').length === 2) return null
  const reais = BigInt(m[1].replaceAll('.', ''))
  const cents = BigInt((m[2] ?? '').padEnd(2, '0'))
  const total = reais * 100n + cents
  if (total > BigInt(MAX_CENTS)) return null
  return Number(total)
}

export function formatCents(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}
