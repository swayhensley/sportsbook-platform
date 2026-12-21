-- Palace Casino integration: add user code for seamless wallet mapping
-- and GAME_WIN_REVERSAL ledger type for reversing cancelled game wins.

-- AlterEnum
ALTER TYPE "LedgerEntryType" ADD VALUE 'GAME_WIN_REVERSAL';

-- AlterTable
ALTER TABLE "User" ADD COLUMN "palaceUserCode" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "User_palaceUserCode_key" ON "User"("palaceUserCode");
