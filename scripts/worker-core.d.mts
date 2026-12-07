import type { Pool } from 'pg'
import type { GatewayFaults } from './gateway-sim.mjs'

export const HEARTBEAT_NAME: string
export type ProcessedJob = {
  id: string
  ticketId: string
  outcome: 'APPROVE' | 'DECLINE'
  applied: boolean
  phase?: 'charge' | 'exhausted' | 'reconcile'
  declineReason?: 'GATEWAY_DECLINED' | 'RETRIES_EXHAUSTED'
  /** Reconciliação sem resposta conclusiva: o job foi reagendado e o ingresso segue pendente. */
  retryLater?: boolean
  /** O ingresso já não estava pendente (ou o evento foi cancelado): o job foi concluído sem cobrar. */
  skippedCharge?: boolean
  failed?: boolean
  /** Falha incerta (o gateway pode ter cobrado); só na fase `charge`. */
  uncertain?: boolean
  /** A quinta falha tirou o job de QUEUED (para EXHAUSTED_DEFINITIVE ou RECONCILING). */
  gaveUp?: boolean
  jobState?: 'QUEUED' | 'EXHAUSTED_DEFINITIVE' | 'RECONCILING' | 'DONE'
  error?: string
}
export type ProcessOptions = { faults?: GatewayFaults }
export function processNextJob(pool: Pool, options?: ProcessOptions): Promise<ProcessedJob | null>
export function processDueJobs(pool: Pool, limit?: number, options?: ProcessOptions): Promise<ProcessedJob[]>
export function beat(pool: Pool, name?: string): Promise<void>
export const SCHEMA_NAME_PATTERN: RegExp
export function workerPoolConfig(databaseUrl: string): { connectionString: string; max: number; options?: string }
export const MAX_ATTEMPTS: number
export const RECONCILE_BACKOFF_MAX_S: number
export function closeGatewayPool(pool: Pool): Promise<void>
