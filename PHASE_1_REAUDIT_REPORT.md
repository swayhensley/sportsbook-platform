# Sportsbook Platform — Phase 1 Launch Re-Audit

**Date:** 2026-06-19 · **Branch audited:** `fix/e2e-ci-green` · **Method:** ground-truth only (code, guard tests, command output). The original audit was treated as stale.

**Test environment:** Postgres 15 + Redis 7 (Docker, matching CI), migrations deployed, full suites run locally.

---

## 1. GO / NO-GO

### ❌ NO-GO

All ten prior B-0x/regression fixes are **still intact** (no reverts — every guard test passes), so the platform's financial and security hardening did not silently regress. But Phase 1 is not launch-ready: the **E2E happy path fails on a cold start** (first request 500s on a Redis/rate-limiter race), **two dead links break the core funnel** (the insufficient-funds *Deposit* CTA and the confirmation *View My Bets* button both 404), **withdrawal re-authentication (B-12) is entirely missing** in violation of CLAUDE.md §5, **OTP (B-09) is still a 501 stub** with no SMS provider, and **route canonicalization (B-15) is unresolved** — odds/risk/auth/wallets/games still triple-mount. None are deep, but each is a real Phase 1 gate.

---

## 2. Regression Re-Verification

Every prior fix was re-verified by running its guard test **and** grepping the live code. **No regressions found** — all PASS.

| ID | Claim | Verdict | Evidence |
|----|-------|---------|----------|
| **B-01** | One withdrawal route → Daraja B2C; no mock disburse/`setTimeout`/`requestWithdrawal` mock in payment.service; RT-1 `/withdraw`→404 | ✅ PASS | `route-table.test.ts` RT-1 ok 87 (404), RT-2 ok 88 (401). Grep: no `disburseWithdrawal`; only real `requestWithdrawal` in `services/withdrawal.service.ts:62` and called at `routes/payments/withdrawal.route.ts:83`. `withdrawal.integration` B/C/D/E/F/G all green (ok 115-119). |
| **B-02** | Webhooks verify signatures unconditionally (no `if (secret)`); no legacy callback | ✅ PASS | `mpesa.route.ts:44`, `results.route.ts:47`, `mpesa-b2c.route.ts:44` all `if (!verifyToken(provided, secret)) → 401` — unconditional. `webhook-signatures.integration` WH-01/WH-02 green (ok 113). No legacy unsigned handler. |
| **B-03** | `requireEnv` for JWT + webhook secrets; no `default-…-secret` fallback | ✅ PASS | `config.ts:154-165` `requireEnv("JWT_ACCESS_SECRET"/…/RESULT_WEBHOOK_SECRET)`. Grep for `default-*-secret`/`\|\| "…secret"` = empty. `config.test.ts` requireEnv tests ok 50-52. |
| **B-04 / B-04a** | Rate limits on login/register/OTP/deposit **and** the live `/withdrawal` route | ✅ PASS | RL-1 login, RL-2 otp, RL-3 deposit (ok 77-79); **WR-1/WR-2** on live `POST /withdrawal` (ok 114, userId-keyed). `withdrawal.route.ts:54-60` applies `makeRedisRateLimit` after auth. |
| **B-05** | `@fastify/helmet` registered | ✅ PASS | `index.ts:41` helmet w/ CSP `default-src 'none'`, frame-ancestors none, HSTS prod-only. `security-headers.test.ts` SH-1/SH-2 ok 93-94. |
| **B-07** | `POST /odds/compile/:eventId` guarded | ✅ PASS | `odds-compile-guard.test.ts` OC-1 401 anon, OC-2 403 player, OC-3 admin passes (ok 66-68). |
| **B-13** | risk.ts routes guarded | ✅ PASS | `risk-route-guards.test.ts` RG-1..6 ok 81-86 (exposure/profile admin-only, `/risk/check` authed). |
| **B-10** | Settlement final-failure writes DLQ + retry path | ✅ PASS | `settlement-dlq.integration.test.ts` SD-1 writes `SettlementDlqEntry`, SD-2 no entry while retries remain (ok 95). Webhook DLQ H3 ok 55. Migration `20260616000000_add_settlement_dlq` applied. |
| **B-08** | admin `/metrics` + `/bets` exist & admin-guarded; payments single prefix | ✅ PASS (with caveat) | `adminMetricsRoute`/`adminBetsRoute` require `requireAdmin` (`metrics.route.ts:12`). RT-4/RT-5 legacy→404, RT-6 canonical→401 (ok 90-92). AM-1/AM-2 metrics recompute green. **⚠ GGR caveat below.** |
| **B-11** | One bet-slip store; one placement path | ✅ PASS | `lib/store.ts` exports **only** `useAuthStore` (line 19). Single `useBetSlipStore` (`store/betSlip.store.ts:103`) used everywhere. `placeBet` defined once (`lib/api/bets.api.ts:18`), called only by `usePlaceBet` hook (`usePlaceBet.ts:102`); components call `usePlaceBet().mutate()`. `betSlip.store.test.ts` 100% branch. |

**⚠ B-08 GGR formula caveat (flagged, not a blocker):** `admin.service.ts:81-83` computes `ggrToday = stakesToday − payoutsToday`, where `stakesToday` is stakes of bets **placed** today but `payoutsToday` is payouts **settled** today — two different bet cohorts. This is a known operational-metric simplification (the code comment acknowledges it) and does not affect the ledger; fix post-launch.

---

## 3. Remaining Launch Blockers (ordered)

1. **E2E happy path 500 on cold start (Redis rate-limiter race)** — *area: ops/api.*
   First request after boot returns `500 {"error":"Stream isn't writeable and enableOfflineQueue options is false"}`; the next request returns 201. Root cause in §5. Locally the happy path (first test) fails; CI masks it with `retries: 2` (warm retry passes), so CI may show green while the bug is live.
   **Fix:** in `redis.ts` connect the client in all environments (remove the `NODE_ENV !== "test"` gate on `redis.connect()`), or `await` a redis warm-up/ping before `app.listen()`, or pass the rate-limit store a client with `enableOfflineQueue: true`. Don't wire `@fastify/rate-limit` to an unconnected lazy client.

2. **Two dead links in the core funnel** — *area: frontend.*
   - `components/betting/BetSlipPanel.tsx:189` — insufficient-funds **Deposit** CTA → `/account/deposit`, which **does not exist** (deposit lives at `/account/wallet`). 404 at the exact moment a user needs to top up.
   - `app/bets/confirmation/page.tsx:157` — **View My Bets** → `/bets`, which **does not exist** (My Bets is `/account/bets`). 404 right after bet placement.
   No `next.config.ts` rewrites rescue these. Worse, `components/betting/betting.test.tsx:609,822` assert the broken hrefs, so the unit suite enshrines the bug.
   **Fix:** point CTAs at `/account/wallet` and `/account/bets` (or add the canonical §3.5 routes / rewrites), and update the asserting tests.

3. **Withdrawal re-authentication missing (B-12)** — *area: security/financial.*
   CLAUDE.md §5 mandates password/OTP confirmation for withdrawals above KES 5,000. Grep of `withdrawal.service.ts` + `withdrawal.route.ts` for reauth/password/otp/threshold/`5000` = none. No env var (`.env.example` has no withdrawal-reauth threshold). Withdrawals debit immediately with no step-up auth.
   **Fix:** add a configurable threshold + step-up (password or OTP) check before debit in the withdrawal flow; add a guard test.

4. **OTP / SMS provider not wired (B-09)** — *area: auth.* (Issue #31 open)
   `routes/auth.ts:200,227` — `POST /auth/otp/send` and `/auth/otp/verify` return **501** ("pending B-09"). No `SmsProvider` interface anywhere in `apps/api`/`packages/shared`, no Africa's Talking client, no `AT_*`/`SMS_*` vars in `.env.example`. Registration has no phone verification (OTP was reverted in PR #17).
   **Fix:** define an `SmsProvider` interface + test fake, wire an Africa's Talking adapter behind it, implement the two routes, add creds to `.env.example`.

5. **Route canonicalization not done (B-15)** — *area: api.* (Issue #34 open)
   `index.ts:112-131` mount odds/risk/auth/wallets/games at **three** prefixes (`/`, `/api`, `/api/v1`); casino-webhooks double-mount (`:117` `/webhooks`, `:149` `/api/webhooks`). ADR-0001 calls for a single `/api/v1` scheme. Only payments/catalog/bets/admin are single-prefixed. The legacy mounts widen attack surface and re-create the `/api` vs `/api/v1` divergence that caused prior bugs.
   **Fix:** drop the `/` and `/api` mounts; serve everything under `/api/v1`; add a route-table guard asserting legacy prefixes 404.

---

## 4. §11.2 Pre-Production Checklist

| Item | Status | Evidence |
|------|--------|----------|
| All unit tests passing (0 failures, 0 skips) | ✅ PASS | API: **183/183**, 0 fail, 0 skip. Web (Vitest): **62/62**, 0 fail, 0 skip. (Plus typecheck 6/6, lint 6/6 warnings-only.) |
| E2E happy path passing | ❌ FAIL | `playwright test`: **3 passed / 1 failed**. Happy path fails — registration 500 on cold first request (§5). Error paths (insufficient funds, odds drift, suspended market) pass. |
| Load test: 50 concurrent placements, P99 < 400ms | ⬜ NOT-RUN | No load harness in repo. |
| Wallet reconciliation: 100 bets, ledger sums to zero | ⬜ NOT-RUN | Reconciliation job + `ReconciliationDiscrepancy` model exist; the 100-bet reconciliation test is not present/run. Double-entry covered indirectly by `wallet.service.ts` 100% branch. |
| Tax calculation audit: 10 bets, BCLB exactness | 🟡 PARTIAL | No standalone 10-bet audit, but `bet.service.ts` tax path at **100% branch** in unit tests. |
| M-Pesa webhook dup = single credit | ✅ PASS | `mpesa.service.test` idempotency + B2C "D — duplicate callback no-op" (ok 116). |
| Odds-changed → client warns before API call | ✅ PASS | E2E "Odds Change Warning: odds drift triggers warning prompt" passed. |
| Network failure → slip stays intact on 500 | ⬜ NOT-RUN | No explicit guard; insufficient-funds error path is tested instead. |
| Coverage thresholds (§11.1: 100% branch bet/settlement/wallet) | ✅ PASS | c8 check passed: `bet.service.ts`, `settlement.service.ts`, `wallet.service.ts` = **100/100/100/100**. Web thresholds (`betSlip.store` 100% branch, `OddsButton` 90%) enforced in `vitest.config.ts` and met. |

---

## 5. E2E Build / Run Failure

### Verbatim output

Secondary, local-only issue (Playwright pkg `1.61.0` updated but browser cache stale):
```
Error: browserType.launch: Executable doesn't exist at
/home/termito/.cache/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell
Looks like Playwright was just installed or updated.
Please run the following command to download new browsers:
    pnpm exec playwright install
```
After `pnpm exec playwright install chromium`, the real failure surfaced — cold-start register 500:
```
=== FIRST register (cold) ===
{"success":false,"error":"Stream isn't writeable and enableOfflineQueue options is false"}
HTTP=500
=== SECOND register (cold) ===
{"success":true,"user":{...}}
HTTP=201
```
Playwright result: `1 failed` (Happy Path, `betting-funnel.spec.ts:96`) `/ 3 passed`. Failure assertion:
```
Error: expect(page).toHaveURL(/\/auth\/register\/confirmed/)
  14 × unexpected value "http://localhost:3000/auth/register"
```
API log: `POST /api/v1/auth/register → 500` in 12ms on req-4 (first), then `200/201` on every subsequent register.

### Root cause
`@fastify/rate-limit` is registered with the ioredis client as its store (`index.ts:59-61`, `...(redis ? { redis } : {})`). That client (`redis.ts:4-11`) is created `lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 0`, and **`redis.connect()` is only called when `NODE_ENV !== "test"`** (`redis.ts:13`). So under `NODE_ENV=test` the client is never explicitly connected; the first request that consults the rate-limiter issues a Redis command before the lazy connection is up, and with `enableOfflineQueue: false` ioredis throws *"Stream isn't writeable…"* → 500. The connection establishes asynchronously, so every later request succeeds. The E2E happy path is the first test → it eats the 500. CI's `retries: 2` warm-retries past it, which is why CI can look green while the defect is real.

Note: even in production this is a latent race — `redis.connect()` (`redis.ts:17`) is fire-and-forget (not awaited before `app.listen`), so the first request(s) after a deploy could 500 the same way until the connection lands.

### Classification
- **Primary: CODE/config bug** (env-conditional connection logic × rate-limit store on an unconnected lazy client). Not a missing dep.
- **Secondary: ENVIRONMENT** (stale Playwright browser cache; resolved by `playwright install`; would not occur in CI, which installs browsers per run).

### Proposed fix (do NOT apply — scope as its own task)
Connect Redis deterministically before serving: drop the `NODE_ENV !== "test"` gate so `redis.connect()` (with the existing `error` listener) runs in all envs, **and** `await` readiness (or a `ping`) before `app.listen()`. Alternatively give the rate-limit store a client with `enableOfflineQueue: true`. Then re-run E2E with `retries: 0` locally to confirm the happy path passes cold.

---

## 6. Dimension Scorecard

| Dimension | Status | One-line |
|-----------|--------|----------|
| Financial integrity | 🟡 PARTIAL | Double-entry, tax, idempotency, settlement all 100% branch & green; **withdrawal re-auth (B-12) missing**; GGR cohort-mix caveat. |
| Security | 🟡 PARTIAL | helmet, rate limits, auth guards, unconditional webhook sigs, `requireEnv` all solid; held back by missing step-up auth and triple-mounted routes. |
| API | 🟡 PARTIAL | Routes guarded & tested; but **B-15 triple-mount unresolved** and **OTP routes are 501 stubs**. |
| Frontend | 🟡 PARTIAL | Pages render & fetch live data; **two dead funnel links**, no canonical `/account/deposit` or `/bets`, and raw `fetch`+`useEffect` instead of TanStack Query (§7). |
| Testing | ✅ DONE (1 gap) | Unit/integration green, coverage thresholds enforced & met; the lone gap is the flaky E2E happy path (blocker #1). |
| Ops | 🟡 PARTIAL | CI pipeline, settlement+webhook DLQs, reconciliation job present; Redis connect race (§5), BullMQ DALT-02 (#38 open), prod creds pending. |

---

## 7. Verified-DONE (genuinely works, with guard-test proof)

- **No mock withdrawal path; real Daraja B2C only** — RT-1/RT-2 + `withdrawal.integration` B/C/D/E/F/G (incl. KYC-required, hold-reversal, dup-callback no-op).
- **Fail-closed webhook signatures** — WH-01/WH-02; unconditional checks across all three webhook routes.
- **No hardcoded secrets** — `requireEnv` for all JWT/webhook secrets; requireEnv tests green.
- **Rate limiting incl. live withdrawal** — RL-1/2/3 + WR-1/WR-2.
- **Security headers** — SH-1/SH-2 (CSP, frameguard, prod HSTS).
- **Odds recompile & risk routes guarded** — OC-1/2/3, RG-1..6.
- **Settlement + webhook DLQ** — SD-1/SD-2, H3, with migration applied.
- **Admin metrics/bets admin-guarded; payments single-prefix** — AM-1/AM-2, RT-4/5/6.
- **Single bet-slip store & single placement path** — store consolidation + `betSlip.store` 100% branch; `placeBet` reachable only via `usePlaceBet`.
- **100% branch coverage on bet/settlement/wallet services** — c8 check enforced and met.
- **Idempotent M-Pesa deposits; odds-change warning** — webhook dup no-op + E2E odds-drift prompt.

---

## 8. Fast-Follow (post-launch, non-blocking)

- **GGR formula** — align numerator/denominator to one cohort (settled basis) — `admin.service.ts:81-83`.
- **Frontend data layer** — migrate `/account/wallet`, `/account/bets`, event-detail pages from raw `fetch`+`useEffect` to TanStack Query per CLAUDE.md §7.
- **Remove debug logging** — `lib/api/bets.api.ts:23` and the uncommitted `hooks/usePlaceBet.ts` debug `console.error`/log left from the e2e debugging commits.
- **Dead code** — `routes/bets.ts` is imported nowhere (only `bets.v1.ts` + `bets/place.route.ts` are mounted); delete to avoid confusion.
- **Smile Identity KYC** — `SMILE_*` vars are commented out in `.env.example`; no integration. KYC status is *checked* (withdrawal requires it) but nothing *sets* it. Wire before real-money KYC enforcement.
- **Lint warning** — `<img>` → `next/image` (`apps/web`).
- **Production creds & domain** — Daraja prod (`DARAJA_*=CHANGE_ME`), domain/CORS (`sportsbook.example` in env vs `sportsbook.example` in docs) — operational deploy-time gates per CLAUDE.md §12; track to closure but expected open pre-deploy.

---

*All claims above are backed by command output / file+line from the current `fix/e2e-ci-green` tree. Items marked NOT-RUN had no harness in-repo and were not fabricated.*
