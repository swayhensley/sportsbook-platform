-- Seed the singleton OPERATOR_PROMO account (ADR-0005), mirroring the operator
-- seed pattern in 20260620141417. Deterministic id so later phases can reference
-- it; ON CONFLICT keeps it idempotent across re-runs. Runs in its own migration
-- so the enum value added in 20260702000000 is already committed and usable here.
INSERT INTO "Account" ("id", "type", "name", "currency", "createdAt", "updatedAt") VALUES
  ('acct_operator_promo', 'OPERATOR_PROMO', 'Operator Promo / Bonus Expense', 'KES', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("type") DO NOTHING;
