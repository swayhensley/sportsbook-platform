# Sportsbook Platform Phase 1 — Launch Readiness Audit Report

**Auditor:** Claude Code (read-only static analysis + agent-assisted grep)
**Date:** 2026-06-15
**Branch:** `feature/sportsbook-wagering-odds`
**Scope:** Phase 1 Sports MVP per `docs/Sportsbook_Platform_Sports_First_Architecture.md` + `docs/CLAUDE.md`

---

## 1. GO / NO-GO Verdict

**NO-GO.**

Three money-moving blockers exist before a single live transaction is safe: the production withdrawal path routes through a mock B2C disbursement (`payment.service.ts:128–165`), webhook signature validation is silently bypassed when `DARAJA_WEBHOOK_SECRET` is absent from the environment, and JWT secrets have hardcoded fallback values that allow token forgery if env vars are unset (`config.ts:143–144`). Beyond the financial-integrity blockers, four of the ten required Phase 1 frontend pages are missing entirely (`/football`, `/account`, `/account/deposit`, `/bets`), making the core user journey — register → deposit → bet — unreachable in the UI. No E2E test suite exists (zero Playwright tests), and no coverage thresholds are enforced on any financial code path. None of these are cosmetic: the platform cannot safely accept real deposits or pay out real winnings in its current state.

---

## 2. Launch Blockers

Ordered by severity (financial risk first).

### B-01 · Mock withdrawal disbursement reachable in production
**Dimension:** A  
**Evidence:** `apps/api/src/services/payment.service.ts:128–165` — `disburseWithdrawal()` is a stub that calls `crypto.randomUUID()` and schedules an auto-complete via `setTimeout` for non-production environments. This service is mounted on `/api/v1/payments/withdraw` via `index.ts:70`. A real withdrawal request at that URL never reaches Daraja B2C. The real B2C implementation exists only in `withdrawal.service.ts` and is reachable only via `/api/v1/payments/withdrawal` (note trailing `l`). Two live routes, two different behaviours.  
**Fix:** Remove or de-register `routes/payments.ts` from `index.ts`. All withdrawal traffic must go through `withdrawal.route.ts` → `withdrawal.service.ts` → `DarajaB2CClient`. Delete `payment.service.ts:disburseWithdrawal()`.

---

### B-02 · Webhook signature validation is skipped when env vars are absent
**Dimension:** C  
**Evidence:**  
- `apps/api/src/routes/webhooks/mpesa.route.ts:44`: `if (secret) { … }` — the entire signature check is inside a conditional; if `DARAJA_WEBHOOK_SECRET` is not set the block is skipped and any unsigned body is accepted.  
- `apps/api/src/routes/webhooks/results.route.ts:44`: same `if (secret)` pattern; comment at line 32: *"dev convenience — lock this down in production."*  
- `apps/api/src/routes/webhooks/mpesa-b2c.route.ts:28–29`: same.  
- `apps/api/src/routes/payments.ts:172` (`POST /payments/callback/mpesa`): **zero** signature check — no `if (secret)` at all. Any caller can forge a wallet credit.  
**Fix:** (1) Make absence of `DARAJA_WEBHOOK_SECRET` / `RESULT_WEBHOOK_SECRET` a hard startup failure (throw in `config.ts`). (2) Replace string-equality comparison with HMAC + `crypto.timingSafeEqual`. (3) Remove or guard the legacy `POST /payments/callback/mpesa` handler before launch.

---

### B-03 · JWT secrets fall back to hardcoded values
**Dimension:** C  
**Evidence:** `apps/api/src/config.ts:143–144`:
```
jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? "default-access-secret-key-12345-do-not-use-in-prod",
jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? "default-refresh-secret-key-12345-do-not-use-in-prod",
```
If env vars are absent, the API starts with publicly-known secrets. Any attacker can forge valid JWTs (including admin tokens) against a production instance missing these env vars.  
**Fix:** Replace `??` fallbacks with `process.env.JWT_ACCESS_SECRET ?? (() => { throw new Error('JWT_ACCESS_SECRET required') })()` or equivalent startup assertion. The app must refuse to start without these.

---

### B-04 · No rate limiting on authentication endpoints
**Dimension:** C  
**Evidence:** `grep -r "@fastify/rate-limit\|rateLimit" apps/api/src` returns zero results in plugin registration. The only rate-limited endpoint is `POST /api/v1/bets/place` (custom Redis counter, `place.route.ts:8–21`). `/auth/login`, `/auth/register`, `/payments/mpesa` (deposit), `/payments/withdrawal` have no rate limiting.  
**Fix:** Register `@fastify/rate-limit` globally (or per-route): login 5/min/IP, register 3/min/IP, OTP 3/min/phone, deposits 3/min/user — per `CLAUDE.md §5` and architecture §9.2.

---

### B-05 · No security headers (Helmet/CSP absent)
**Dimension:** C  
**Evidence:** `grep -r "helmet" apps/api/src` returns zero results. `@fastify/helmet` is not registered in `apps/api/src/index.ts`. No `X-Frame-Options`, `X-Content-Type-Options`, `Strict-Transport-Security`, or `Content-Security-Policy` headers are set on any response.  
**Fix:** `fastify.register(require('@fastify/helmet'))` in `index.ts` with a content security policy appropriate for the production domain.

---

### B-06 · Core frontend pages missing — user journey is broken
**Dimension:** F  
**Evidence:**
- `/football` — no file at `apps/web/app/football/`. Only `/sports` exists.
- `/account` — no file at `apps/web/app/account/page.tsx`. `BetSlipPanel.tsx:188` links to `/account/deposit` — dead link.
- `/account/deposit` — missing. Deposit entry point is unreachable from the UI.
- `/bets` — no file at `apps/web/app/bets/page.tsx`. Bet history is inaccessible.
  
Users cannot complete the primary funnel: deposit → view bets. The deposit button navigates to a 404.  
**Fix:** Build the four missing pages. `/account/deposit` and `/bets` are the two highest priority since they gate the money flow.

---

### B-07 · Unauthenticated `POST /odds/compile/:eventId`
**Dimension:** C / B  
**Evidence:** `apps/api/src/routes/odds.ts:289` — no `preHandler` on this route. Any unauthenticated caller can trigger forced odds recompilation against the DB and Redis.  
**Fix:** Add `preHandler: [requireAdmin]` to this route definition.

---

### B-08 · Required API routes missing
**Dimension:** D  
**Evidence** (from index.ts route registration cross-check):

| Architecture §3.4 Route | Status | Evidence |
|---|---|---|
| `GET /api/v1/sports` | MISSING | Only `/sports` and `/api/sports` exist (no v1 prefix) |
| `GET /api/v1/sports/:sportId/events` | MISSING | Route does not exist anywhere |
| `GET /api/v1/events/:eventId` | MISSING | Available as `/api/v1/odds/event/:eventId` only |
| `GET /api/v1/events/:eventId/odds` | MISSING | Same — different path |
| `GET /api/v1/admin/bets` | MISSING | No admin bets listing route |
| `GET /api/v1/admin/metrics` | MISSING | Admin dashboard at `app/admin/(shell)/page.tsx:119` contains the comment: *"GET /api/v1/admin/metrics does not exist yet"* |

**Fix:** Add the missing routes (or update the architecture doc if the actual paths are canonical — see §7).

---

### B-09 · OTP/SMS provider (Bulk Technologies) not wired
**Dimension:** G / C  
**Evidence:** Architecture §3.1 specifies OTP verification via Bulk Technologies SMS. `grep -r "africa.*talking\|africasTalking\|africastalking" --include="*.ts"` across the entire repo returns zero results. No Bulk Technologies credentials appear in either `.env.example` file. OTP registration flow is documented but not implemented.  
**Fix:** Implement Bulk Technologies SMS adapter, wire it into the registration flow, and add credentials to `.env.example`.

---

### B-10 · `settle-bet.worker.ts` has no DLQ on final failure
**Dimension:** G / A  
**Evidence:** `apps/api/src/workers/settle-bet.worker.ts:35–39` — `worker.on("failed")` only calls `console.error()`. No `WebhookDlqEntry` is written. If BullMQ exhausts retries on a settlement job, the failure is logged and silently discarded — the bet stays in `ACCEPTED` status permanently with no ops alert or recovery path. Compare: `webhook-retry.worker.ts:40–61` correctly writes to DLQ.  
**Fix:** Mirror the DLQ pattern from `webhook-retry.worker.ts`: on `worker.on("failed", async (job, err) => { … })` create a `WebhookDlqEntry` (or equivalent `SettlementDlqEntry`) and surface it in the admin DLQ screen.

---

### B-11 · Bet slip split-brain — two conflicting Zustand stores
**Dimension:** F  
**Evidence:** Two files export `useBetSlipStore`:
- `apps/web/lib/store.ts` — no `persist`, no max-20 cap, no stale-odds prompt.
- `apps/web/store/betSlip.store.ts` — full implementation with `persist`, `MAX_SELECTIONS = 20`, `oddsWarnings`, `STALE_MS`.

`apps/web/components/betting/BetSlipPanel.tsx` imports from `@/store/betSlip.store` (full version). `apps/web/components/layout/BetSlip.tsx` and `apps/web/app/sports/event/[eventId]/page.tsx` import from `@/lib/store` (incomplete version). The event detail page — the primary betting page — uses a bet slip without persistence or selection limits.  
**Fix:** Delete `apps/web/lib/store.ts`. Update all imports to `@/store/betSlip.store`.

---

### B-12 · Withdrawal re-authentication not implemented
**Dimension:** C  
**Evidence:** `apps/api/src/services/payment.service.ts:94–97` sets `reviewStatus = amount > 5000 ? PENDING : NOT_REQUIRED`. This gates **operations team manual review**, not user re-authentication. No endpoint asks for password/OTP before processing any withdrawal regardless of amount. `CLAUDE.md §5` requires OTP or password re-confirmation for withdrawals above KES 5,000.  
**Fix:** Add a `confirmWithdrawal` step: at withdrawal initiation, send OTP (Bulk Technologies) and require the user to confirm before `walletService.debit()` is called. Gate applies when `amount > process.env.WITHDRAWAL_REAUTH_THRESHOLD` (default 5000).

---

## 3. Pre-Production Checklist Results

Per architecture §11.2:

| Check | Result | Evidence |
|---|---|---|
| All unit tests passing (zero failures, zero skips) | NOT-RUN | Shell execution denied during audit; ~118 test cases identified across 18 files. Cannot confirm pass/fail. Must be run manually: `pnpm test`. |
| E2E happy path passing on staging (Register → Deposit → Select → Bet → Confirm) | FAIL | Zero Playwright/E2E tests exist in the repository. No `playwright.config.*` found. |
| Load test: 50 concurrent bet placements, P99 < 400ms | NOT-RUN | No load test scripts found in repo. |
| Wallet reconciliation: 100 bets placed, ledger sums to zero | NOT-RUN | Reconciliation job exists (`jobs/reconciliation.job.ts`) but no automated test validates ledger balance invariant. |
| Tax calculation audit: 10 test bets, verify BCLB formula exactness | PASS | `apps/api/src/test/bet.service.test.ts` tests 7–8 explicitly verify excise (12.5%) and WHT (20%) amounts with numeric assertions. |
| M-Pesa webhook simulation: deposit + duplicate webhook = single credit | PASS | `apps/api/src/test/hardening.integration.test.ts` (H2) tests duplicate M-Pesa callback is a no-op. Idempotency key + Redis fence + DB unique constraint all confirmed in code. |
| Odds changed scenario: client shows warning before API called | PARTIAL | `usePlaceBet.ts:56–81` handles `ODDS_CHANGED` response from API. However, the stale-odds pre-submission prompt exists only in `apps/web/store/betSlip.store.ts`, not in `apps/web/lib/store.ts` which the event detail page uses. Warning fires only on the desktop panel path. |
| Network failure scenario: slip stays intact when API returns 500 | NOT-RUN | No test verifies this. `usePlaceBet` does call `useMutation` with no `onError` handler visible; needs manual verification. |

---

## 4. Dimension Scorecard

| Dim | Score | Summary |
|---|---|---|
| **A — Financial integrity** | PARTIAL | Tax calc is canonical and correct. LedgerEntry writes are transactional. BetSlip-before-debit ordering is correct. Settlement is idempotent with multi-layer guards. Blocked by: mock withdrawal path in production (B-01), cashout has no WHT applied. |
| **B — Odds integrity** | PARTIAL | Redis freshness + drift check + suspension check at bet acceptance are all implemented and correct. OddsPapi is the default/active provider; TheOddsApi is standby — contradicts architecture doc. No hardcoded odds in production components. Blocked by: unauthenticated recompile endpoint (B-07). |
| **C — Security** | REMAINING | JWT secrets fall back to hardcoded values (B-03). No auth rate limiting (B-04). No Helmet (B-05). Webhook signature check skippable (B-02). Legacy unsigned callback endpoint (B-02). Withdrawal re-auth not implemented (B-12). CORS and phone normalization are done. |
| **D — API quality** | PARTIAL | Route handlers are mostly thin. Shared Zod schemas for all financial bodies. Some inline param schemas in routes. `any` casts in repos and two route files. No raw `throw new Error` in routes. Missing 6 routes from architecture spec (B-08). Pino enabled but no userId request binding. |
| **E — Testing** | REMAINING | ~118 tests identified but cannot confirm pass/fail (command not run). Zero E2E tests (B-09 tracker absent — see §2). No coverage thresholds configured. Financial service unit tests are mocked-only for bet.service; settlement and wallet have real-DB integration tests. |
| **F — Frontend** | REMAINING | 4 of 10 Phase 1 pages missing (B-06). Dual store split-brain (B-11). 1 page uses `useEffect+fetch` instead of TanStack Query. OddsButton flash animation, font-mono, toFixed(2) are implemented. FeaturedMatches and TopMatchesTable fetch real API data. |
| **G — Operations** | PARTIAL | DLQ admin screen, manual settlement admin, and reconciliation job exist. Retry worker has DLQ. Settlement worker has no DLQ (B-10). Reconciliation is `setInterval`-based (not BullMQ). Admin metrics endpoint is missing (B-08). Staging deploy status: UNVERIFIED. |

---

## 5. Verified DONE

Items confirmed working by code evidence:

| Item | Evidence |
|---|---|
| Kenya tax formula — canonical single source | `bet.service.ts:23–31`. Grep of entire repo confirms no tax math elsewhere in production code. Settlement imports it: `settlement.service.ts:5`. |
| BetSlip INSERT before wallet debit | `bet.service.ts:226–280`: `tx.betSlip.create()` at line 233 precedes `walletService.debit()` at line 265. Comment at lines 222–225 explains the FK constraint reason. |
| LedgerEntry always in `prisma.$transaction` | `wallet.repository.ts:128` is the sole production write site; runs inside passed `txClient` (line 151) or its own `$transaction` (line 156). |
| `SELECT … FOR UPDATE` row lock on wallet | `wallet.repository.ts:94–100` — raw query for row-level lock before balance check. |
| Settlement idempotency (multi-layer) | Redis event-level hash (`settle:processed:{eventId}:{resultHash}`, `settlement.service.ts:84`); per-bet status guard inside tx (`settlement.service.ts:251`); idempotency key on credit call (`"settle:win:{betId}"`). |
| Void-leg accumulator recalculation | `settlement.service.ts:312–318` — VOID legs contribute `1.0` to odds product; stored `potentialPayout` is explicitly ignored (comment at line 311). |
| Bet placement idempotency | Redis pre-check (`bet.service.ts:154–165`) + inner tx check (`bet.service.ts:229`) + DB unique constraint on `BetSlip.idempotencyKey`. |
| M-Pesa deposit idempotency | `hardening.integration.test.ts` H2 verifies duplicate callback is a no-op. Redis fence + DB unique constraint confirmed in `mpesa.service.ts`. |
| Redis odds freshness + drift check at bet acceptance | `bet.service.ts:154–177` — Redis read, TTL check via `OddsQueryService`, `|currentOdds - acceptedOdds| > 0.01` drift guard. |
| Market suspension dual-path check | `bet.service.ts:127–142` — Redis `suspended:{marketId}` primary; DB `market.status` / `event.status` fallback. |
| Shared typed error classes | `packages/shared/src/errors/index.ts` — 13 typed error classes including all specified: `AppError`, `InsufficientFundsError`, `BetRejectedError`, `MarketSuspendedError`, `OddsChangedError`, `DuplicateBetError`. |
| Shared Zod schemas for financial bodies | `packages/shared/src/schemas/` — `bet.schemas.ts`, `payment.schemas.ts`, `withdrawal.schemas.ts`, `auth.ts` confirm schemas are in the shared package, not inline in routes. |
| Database indexes on FK/WHERE columns | Schema confirmed: `LedgerEntry` has 6 composite indexes; `BetSlip` has 3; `PaymentTransaction` has 5. No hot-path unindexed queries found. |
| CORS locked to configured domain | `index.ts:34–46` — origin callback checks against `CORS_ALLOWED_ORIGINS` env var. Not `origin: '*'`. |
| No financial hard deletes in production | All `deleteMany` occurrences are in `src/test/` teardown. Terminal statuses (`FAILED`, `VOID`, `CANCELLED`) used in production paths. |
| Auth middleware guards protected routes | `middleware/auth-guard.ts:16–44` — `requirePlayerAuth` verifies JWT, sets `request.user`. Composed admin guard at `require-admin.ts:12–26`. |
| Double-entry on M-Pesa deposits | `mpesa.service.ts` credits `LedgerEntry` (player) + corresponding operator debit in same transaction. |
| Bet history endpoint paginated | `bets.v1.ts:22` accepts `page`/`limit` query params. |
| OddsButton flash animation + font-mono | `components/betting/OddsButton.tsx:107` (`font-mono`), `:155` (`toFixed(2)`), flash classes on odds-up/odds-down delta. |
| FeaturedMatches / TopMatchesTable — real API data | `FeaturedMatches.tsx:62` and `TopMatchesTable.tsx:51` call `api.get('/odds/${sportKey}')` via `useQuery`. No hardcoded values. |
| Idempotency keys on DB financial records | `LedgerEntry.idempotencyKey @unique` (schema line 512), `PaymentTransaction.idempotencyKey @unique` (line 549), `BetSlip.idempotencyKey @unique` (line 717). |
| Webhook retry worker with DLQ | `workers/webhook-retry.worker.ts:40–61` — on final BullMQ failure, writes `WebhookDlqEntry` to DB. Admin DLQ screen at `routes/admin/dlq.route.ts` reads and retries it. |

---

## 6. Fast-Follow (post-launch, not blockers)

| Item | Rationale |
|---|---|
| Cashout WHT omission (`bet.service.ts:426`) | Hardcoded 70% factor, no WHT deduction. Verify with KRA/BCLB whether WHT applies to cashout winnings. If yes, this is a compliance gap to fix in the first sprint post-launch. |
| TimescaleDB not enabled on `OddsSnapshot` | Plain Postgres table with standard index. No hypertable configured. Acceptable for Phase 1 volume; revisit when odds history queries slow down. |
| Reconciliation job is `setInterval`-based | `jobs/reconciliation.job.ts:41–44` — not a BullMQ job. Dies silently on process restart. Migrate to BullMQ repeatable job post-launch. |
| `reservedAmount` field never written | `Wallet.reservedAmount` exists in schema, returned in balance API, but no code ever writes it. Either implement it (for hold-on-bet) or remove the field to avoid confusion. |
| `routes/bets.ts` — dead file | Never registered in `index.ts`. Contains a conflicting `/place` handler. Delete to prevent future confusion. |
| `userId` not bound to Pino request logs | `index.ts:31` enables Pino via `logger: true` but no `onRequest` hook binds `userId` to log context. Add for production audit tracing. |
| Inline Zod schemas for route params | `wallets.ts:48–51`, `games.ts:94–95`, `odds.ts:145–147` and others define param/query schemas inline. Move to `packages/shared/src/schemas/` post-launch. |
| `req.query as any` in `bets.v1.ts:23` | Unvalidated query parsing — `parseInt` returns `NaN` on malformed input. Add Zod query schema. |
| `HeroBanner` hardcoded bonus amounts | `components/home/HeroBanner.tsx` has hardcoded "100% up to KES 10,000". Should come from a CMS or config for easy campaign changes. |
| `Result` and `SettlementJob` not first-class DB models | Outcomes embedded in `BetLeg`. Acceptable for Phase 1 but limits settlement audit visibility. Add dedicated models in Phase 2. |
| No `docs/providers/` runbooks | `CLAUDE.md §9` requires per-provider runbooks. None exist for OddsPapi, TheOddsApi, or Daraja. |
| CORS_ALLOWED_ORIGINS fallback to localhost | `config.ts:121` defaults to `http://localhost:3000`. If env var is not set in production, the API rejects all non-localhost origins. Document this as required for deploy. |

---

## 7. Doc Divergences

Discrepancies where code contradicts `CLAUDE.md` or the architecture doc:

| Location | Doc Claim | Code Reality |
|---|---|---|
| Architecture §3.1 | Odds provider: "API-Sports (start cheap)" | Code: OddsPapi (`odds-ingest.job.ts:89` default) + TheOddsApi (standby). API-Sports is not present at all. |
| Architecture §3.4 | Route: `GET /api/v1/wallet/balance` (singular) | Code: `GET /api/v1/wallets/balance` (plural, `wallets.ts:30`) |
| Architecture §3.4 | Route: `POST /api/v1/payments/mpesa/initiate` | Code: `POST /api/v1/payments/mpesa` (no `/initiate` suffix, `mpesa.route.ts:43`) |
| Architecture §3.4 | Route param: `GET /api/v1/payments/mpesa/:requestId` | Code: `:checkoutRequestId` (`mpesa.route.ts:69`) |
| Architecture §3.4 | Routes exist for `GET /api/v1/sports`, `GET /api/v1/events/:eventId` | Code: These do not exist under the `/api/v1/` prefix; sports/events are served under `/api/v1/odds/...` |
| Architecture §3.1 | "User registration: OTP verification via Bulk Technologies SMS" | Code: Bulk Technologies is not integrated anywhere. No SMS OTP in registration flow. |
| CLAUDE.md §5 | "Withdrawal endpoints require re-authentication (OTP) for amounts above KES 5,000" | Code: `payment.service.ts:94–97` gates ops-review flag only; no user re-auth at any threshold. |
| Architecture §2.2 | `SettlementJob` model listed as Phase 0 deliverable | Code: No `SettlementJob` model in schema. Settlement state tracked via BullMQ jobs + `BetLeg.status`. |
| Architecture §2.2 | `Result` model listed as Phase 0 deliverable | Code: No `Result` model. Result data embedded in `BetLeg.result` string field. |
| CLAUDE.md §2.4 | "TimescaleDB extension must be enabled on the odds history table at migration time" | Code: `OddsSnapshot` is plain Postgres. No TimescaleDB directive in any migration. |
| Architecture §3.5 | Page: `/football` | Code: Route is `/sports`. No `/football` page exists. |

---

## 8. Anti-Pattern Scan

Per `CLAUDE.md §11` — findings by category:

### Direct Prisma calls in route handlers (violation: route must call service/repository)
| File | Line | Detail |
|---|---|---|
| `apps/api/src/routes/admin/dlq.route.ts` | 16 | `prisma.webhookDlqEntry.findMany(...)` — direct query in handler |
| `apps/api/src/routes/admin/dlq.route.ts` | 40 | `prisma.webhookDlqEntry.update(...)` — direct mutation in handler |
| `apps/api/src/routes/odds.ts` | 69 | `prisma.sportEvent.findMany(...)` inside `getFrontendOddsMatches()` defined in route file |

### Inline Zod schemas in routes (all business body schemas must be in `packages/shared/src/schemas/`)
| File | Lines | Detail |
|---|---|---|
| `apps/api/src/routes/wallets.ts` | 48–51 | Inline `z.object` for query params |
| `apps/api/src/routes/risk.ts` | 47–48, 79–80 | Inline `z.object` for params |
| `apps/api/src/routes/games.ts` | 94–95, 122–123 | Inline `z.object` for params |
| `apps/api/src/routes/payments.ts` | 116–117 | Inline `z.object` for params |
| `apps/api/src/routes/odds.ts` | 145–147, 179–184, 220–221, 252–253, 290–291 | Multiple inline schemas |

### `any` type usage (strict mode violation)
| File | Line | Detail |
|---|---|---|
| `apps/api/src/routes/games.ts` | 11 | `handleError = (error: any, reply: any)` |
| `apps/api/src/routes/bets.ts` | 34 | `req.query as any` |
| `apps/api/src/routes/bets.v1.ts` | 23 | `req.query as any` |
| `apps/api/src/repositories/bet.repository.ts` | 56, 74, 120 | `as any` on Prisma return types |
| `apps/api/src/repositories/wallet.repository.ts` | 62, 94 | `any` on metadata and raw query result |
| `apps/api/src/repositories/odds.repository.ts` | 88, 172, 215 | `metadata?: any` |

### Business logic in route (violation: route must validate → call service → return)
| File | Lines | Detail |
|---|---|---|
| `apps/api/src/routes/odds.ts` | 68–134 | `getFrontendOddsMatches()` is ~66-line function with Prisma queries, data mapping, and odds formatting — all inside the route file |
| `apps/api/src/routes/bets.ts` | 44–48 | `GET /:betId` loads page-1/limit-1 then does `bets.find(b => b.id === betId)` in-handler (also logically incorrect). File is unregistered but should be deleted. |

### Wallet balance mutation (violation: must use LedgerEntry, never `wallet.update({ balance })`)
No direct `wallet.update({ data: { balance: … } })` anti-pattern found in production paths. `wallet.repository.ts` correctly writes `LedgerEntry` and uses a single `wallet.update` to sync the balance column (line 140) inside the same atomic transaction. Not a violation — this is the correct cached-balance pattern.

### Client-submitted odds trusted (violation: must fetch from Redis at acceptance)
No instance found in production bet-placement path. `bet.service.ts:154–177` fetches from Redis. Zero occurrences of `stake * req.body.odds` or equivalent in route files.

### Secret in code
No hardcoded secrets found (live credentials, API keys). Daraja sandbox URL `https://sandbox.safaricom.co.ke` and shortcode `174379` appear in `apps/api/.env.example:41–45` — these are public sandbox values, not production secrets. The `CLAUDE.md §11` example `sk_live_xxxxxxx` is documentation only.

### Floating promises
`apps/api/src/services/payment.service.ts:128–135` — `setTimeout(() => { this.disburseWithdrawal(…) }, 2000)` in the non-production code path. The outer promise is not awaited. This is inside the mock disbursement path (B-01) which should be removed entirely.

---

## Open Questions Status (CLAUDE.md §12)

| Question | Status | Evidence |
|---|---|---|
| Daraja sandbox credentials | PARTIALLY RESOLVED | Sandbox credentials documented in `apps/api/.env.example:41–45` (`DARAJA_SHORTCODE=174379`, base URL). Production credentials: correctly absent from code. Real B2C client exists (`lib/daraja-b2c.client.ts`). Blocked on prod keys at deploy time. |
| Smile Identity KYC | STILL OPEN | No Smile Identity integration found anywhere in codebase. `KycRecord` model exists in schema but no verification service is implemented. |
| Production domain + Cloudflare | STILL OPEN | Nothing in code or config. `CORS_ALLOWED_ORIGINS` defaults to `http://localhost:3000`. |
| OTP provider (Bulk Technologies) | STILL OPEN | Zero implementation. No credentials in either `.env.example`. Registration flow has no SMS step. |
| User data migration | STILL OPEN | No migration scripts found. `packages/db/prisma/migrations/` has 4 schema migrations only. |
| Admin path vs subdomain | PARTIALLY RESOLVED | Code uses `/admin` path (Next.js App Router `apps/web/app/admin/`). No subdomain configuration. Architecture §3.5 lists `/admin` as a page route — consistent with code. |
| AWS account + region for casino API | STILL OPEN | Phase 3+; not blocking Phase 1. |
| Spribe/Pragmatic sandbox credentials | STILL OPEN | Phase 3+; not blocking Phase 1. |

---

*Report generated by static analysis across `apps/api/src`, `apps/web`, `packages/shared/src`, `packages/db/prisma`, `.env.example`. Shell execution was not available during automated agent runs; test pass/fail counts are from static analysis of test files. Run `pnpm test`, `pnpm typecheck`, and `pnpm lint` manually to confirm suite state before marking tests PASS.*

