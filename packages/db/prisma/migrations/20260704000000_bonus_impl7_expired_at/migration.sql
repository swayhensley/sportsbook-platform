-- ADR-0006 B-impl-7 (expiry sweep): dedicated timestamp for the EXPIRED transition.
-- Additive + nullable → existing grants read NULL, no backfill; only grants the sweep
-- transitions to EXPIRED set it. Mirrors clearedAt/forfeitedAt.
ALTER TABLE "BonusGrant" ADD COLUMN "expiredAt" TIMESTAMP(3);
