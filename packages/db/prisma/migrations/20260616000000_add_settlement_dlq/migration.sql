-- CreateTable: SettlementDlqEntry
CREATE TABLE "SettlementDlqEntry" (
    "id" TEXT NOT NULL,
    "betSlipId" TEXT NOT NULL,
    "jobId" TEXT,
    "payload" JSONB NOT NULL,
    "failureReason" TEXT NOT NULL,
    "attemptsMade" INTEGER NOT NULL,
    "exhaustedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "metadata" JSONB,

    CONSTRAINT "SettlementDlqEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SettlementDlqEntry_betSlipId_idx" ON "SettlementDlqEntry"("betSlipId");
CREATE INDEX "SettlementDlqEntry_resolvedAt_idx" ON "SettlementDlqEntry"("resolvedAt");
