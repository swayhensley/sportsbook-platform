-- CreateEnum
CREATE TYPE "BalanceKind" AS ENUM ('CASH', 'BONUS');

-- CreateEnum
CREATE TYPE "BonusStatus" AS ENUM ('PENDING', 'ACTIVE', 'WAGERING', 'CLEARED', 'EXPIRED', 'FORFEITED');

-- AlterTable
ALTER TABLE "BetSlip" ADD COLUMN     "bonusFundedStake" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "bonusGrantId" TEXT;

-- AlterTable
ALTER TABLE "LedgerEntry" ADD COLUMN     "balanceKind" "BalanceKind" NOT NULL DEFAULT 'CASH',
ADD COLUMN     "bonusGrantId" TEXT;

-- AlterTable
ALTER TABLE "Wallet" ADD COLUMN     "bonusAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "BonusGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "campaignKey" TEXT NOT NULL,
    "status" "BonusStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DECIMAL(18,2) NOT NULL,
    "wageringMultiplier" DECIMAL(18,4) NOT NULL,
    "minOdds" DECIMAL(18,4) NOT NULL,
    "expiryDays" INTEGER NOT NULL,
    "wageringRequired" DECIMAL(18,2) NOT NULL,
    "wageringProgress" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "activatedAt" TIMESTAMP(3),
    "clearedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "forfeitedAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BonusGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BonusWageringContribution" (
    "id" TEXT NOT NULL,
    "bonusGrantId" TEXT NOT NULL,
    "betSlipId" TEXT NOT NULL,
    "bonusFundedStake" DECIMAL(18,2) NOT NULL,
    "counted" DECIMAL(18,2) NOT NULL,
    "oddsBasis" DECIMAL(18,4) NOT NULL,
    "settledAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BonusWageringContribution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BonusGrant_userId_status_idx" ON "BonusGrant"("userId", "status");

-- CreateIndex
CREATE INDEX "BonusGrant_status_expiresAt_idx" ON "BonusGrant"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "BonusGrant_userId_campaignKey_key" ON "BonusGrant"("userId", "campaignKey");

-- CreateIndex
CREATE INDEX "BonusWageringContribution_bonusGrantId_idx" ON "BonusWageringContribution"("bonusGrantId");

-- CreateIndex
CREATE INDEX "BonusWageringContribution_betSlipId_idx" ON "BonusWageringContribution"("betSlipId");

-- CreateIndex
CREATE UNIQUE INDEX "BonusWageringContribution_bonusGrantId_betSlipId_key" ON "BonusWageringContribution"("bonusGrantId", "betSlipId");

-- CreateIndex
CREATE INDEX "BetSlip_bonusGrantId_idx" ON "BetSlip"("bonusGrantId");

-- CreateIndex
CREATE INDEX "LedgerEntry_bonusGrantId_idx" ON "LedgerEntry"("bonusGrantId");

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_bonusGrantId_fkey" FOREIGN KEY ("bonusGrantId") REFERENCES "BonusGrant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BetSlip" ADD CONSTRAINT "BetSlip_bonusGrantId_fkey" FOREIGN KEY ("bonusGrantId") REFERENCES "BonusGrant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BonusGrant" ADD CONSTRAINT "BonusGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BonusWageringContribution" ADD CONSTRAINT "BonusWageringContribution_bonusGrantId_fkey" FOREIGN KEY ("bonusGrantId") REFERENCES "BonusGrant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BonusWageringContribution" ADD CONSTRAINT "BonusWageringContribution_betSlipId_fkey" FOREIGN KEY ("betSlipId") REFERENCES "BetSlip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
