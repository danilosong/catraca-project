import type { Pool } from 'pg'

export const HEARTBEAT_NAME: string
export type ProcessedJob = { id: string; ticketId: string; outcome: 'APPROVE' | 'DECLINE'; applied: boolean; failed?: boolean; gaveUp?: boolean; error?: string }
export function processNextJob(pool: Pool): Promise<ProcessedJob | null>
export function processDueJobs(pool: Pool, limit?: number): Promise<ProcessedJob[]>
export function beat(pool: Pool, name?: string): Promise<void>
export const SCHEMA_NAME_PATTERN: RegExp
export function workerPoolConfig(databaseUrl: string): { connectionString: string; max: number; options?: string }
export const MAX_ATTEMPTS: number
