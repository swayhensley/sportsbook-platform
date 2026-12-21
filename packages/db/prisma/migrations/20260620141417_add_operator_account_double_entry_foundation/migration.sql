-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('OPERATOR_PNL', 'OPERATOR_TAX', 'OPERATOR_BANK_CLEARING');

-- AlterTable
ALTER TABLE "LedgerEntry" ADD COLUMN     "accountId" TEXT,
ADD COLUMN     "transactionGroupId" TEXT,
ALTER COLUMN "walletId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_type_key" ON "Account"("type");

-- CreateIndex
CREATE INDEX "LedgerEntry_accountId_createdAt_idx" ON "LedgerEntry"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "LedgerEntry_transactionGroupId_idx" ON "LedgerEntry"("transactionGroupId");

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Double-entry XOR invariant (ADR-0003 Phase A): exactly one of {walletId, accountId}
-- is set per row — a player-side entry OR an operator-side entry, never both/neither.
-- Existing rows (walletId set, accountId null) satisfy this → additive-safe.
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "ledger_entry_wallet_xor_account"
  CHECK ((("walletId" IS NOT NULL)::int + ("accountId" IS NOT NULL)::int) = 1);

-- Seed the operator/system accounts (one per type). Deterministic ids so later
-- phases can reference them; ON CONFLICT keeps it idempotent across re-runs.
INSERT INTO "Account" ("id", "type", "name", "currency", "createdAt", "updatedAt") VALUES
  ('acct_operator_pnl',           'OPERATOR_PNL',           'Operator P&L',           'KES', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('acct_operator_tax',           'OPERATOR_TAX',           'Operator Tax (KRA)',     'KES', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('acct_operator_bank_clearing', 'OPERATOR_BANK_CLEARING', 'Operator Bank Clearing', 'KES', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("type") DO NOTHING;
