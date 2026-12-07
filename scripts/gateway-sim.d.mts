export class DefinitiveGatewayError extends Error {
  constructor(message?: string, options?: { cause?: unknown })
}
export class GatewayTimeoutError extends Error {
  constructor(message?: string, options?: { cause?: unknown })
}
export type ChargeResult = 'approved' | 'declined'
export type ChargeStatus = ChargeResult | 'not_found' | 'unknown'
export type GatewayJob = { id: string; ticketId?: string; outcome: 'APPROVE' | 'DECLINE' }
export type GatewayFaults = {
  beforeCharge?: (job: GatewayJob) => void | Promise<void>
  afterCharge?: (job: GatewayJob) => void | Promise<void>
  chargeStatus?: (jobId: string) => ChargeStatus | void | Promise<ChargeStatus | void>
}
type Db = { query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }> }
export function charge(db: Db, job: GatewayJob, faults?: GatewayFaults): Promise<ChargeResult>
export function getChargeStatus(db: Db, jobId: string, faults?: GatewayFaults): Promise<ChargeStatus>
