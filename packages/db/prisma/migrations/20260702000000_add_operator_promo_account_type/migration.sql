-- Registration-bonus foundation (ADR-0005): add the promotional/bonus expense
-- counter-account type. Split from the seed INSERT below because Postgres forbids
-- using a newly-added enum value in the same transaction that adds it.
ALTER TYPE "AccountType" ADD VALUE IF NOT EXISTS 'OPERATOR_PROMO';
