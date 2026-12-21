-- CreateTable: ReconciliationDiscrepancy
CREATE TABLE "ReconciliationDiscrepancy" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "paymentTransactionId" TEXT,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "resolvedAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReconciliationDiscrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable: WebhookDlqEntry
CREATE TABLE "WebhookDlqEntry" (
    "id" TEXT NOT NULL,
    "jobId" TEXT,
    "jobName" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "failureReason" TEXT NOT NULL,
    "attemptsMade" INTEGER NOT NULL,
    "exhaustedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "metadata" JSONB,

    CONSTRAINT "WebhookDlqEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReconciliationDiscrepancy_runId_idx" ON "ReconciliationDiscrepancy"("runId");
CREATE INDEX "ReconciliationDiscrepancy_type_createdAt_idx" ON "ReconciliationDiscrepancy"("type", "createdAt");
CREATE INDEX "ReconciliationDiscrepancy_resolvedAt_idx" ON "ReconciliationDiscrepancy"("resolvedAt");
CREATE INDEX "WebhookDlqEntry_jobName_exhaustedAt_idx" ON "WebhookDlqEntry"("jobName", "exhaustedAt");
CREATE INDEX "WebhookDlqEntry_resolvedAt_idx" ON "WebhookDlqEntry"("resolvedAt");

-- AddForeignKey
ALTER TABLE "ReconciliationDiscrepancy" ADD CONSTRAINT "ReconciliationDiscrepancy_runId_fkey"
    FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
