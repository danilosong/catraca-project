/** Normaliza o código digitado: remove todos os espaços e põe em maiúsculas. */
export function normalizeTicketCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase()
}
