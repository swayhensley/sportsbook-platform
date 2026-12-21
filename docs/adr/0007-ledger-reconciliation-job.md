# ADR-0007: Daily ledger-conservation reconciliation job (Phase D lite)

**Date**: 2026-07-05
**Status**: Accepted

## Context

Every money move is guarded at write time: `postDoubleEntry`/`postLedgerGroup`
assert Σ=0 before any row is written, and `mutateWalletBalance` updates the wallet
bucket by exactly the signed ledger amount inside a row-locked transaction. But
write-time guards can only catch what flows through them. An out-of-band mutation
(a manual SQL fix, a bug in a future primitive, a partial failure) could leave the
stored `Wallet.availableAmount`/`bonusAmount` out of step with the ledger, or leave
a transaction group that fails to net to zero. We need an **independent** check —
one that recomputes the truth from `LedgerEntry` alone and shouts when the stored
numbers disagree — plus durable evidence that it ran.

Two conservation invariants must hold over the whole book:

- **INV-1 (per wallet)**: `availableAmount == Σ(CASH legs)` and
  `bonusAmount == Σ(BONUS legs)`, summed from `LedgerEntry.amount` — never trusting
  `balanceAfter` as a shortcut (that would re-derive the number from the same place
  it might be wrong). `reservedAmount` is excluded: it is not ledger-backed.
- **INV-2 (per group)**: every `transactionGroupId`'s legs sum to zero, so the whole
  book of grouped legs sums to zero.

## Decision

A **read-only** `LedgerReconciliationService.runReconciliation(now)` that:

1. Evaluates both invariants with **single-pass SQL aggregation** (`GROUP BY
   wallet/kind`, `GROUP BY group`) that returns only the rows that *fail* — never
   per-row iteration in JS. This is a fixed handful of aggregate queries whether the
   book has 100 or 10k wallets.
2. Persists a `LedgerReconciliationRun` row + structured `LedgerReconciliationDiscrepancy`
   records (additive migration). History is the evidence that "it reconciled every
   night", not memory.
3. On `ok:false`: an error-level log with the full records, plus (if
   `RECONCILIATION_ALERT_PHONE` is set) an SMS via the existing `SmsProvider`.
4. Runs as a **repeatable job on the single platform worker** (dispatch-by-name,
   alongside the bonus lifecycle + expiry sweep), default daily via
   `RECONCILIATION_INTERVAL_MS`. A manual admin route
   (`POST /api/v1/admin/reconciliation/ledger/run`) is the runbook's on-demand path.

### New tables, not the existing `ReconciliationRun`

The existing `ReconciliationRun`/`ReconciliationDiscrepancy` model is
**provider-payment** reconciliation (matching `PaymentTransaction` rows against
provider records: `providerId`, `matchedCount`, `paymentTransactionId`-linked
discrepancies). Overloading it with ledger-conservation runs would conflate two
independent domains, force nullable-column pollution, and muddy the per-domain
history queries. We add dedicated `LedgerReconciliationRun`/`…Discrepancy` tables
instead — cleaner separation, still additive-only.

## Consequences

- **Enables**: an independent trip-wire for silent ledger divergence, with an audit
  trail per run and a loud alert path — without touching any money table.
- **Constrains**: the service is strictly read-only over money tables (grep-provable:
  no UPDATE/DELETE against Wallet/LedgerEntry/Account); it reports, it never fixes.
  Remediation is a deliberate, separate, human-driven action.
- Conservation is checked over the **whole book**, not a time window (unlike the
  payment reconciliation) — a windowed slice could split a transaction group.

## Alternatives considered

- **Reuse `ReconciliationRun`**: rejected — conflates provider-payment recon with
  ledger-conservation recon (see above).
- **Trust `balanceAfter`** for INV-1: rejected — it re-derives the balance from the
  same write path that may be at fault; the point is an *independent* recomputation
  from `amount`.
- **A separate dedicated worker/schedule**: rejected — the load is a few aggregate
  queries once a day; a second consumer on the shared `platform` queue would risk
  splitting jobs. It joins the concurrency-1 dispatch-by-name worker instead.
- **A shell script for the manual trigger**: rejected in favour of an authenticated
  admin route, matching how every other ops action (DLQ retries, provider recon
  inspection) is already driven, and needing no shell/deploy access.
