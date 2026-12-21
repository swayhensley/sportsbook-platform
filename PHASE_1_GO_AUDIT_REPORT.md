# Sportsbook Platform — Phase 1 Final GO / NO-GO Audit

**Date:** 2026-06-20 · **Audited commit:** `e51c0f1` (current `origin/main`) · **Method:** full suite + e2e + read-only inspection. Every claim is a passing guard test, file+line, or command output.

> **Premise correction:** the task states "B-16/B-09/B-12/B-15 all merged." **B-15 (#50) is NOT merged** — `origin/main` is at `e51c0f1`, which lacks it. Also, a post-audit feature commit `e51c0f1` ("dynamic sport ingestion", rewrote home components + odds) is on main; the suite + e2e are green on it.

---

## 1. VERDICT

### (a) CODE READINESS: **NO-GO** (single cause, mechanically resolvable)

13 of 14 blockers are CLOSED and INTACT on main with green guard tests; suites and e2e are fully green (API 201/201, web 62/62, e2e 4/4 @ retries=0, 100% branch on bet/settlement/wallet). The **only** failure: **B-15 is not on main** — casino webhooks still mount at the legacy `/api/webhooks` ([index.ts:139](apps/api/src/index.ts#L139)), the `/odds/event/:eventId` duplicate still exists, and RT-7..12 are absent. B-15 is **complete and CI-green in PR #50** (verified previously) — it just hasn't been merged. **Merging #50 flips code readiness to GO.** Second item: the §11.2 **ledger sum-to-zero reconciliation invariant is NOT-RUN** (no such script/test) — a pre-launch gate, below.

### (b) GO-LIVE READINESS: **BLOCKED** — 4 operational gates OPEN

Even once code is GO, real-money launch is blocked on external prerequisites (Step 4): **Daraja production credentials**, **Smile Identity KYC wiring**, **production domain value**, and **branch ruleset enforcement**. All OPEN.

---

## 2. Blocker confirmation table

**FAIL (listed first):**

| Blocker | Status | Evidence |
|---|---|---|
| **B-15** route canonicalization | ❌ **FAIL on main** | `index.ts:139` casino at `/api/webhooks` (not `/api/v1`); `odds.ts` still has `GET /event/:eventId` (grep count 2); `route-table.test.ts` has 0 RT-7..12. **Done & green in unmerged PR #50** — merge to resolve. |

**PASS:**

| Blocker | Status | Guard evidence (from `pnpm test:coverage`, serial) |
|---|---|---|
| B-01 single withdrawal route | ✅ PASS | `RT-1` ok 100 (`/withdraw`→404); no mock in `payment.service.ts` (grep clean) |
| B-02 webhook signatures | ✅ PASS | `WH-01` ok, `WH-02` ok (no-sig/invalid-sig → 401, wallet unchanged) |
| B-03 requireEnv/JWT | ✅ PASS | `B-03 requireEnv` ok 51/52/53; `config.ts` 7× `requireEnv`, no hardcoded secrets |
| B-04/04a rate limits | ✅ PASS | `RL-1` login ok 87, `RL-2` OTP ok 88, `RL-3` deposit ok 89, `WR-1/WR-2` live withdrawal ok 127 |
| B-05 helmet | ✅ PASS | `SH-1` ok 106, `SH-2` ok 107 (HSTS prod) |
| B-07 odds-compile guard | ✅ PASS | `OC-1/2/3` ok 67/68/69 (401 anon / 403 player / admin passes) |
| B-08 admin metrics/bets + single payments prefix | ✅ PASS | `AM-1`/`AM-2` ok; `RT-4/5/6` ok 103/104/105 (legacy→404, canonical→401) |
| B-10 settlement DLQ | ✅ PASS | `SD-1` ok (final failure → `SettlementDlqEntry`) |
| B-11 single bet-slip store + single placement path | ✅ PASS | `lib/store.ts` exports only `useAuthStore`; one `useBetSlipStore` (`store/betSlip.store.ts`); `placeBet` defined once (`lib/api/bets.api.ts:18`), called only by `usePlaceBet.ts:95` |
| B-13 risk route guards | ✅ PASS | `RG-1` ok 94, `RG-5` ok 98 (exposure/check → 401) |
| B-16 Redis connect awaited | ✅ PASS | `CS-1/CS-2/CS-3` ok 90/91/92; `index.ts` awaits `connectRedis` before `app.listen` |
| B-09 SmsProvider + fake + OTP@registration | ✅ PASS | `TO-1`/`TO-2` ok 72/73, "factory always uses fake in test" ok 80, "register requires+verifies OTP" ok 12 — **no test path hits real SMS** |
| B-12 withdrawal OTP step-up | ✅ PASS | `RA-1` (no OTP→401, no debit), `RA-2` (wrong→reject, no debit), `RA-3` (valid→202+debit+B2C), `RA-4` (below→no OTP) all ok |

---

## 3. §11.2 pre-production checklist

| Item | Status | Evidence |
|---|---|---|
| Full API + web suite green, zero skips | ✅ PASS | API `# tests 201 / pass 201 / fail 0 / skipped 0`; web `Tests 62 passed`. **Concurrency: serial (`--test-concurrency=1`** in `run-tests.mjs` — T-04 workaround for the shared-DB race). |
| Branch coverage bet/settlement/wallet | ✅ PASS | c8: `bet.service.ts` 100, `settlement.service.ts` 100, `wallet.service.ts` 100 (stmts/branch/funcs/lines all 100) |
| E2E happy path @ retries=0 | ✅ PASS | `playwright --retries=0` → **4 passed** (Happy Path 23.0s) on `e51c0f1` (home rewrite intact) |
| Real-DB tests for every financial path | ✅ PASS | `bet-placement.integration` (atomic debit), `settlement.integration` + `acca-settlement.integration`, `withdrawal.integration` (debit), `withdrawal-reauth.integration` (OTP step-up) |
| No secrets in code; requireEnv; .env.example complete | ✅ PASS | `config.ts` 7× `requireEnv` (JWT×2, 3 webhook secrets, …); B-03 guards green; `.env.example` present with prod SWAP checklist |
| Security headers + rate limits on auth/OTP/payment/withdrawal | ✅ PASS | helmet `SH-1/2`; `RL-1/2/3` + `WR-1/2` |
| Ledger sums to zero (reconciliation) | ⬜ **NOT-RUN** | See §4 |

---

## 4. Ledger integrity

**NOT-RUN — no sum-to-zero script/test exists.** The ledger is **single-entry per user** (wallet balance = Σ that user's `LedgerEntry` amounts; no operator/float counter-entry), so a system-wide "entries sum to zero" invariant is neither implemented nor asserted. What **does** exist: `ReconciliationService` ([reconciliation.service.ts:33](apps/api/src/services/reconciliation.service.ts#L33)) reconciles **provider transactions ↔ ledger** (e.g. every SUCCEEDED deposit must have a `DEPOSIT` ledger entry; withdrawal hold/reversal consistency), proven by `H4` (`hardening.integration.test.ts` — detects `MISSING_LEDGER_ENTRY`). The double-entry "no money created/destroyed across placed+settled bets" invariant is **not** covered.
**→ Pre-launch gate:** add a reconciliation harness that places+settles a representative bet set and asserts conservation (and/or introduce operator counter-entries if true double-entry is intended per CLAUDE.md §6.1).

---

## 5. Operational / go-live gates (§12) — status only

| Gate | Status | Evidence |
|---|---|---|
| M-Pesa Daraja PRODUCTION creds (STK + B2C) | 🔴 OPEN | `.env.example`: `DARAJA_CONSUMER_KEY=CHANGE_ME` (l.35), `DARAJA_B2C_SHORTCODE=CHANGE_ME` (l.50) — placeholders; prod SWAP checklist unfilled |
| Smile Identity KYC | 🔴 OPEN | `.env.example:71-72` `SMILE_PARTNER_ID`/`SMILE_API_KEY` **commented out** — not wired. Note: withdrawals require `VERIFIED` status (KYC gate exists), but nothing **sets** it without Smile → withdrawals are unreachable in prod until wired |
| Production domain + CORS lockdown | 🟡 OPEN (mechanism READY) | CORS is allowlist-based, **no wildcard** (`config.ts:133`, `index.ts:97-103` rejects non-allowlisted origins). But `CORS_ORIGIN=https://sportsbook.example` is a placeholder (docs use `sportsbook.example`); set the real prod domain + DNS/TLS |
| Branch ruleset (required checks + reviewers) | 🔴 OPEN | `gh api …/branches/main/protection` → **404 Not Found** — no branch protection; required CI checks and reviews are not enforced (PRs merge straight to main) |

---

## 6. Fast-follows (non-blocking, post-launch)

- **GGR definition** — `admin.service.ts` GGR mixes placed-stakes (today) vs settled-payouts (today) cohorts; align to one settlement basis.
- **TanStack Query migration** — wallet/bets/event pages use raw `fetch`+`useEffect` (CLAUDE.md §7).
- **T-04** — restore parallel tests via per-fixture DB isolation (so `--test-concurrency=1` can be dropped); root cause is `admin-api.integration`'s "bets today" global aggregate racing other files.
- **Dead `routes/bets.ts`** — not mounted in `index.ts`; delete to avoid confusion.
- **Settlement-DLQ alerting** — DLQ persists failures (B-10) but nothing pages on growth.
- **Node-20 action bump** / CI hygiene; also `DALT-02` (#38, BullMQ worker on missing Redis) still OPEN — low risk in prod (config requires `REDIS_URL`), but close it.

---

## Bottom line

**Code is one merge away from GO:** all 14 hardening blockers are implemented and green; the audited `main` fails only because **B-15 (#50) is unmerged**. Merge #50 and add the ledger conservation harness, and code is GO. **Real-money launch remains BLOCKED** on four operational gates: **Daraja production credentials, Smile Identity KYC wiring, the production domain/CORS value, and a branch-protection ruleset.** None are code; all must be closed before go-live.
