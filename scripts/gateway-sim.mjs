// Gateway de pagamento simulado (change falha-definitiva-pagamento, D1): fronteira explícita entre
// "enviar a cobrança" e "receber a resposta". A cobrança registrada fica em "GatewayCharge" (o "lado do gateway"),
// uma fonte separada do ingresso, consultada na reconciliação. Sem dependências do app: recebe um pg.Pool (ou Client).

/** Falha com certeza de que a cobrança NÃO foi registrada (ex.: erro antes de o gateway receber o pedido). */
export class DefinitiveGatewayError extends Error {
  constructor(message = 'falha definitiva no gateway', options) {
    super(message, options)
    this.name = 'DefinitiveGatewayError'
  }
}

/** Falha incerta: o gateway pode ter registrado (e aprovado) a cobrança (ex.: timeout depois do envio). */
export class GatewayTimeoutError extends Error {
  constructor(message = 'timeout no gateway', options) {
    super(message, options)
    this.name = 'GatewayTimeoutError'
  }
}

const RESULT = { APPROVE: 'approved', DECLINE: 'declined' }

const asError = (Cls, e) => (e instanceof DefinitiveGatewayError || e instanceof GatewayTimeoutError ? e : new Cls(e?.message ?? String(e), { cause: e }))

/**
 * Registra a cobrança do job (idempotente: repetir devolve o resultado já gravado) e devolve 'approved' | 'declined'.
 * `faults` (só testes) injeta falhas: `beforeCharge(job)` roda antes de gravar (erro não classificado = definitivo, a
 * cobrança não existe); `afterCharge(job)` roda depois de gravar, sem resposta (erro não classificado = timeout, incerto).
 * Um hook pode lançar `DefinitiveGatewayError` ou `GatewayTimeoutError` em qualquer ponto para escolher a classe.
 * Erro de banco ao gravar é incerto: a cobrança pode ter sido confirmada.
 */
export async function charge(db, job, faults = {}) {
  try {
    await faults.beforeCharge?.(job)
  } catch (e) {
    throw asError(DefinitiveGatewayError, e)
  }
  let result
  try {
    const { rows } = await db.query(
      `WITH ins AS (
         INSERT INTO "GatewayCharge" ("jobId", result) VALUES ($1, $2) ON CONFLICT ("jobId") DO NOTHING RETURNING result
       )
       SELECT result FROM ins UNION ALL SELECT result FROM "GatewayCharge" WHERE "jobId" = $1 LIMIT 1`,
      [job.id, RESULT[job.outcome]],
    )
    result = rows[0].result
  } catch (e) {
    throw asError(GatewayTimeoutError, e)
  }
  try {
    await faults.afterCharge?.(job)
  } catch (e) {
    throw asError(GatewayTimeoutError, e)
  }
  return result
}

/**
 * Estado da cobrança no gateway: 'approved' | 'declined' | 'not_found' | 'unknown' (sem resposta conclusiva).
 * `faults.chargeStatus(jobId)` (só testes) pode lançar erro ou devolver um estado para substituir a consulta.
 */
export async function getChargeStatus(db, jobId, faults = {}) {
  try {
    const forced = await faults.chargeStatus?.(jobId)
    if (forced) return forced
    const { rows } = await db.query(`SELECT result FROM "GatewayCharge" WHERE "jobId" = $1`, [jobId])
    return rows.length ? rows[0].result : 'not_found'
  } catch {
    return 'unknown'
  }
}
