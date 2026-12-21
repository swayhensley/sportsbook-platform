# Sportsbook Platform — Phase 1 Launch Punch-List

> Source: `PHASE_1_AUDIT_REPORT.md` (2026-06-15) — verdict **NO-GO**.
> This folder is the single source of truth for what stands between us and GO-LIVE.
> Each item below has a matching issue file in [`./issues/`](./issues) ready to create on GitHub.

## How to use this folder

1. Create the issues + labels + milestone: `bash scripts/create-launch-issues.sh`
2. Lock `main`: `bash scripts/setup-branch-protection.sh` (requires **2 reviewers** + green CI before merge).
3. Work top-down. **Do not start P1 until every P0 is closed and verified.**
4. Every PR closes one issue, carries a real-DB integration test for any financial path, and attaches a DoD report.

---

## Milestone: **Phase 1 Launch** — exit criteria

GO-LIVE is allowed only when **all P0 + P1 issues are closed**, the architecture §11.2 pre-production checklist passes on staging, and the ledger reconciliation proves sum-to-zero across 100 bets.

---

## P0 — Money & security blockers (fix before any live transaction)

| # | Issue | Area | Risk |
|---|---|---|---|
| B-01 | [Mock withdrawal disbursement reachable in production](./issues/B-01.md) | payments | Real withdrawals never reach Daraja B2C |
| B-02 | [Webhook signature validation skippable + unsigned legacy callback](./issues/B-02.md) | security | Anyone can forge a wallet credit |
| B-03 | [JWT secrets fall back to hardcoded values](./issues/B-03.md) | security | Admin token forgery if env unset |
| B-07 | [Unauthenticated `POST /odds/compile/:eventId`](./issues/B-07.md) | security | Anonymous DB/Redis abuse |

## P1 — Launch-blocking (core journey, ops, hardening)

| # | Issue | Area | Why it blocks |
|---|---|---|---|
| B-06 | [Core frontend pages missing](./issues/B-06.md) | frontend | Deposit → bet funnel hits a 404 |
| B-11 | [Bet-slip split-brain (two stores)](./issues/B-11.md) | frontend | Main betting page has no persistence/limits |
| B-10 | [Settlement worker has no DLQ](./issues/B-10.md) | settlement | Settlement failures lost silently; bet stuck `ACCEPTED` |
| B-04 | [No rate limiting on auth endpoints](./issues/B-04.md) | security | Brute-force / abuse exposure |
| B-05 | [No security headers (Helmet/CSP)](./issues/B-05.md) | security | XSS / clickjacking exposure |
| B-08 | [Required API routes missing](./issues/B-08.md) | api | Admin metrics unimplemented |
| T-01 | [E2E suite + coverage gates + confirm unit green](./issues/T-01.md) | testing | Can't prove the money paths are safe |

## P2 — Required, credential-dependent / sequenced

| # | Issue | Area | Depends on |
|---|---|---|---|
| B-09 | [Bulk Technologies OTP not wired](./issues/B-09.md) | auth | Bulk Technologies credentials |
| B-12 | [Withdrawal re-authentication](./issues/B-12.md) | security | B-09 |

## Post-launch fast-follow

| # | Issue | Note |
|---|---|---|
| EPIC | [Fast-follow & doc reconciliation](./issues/EPIC-fast-follow.md) | Cashout WHT, reconciliation→BullMQ, dead-file cleanup, `any` removal, doc fixes |

---

## Verified DONE (do not re-litigate)

The audit confirmed these by code evidence — protect them with tests, don't rebuild: canonical Kenya tax formula (single source), BetSlip-before-debit FK ordering, `LedgerEntry` always transactional, `SELECT … FOR UPDATE` wallet lock, multi-layer settlement idempotency, void-leg recalculation, bet + deposit idempotency, Redis odds freshness/drift + suspension checks at acceptance, shared typed errors + financial Zod schemas, FK/WHERE indexes, CORS locked to env, no financial hard-deletes, webhook-retry DLQ.

## Sequencing notes

- **P0 first, fully.** Three of the four are money/auth forgery — nothing else matters until they're closed.
- **B-09 unlocks B-12.** Sequence OTP before withdrawal re-auth.
- **T-01 runs in parallel** but its CI checks must be green before branch protection will let anything merge — stand up CI early.
- **Doc divergences** (audit §7) are folded into the EPIC; reconcile them as you touch each area so `CLAUDE.md` stays law.

