-- CreateEnum
CREATE TYPE "MarketType" AS ENUM ('ONE_X_TWO', 'DOUBLE_CHANCE', 'DRAW_NO_BET', 'OVER_UNDER', 'TEAM_TOTAL', 'BTTS', 'ASIAN_HANDICAP', 'EUROPEAN_HANDICAP', 'CORRECT_SCORE', 'HALF_TIME_FULL_TIME', 'PLAYER_PROP', 'OUTRIGHT');

-- AlterTable
ALTER TABLE "Market" ADD COLUMN     "marketType" "MarketType";

-- CreateTable
CREATE TABLE "MatchResult" (
    "id" TEXT NOT NULL,
    "sportKey" TEXT NOT NULL,
    "externalId" TEXT,
    "homeName" TEXT NOT NULL,
    "awayName" TEXT NOT NULL,
    "homeScore" INTEGER NOT NULL,
    "awayScore" INTEGER NOT NULL,
    "playedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MatchResult_homeName_awayName_playedAt_idx" ON "MatchResult"("homeName", "awayName", "playedAt");

-- CreateIndex
CREATE INDEX "MatchResult_sportKey_playedAt_idx" ON "MatchResult"("sportKey", "playedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MatchResult_sportKey_externalId_key" ON "MatchResult"("sportKey", "externalId");

-- CreateIndex
CREATE INDEX "Market_eventId_marketType_idx" ON "Market"("eventId", "marketType");

-- Backfill (ADR-0002 phase A): existing 1X2 markets are providerMarketId = 'h2h'.
-- Column stays NULLABLE; the NOT NULL contract is a later migration (phase B)
-- once ingest writes marketType for every row.
UPDATE "Market" SET "marketType" = 'ONE_X_TWO' WHERE "providerMarketId" = 'h2h';
