-- Phase D lite: daily ledger-conservation reconciliation history.
-- Additive only (two new report tables + indexes + one FK). No change to any
-- money table; the reconciliation service only ever writes these two tables.

-- CreateTable: LedgerReconciliationRun
CREATE TABLE "LedgerReconciliationRun" (
    "id" TEXT NOT NULL,
    "status" "ReconciliationStatus" NOT NULL DEFAULT 'RUNNING',
    "ok" BOOLEAN NOT NULL DEFAULT false,
    "walletsChecked" INTEGER NOT NULL DEFAULT 0,
    "groupsChecked" INTEGER NOT NULL DEFAULT 0,
    "discrepancyCount" INTEGER NOT NULL DEFAULT 0,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "metadata" JSONB,

    CONSTRAINT "LedgerReconciliationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LedgerReconciliationDiscrepancy
CREATE TABLE "LedgerReconciliationDiscrepancy" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "invariant" TEXT NOT NULL,
    "walletId" TEXT,
    "balanceKind" "BalanceKind",
    "groupId" TEXT,
    "expected" DECIMAL(18,2),
    "actual" DECIMAL(18,2),
    "drift" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerReconciliationDiscrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LedgerReconciliationRun_startedAt_idx" ON "LedgerReconciliationRun"("startedAt");
CREATE INDEX "LedgerReconciliationRun_ok_startedAt_idx" ON "LedgerReconciliationRun"("ok", "startedAt");
CREATE INDEX "LedgerReconciliationDiscrepancy_runId_idx" ON "LedgerReconciliationDiscrepancy"("runId");
CREATE INDEX "LedgerReconciliationDiscrepancy_invariant_createdAt_idx" ON "LedgerReconciliationDiscrepancy"("invariant", "createdAt");

-- AddForeignKey
ALTER TABLE "LedgerReconciliationDiscrepancy" ADD CONSTRAINT "LedgerReconciliationDiscrepancy_runId_fkey"
    FOREIGN KEY ("runId") REFERENCES "LedgerReconciliationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
