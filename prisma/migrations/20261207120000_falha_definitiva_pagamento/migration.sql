-- CreateEnum
CREATE TYPE "DeclineReason" AS ENUM ('GATEWAY_DECLINED', 'RETRIES_EXHAUSTED');

-- CreateEnum
CREATE TYPE "PaymentJobState" AS ENUM ('QUEUED', 'EXHAUSTED_DEFINITIVE', 'RECONCILING', 'DONE');

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN "declineReason" "DeclineReason";

-- AlterTable
ALTER TABLE "PaymentJob" ADD COLUMN "state" "PaymentJobState" NOT NULL DEFAULT 'QUEUED',
ADD COLUMN "uncertainFailures" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lastError" TEXT;

-- CreateTable
CREATE TABLE "GatewayCharge" (
    "jobId" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GatewayCharge_pkey" PRIMARY KEY ("jobId")
);

-- CreateIndex
CREATE INDEX "PaymentJob_state_dueAt_idx" ON "PaymentJob"("state", "dueAt");

-- Backfill (design D6)
-- Jobs abandonados pela regra antiga (5 falhas, ingresso ainda PENDING): não se sabe se as falhas foram
-- definitivas, então vão para reconciliação (resultado incerto), vencidos agora e sem processedAt.
UPDATE "PaymentJob" j
SET "state" = 'RECONCILING', "processedAt" = NULL, "dueAt" = now(), "uncertainFailures" = j."attempts"
FROM "Ticket" t
WHERE t."id" = j."ticketId" AND j."processedAt" IS NOT NULL AND j."attempts" >= 5 AND t."status" = 'PENDING';

-- Demais jobs já processados viram DONE.
UPDATE "PaymentJob" SET "state" = 'DONE' WHERE "processedAt" IS NOT NULL AND "state" = 'QUEUED';

-- Jobs ainda na fila com falhas antigas: não se sabe se foram definitivas; na dúvida, incertas
-- (assim a quinta falha leva à reconciliação, nunca à recusa direta).
UPDATE "PaymentJob" SET "uncertainFailures" = "attempts" WHERE "state" = 'QUEUED' AND "processedAt" IS NULL AND "attempts" > 0;
