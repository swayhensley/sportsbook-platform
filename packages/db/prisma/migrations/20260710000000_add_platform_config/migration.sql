-- Mobile app-version floor (ADR-0008 M2): runtime string-valued platform config.
-- Additive only (one new table). No change to any money/ledger table — enforcement
-- reads MIN_APP_VERSION at the route layer; posting logic is untouched.

-- CreateTable: PlatformConfig
CREATE TABLE "PlatformConfig" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformConfig_pkey" PRIMARY KEY ("key")
);
