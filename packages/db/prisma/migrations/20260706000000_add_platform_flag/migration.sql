-- Payment kill switches: runtime platform flags (deposit/withdrawal pause).
-- Additive only (one new table). No change to any money/ledger table — enforcement
-- reads this flag at the route layer; posting logic is untouched.

-- CreateTable: PlatformFlag
CREATE TABLE "PlatformFlag" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformFlag_pkey" PRIMARY KEY ("key")
);
