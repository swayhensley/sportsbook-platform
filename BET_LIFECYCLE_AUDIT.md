# Sportsbook Platform — Bet-Lifecycle Audit (read-only)

_Generated 2026-06-21. Read-only inventory to sequence go-live work. No code was changed for this report. Each stage: **STATUS · UI-WIRED? · OWNER-ONLY? (money path) · KEY GAPS · FILE PATHS**._

Legend — STATUS: ✅ works · 🟡 partial · 🔴 broken · ⚪ missing.

---

## 1. AUTH (login / registration)
- **STATUS:** ✅ works
- **UI-WIRED?** Yes — [auth/login](apps/web/app/auth/login/page.tsx), [auth/register](apps/web/app/auth/register/page.tsx), client state in [auth.store.ts](apps/web/store/auth.store.ts).
- **OWNER-ONLY?** No (but issues the JWT that gates every money path).
- **KEY GAPS:** Mechanism is **phone + password** (email optional), normalized to `+254…` ([auth.service.ts:59](apps/api/src/services/auth.service.ts#L59)). Access JWT (15 min) + rotating refresh token (7 d, DB-backed `UserSession`, revoke-on-refresh). **Tokens live in `localStorage`** (`sportsbook_platform_access_token`/`_refresh_token`), not httpOnly cookies → XSS-exfiltration risk. Registration creates user+wallet atomically and does **not** auto-login. **Player** routes have no server-side guard — protection is reactive (api 401 → `clearSessionAndRedirect`); only `/admin/**` is gated in [middleware.ts](apps/web/middleware.ts).
- **FILE PATHS:** [auth.service.ts](apps/api/src/services/auth.service.ts), [routes/auth.ts](apps/api/src/routes/auth.ts), [lib/api.ts](apps/web/lib/api.ts), [auth.store.ts](apps/web/store/auth.store.ts).

## 2. OTP (Bulk Technologies SMS)
- **STATUS:** ✅ works (provider live; gated by env)
- **UI-WIRED?** Yes — used in registration verification; `POST /auth/otp/send` + `/auth/otp/verify` ([routes/auth.ts:190-231](apps/api/src/routes/auth.ts#L190)).
- **OWNER-ONLY?** No.
- **KEY GAPS:** Codes 6-digit, SHA-256 hashed (salted with `JWT_ACCESS_SECRET`), Redis `setex` with TTL + max-attempts; in-memory fallback if Redis absent. Real `BulkTechSmsProvider` posts to `api.bulk.ke` and checks `status_code === "1000"`; **`createSmsProvider` falls back to `FakeSmsProvider`** unless `OTP_SMS_PROVIDER=bulk_technologies` **and** `BULKTECH_API_KEY`/`BULKTECH_SENDER_NAME` are set — in prod it throws if selected-but-unconfigured. OTP is wired to **registration**; **not** enforced on login or withdrawal. Go-live needs the BulkTech creds in prod env.
- **FILE PATHS:** [otp.service.ts](apps/api/src/services/otp.service.ts), [sms-provider.ts](apps/api/src/services/sms-provider.ts), [routes/auth.ts](apps/api/src/routes/auth.ts).

## 3. DEPOSIT (M-Pesa STK Push)  💰
- **STATUS:** ✅ works (logic complete; Daraja creds gate live use)
- **UI-WIRED?** Yes — [account/deposit](apps/web/app/account/deposit/page.tsx) initiates + polls status (poll reads Redis, never Daraja).
- **OWNER-ONLY?** Yes — money path.
- **KEY GAPS:** STK initiation creates a PENDING `PaymentTransaction` before the network call; callback is the critical path. Credit is **double-entry (ADR-0003 Phase B)**: player **+amount / OPERATOR_BANK_CLEARING −amount** in one tx, idempotent on `mpesa_credit_${checkoutId}` + a Redis processed-fence ([mpesa.service.ts:206-235](apps/api/src/services/mpesa.service.ts#L206)). Callback→ledger→balance is **complete and atomic**. Limits KES 100–150k. Gap: relies on Daraja sandbox creds + a publicly reachable callback URL for prod.
- **FILE PATHS:** [mpesa.service.ts](apps/api/src/services/mpesa.service.ts), [routes/webhooks/mpesa.route.ts](apps/api/src/routes/webhooks/mpesa.route.ts), [lib/daraja.client.ts](apps/api/src/lib/daraja.client.ts).

## 4. ODDS (provider → cache → api → UI)
- **STATUS:** 🟡 partial (works; two fetch stacks)
- **UI-WIRED?** Yes.
- **OWNER-ONLY?** No (read path).
- **KEY GAPS:** **Two stacks.** Home "Top Matches" uses **TanStack Query** directly against `api.get('/odds/:key')` (retry + cache + 10s poll) — [MobileHome.tsx](apps/web/components/home/MobileHome.tsx). `/sports`, `/live`, `/find` use the raw-fetch **`use-odds.ts`** hooks → Next proxy routes (`/api/odds/[sport]`, `/api/sports`) → same Fastify `/odds/:sportKey`. Both ultimately read the **DB/Redis-backed** Fastify route (zero provider calls per request; `requestsRemaining` hardcoded `0`). **Part A (this branch)** added retry-with-backoff to the use-odds hooks and removed the misleading "0 credits" readout. **Still open:** (a) **unify onto TanStack** (durable follow-up); (b) `useSports`/`groupSports` reads `sport.key`/`group`/`title` but the API returns `slug`/`name`/`activeEventCount` → **sport-group tabs/pills silently render empty on /sports** (separate bug, not fixed).
- **FILE PATHS:** [use-odds.ts](apps/web/hooks/use-odds.ts), [app/api/odds/[sport]/route.ts](apps/web/app/api/odds/[sport]/route.ts), [routes/odds.ts](apps/api/src/routes/odds.ts), [sports/page.tsx](apps/web/app/sports/page.tsx).

## 5. SELECTION / BET SLIP
- **STATUS:** ✅ works
- **UI-WIRED?** Yes — slip store, stake input, validation, mobile drawer + FAB.
- **OWNER-ONLY?** No (pre-money).
- **KEY GAPS:** Zustand store with `persist` (localStorage `sportsbook_platform_slip`), 6h stale-check on rehydrate, same-event replacement, acca odds product, suspended-selection map. Confirmed solid per prior audit.
- **FILE PATHS:** [betSlip.store.ts](apps/web/store/betSlip.store.ts), [BetSlip.tsx](apps/web/components/layout/BetSlip.tsx), [BottomTabBar.tsx](apps/web/components/layout/BottomTabBar.tsx).

## 6. PLACEMENT  💰
- **STATUS:** ✅ works
- **UI-WIRED?** Yes — [usePlaceBet.ts](apps/web/hooks/usePlaceBet.ts) (idempotency key, pre-submit odds-freshness re-check, drift/suspended/insufficient/duplicate/rate-limit handling).
- **OWNER-ONLY?** Yes — money path.
- **KEY GAPS:** Server validates per leg: selection ACTIVE, **market.status === OPEN**, Redis suspension flag, event not SUSPENDED/SETTLED, odds drift (0.01 threshold), stake cap (new-user vs default). Stake debit is **double-entry Phase B**: player **−stake / OPERATOR_PNL +stake**, inside the placement tx, idempotent on `debit:${idempotencyKey}` ([bet.service.ts:270-282](apps/api/src/services/bet.service.ts#L270)). **SETTLEABLE_MARKET_TYPES read-at-render: now YES (corrects the brief's prior-audit note).** Commit `76e69b4` + [event detail page](apps/web/app/sports/event/[eventId]/page.tsx#L128-L129) split `gradedMarkets` vs `lockedMarkets` via `isGradedMarket` (mirrors the allowlist, [lib/markets](apps/web/lib/markets.ts)); locked selections render `disabled`/`aria-disabled`. The reactive lock (MARKET_SUSPENDED → temporary lock) in usePlaceBet **also** still exists. Enforcement origin: ingest sets non-settleable markets `SUSPENDED` ([odds-ingest.service.ts:51](apps/api/src/services/odds/odds-ingest.service.ts#L51)).
- **FILE PATHS:** [bet.service.ts](apps/api/src/services/bet.service.ts), [routes/bets.v1.ts](apps/api/src/routes/bets.v1.ts), [usePlaceBet.ts](apps/web/hooks/usePlaceBet.ts).

## 7. LEDGER (double-entry)  💰
- **STATUS:** 🟡 partial (Phase B for most flows; cashout still Phase A)
- **UI-WIRED?** N/A (balances surface via `/wallets/balance`).
- **OWNER-ONLY?** Yes.
- **KEY GAPS:** `postDoubleEntry` (2-entry pair, `:op` counter-key) and `postLedgerGroup` (N-entry, **write-time Σ=0 guard** before any insert) both reuse the row-locked `mutateWalletBalance` (SELECT…FOR UPDATE, negative-balance refusal, idempotency). **Three operator accounts present: OPERATOR_PNL, OPERATOR_BANK_CLEARING, OPERATOR_TAX.** Per-group Σ=0 only — **no global conservation gate** (reconciliation service is the Phase-D check). **Phase state:** deposit, withdrawal-hold, withdrawal-reversal, stake-debit, void-refund, win-payout = **Phase B (double-entry)**; **`cashoutBet` still uses single-entry `walletService.credit`** ([bet.service.ts:441](apps/api/src/services/bet.service.ts#L441)) → no operator counter-entry → that flow is **not** balanced. Last Phase-B laggard.
- **FILE PATHS:** [wallet.repository.ts](apps/api/src/repositories/wallet.repository.ts), [wallet.service.ts](apps/api/src/services/wallet.service.ts), [reconciliation.service.ts](apps/api/src/services/reconciliation.service.ts).

## 8. SETTLEMENT / GRADING  💰
- **STATUS:** 🟡 partial (core grading solid; handicaps not implemented)
- **UI-WIRED?** Indirect — admin manual result entry is the Phase-1 ingress; results also via `/scores` worker.
- **OWNER-ONLY?** Yes.
- **KEY GAPS:** One grading authority `grade()` covers **ONE_X_TWO, DOUBLE_CHANCE, OVER_UNDER (push→VOID), BTTS** ([grade.ts](apps/api/src/services/settlement/grade.ts)). **Handicap grading (B3b/B3c) is MISSING** — not in `grade()` nor in `SETTLEABLE_MARKET_TYPES`, so handicap markets are ingested `SUSPENDED` and locked in UI (consistent, but no handicap product). Outcomes: **WON** = balanced 3-entry group (player +net / OPERATOR_PNL −gross / **OPERATOR_TAX +wht**), idempotent `settle:win:${betId}`; **VOID** = full-stake double-entry refund; **LOST** = no payout. Withholding tax (20% on net winnings) and 12.5% excise computed by `calculateKenyaTax` (single source). Ungradeable legs → VOID, never crash. Idempotent at event (Redis) + entry (ledger key) level; DLQ for failures.
- **FILE PATHS:** [settlement.service.ts](apps/api/src/services/settlement.service.ts), [settlement/grade.ts](apps/api/src/services/settlement/grade.ts), [settlement-dlq.service.ts](apps/api/src/services/settlement-dlq.service.ts), [bet.service.ts:23](apps/api/src/services/bet.service.ts#L23) (`calculateKenyaTax`).

## 9. TRACKING / MY BETS
- **STATUS:** ✅ works
- **UI-WIRED?** Yes — [account/bets](apps/web/app/account/bets/page.tsx) reads `GET /bets` (real bet data, legs, status, settledPayout) and posts `/bets/:id/cashout`.
- **OWNER-ONLY?** No (read) — except the cashout action (money path, see Stage 7 gap).
- **KEY GAPS:** Status/settlement reflected from DB (`getPlayerBets`). Cashout is a flat **70% of stake** ([bet.service.ts:433](apps/api/src/services/bet.service.ts#L433)) credited single-entry — both a pricing placeholder and the Phase-A ledger gap.
- **FILE PATHS:** [account/bets/page.tsx](apps/web/app/account/bets/page.tsx), [bet.service.ts](apps/api/src/services/bet.service.ts) (`getPlayerBets`/`cashoutBet`).

## 10. WITHDRAWAL (Daraja B2C)  💰
- **STATUS:** 🟡 partial (logic complete; **blocked on Daraja prod B2C creds**)
- **UI-WIRED?** Yes — [account/wallet](apps/web/app/account/wallet/page.tsx) / withdraw flow + status poll.
- **OWNER-ONLY?** Yes.
- **KEY GAPS:** Amount limits + **daily cap** + **KYC gate (must be VERIFIED, BCLB)**. Debit is **double-entry hold** (player −amount / OPERATOR_BANK_CLEARING +amount) before the B2C call; **B2C-init failure and failed-callback both reverse the hold** (player made whole, idempotent, new group linked via `metadata.reversalOf`). Success marks SUCCEEDED. **No OTP confirmation on withdrawal** (only KYC). Go-live gate: **Daraja B2C production credentials** + result/timeout callback URLs.
- **FILE PATHS:** [withdrawal.service.ts](apps/api/src/services/withdrawal.service.ts), [lib/daraja-b2c.client.ts](apps/api/src/lib/daraja-b2c.client.ts), [routes/webhooks/mpesa-b2c.route.ts](apps/api/src/routes/webhooks/mpesa-b2c.route.ts).

## 11. ADMIN  💰
- **STATUS:** ✅ works (for player-money-relevant actions)
- **UI-WIRED?** Yes — admin shell under [/admin/(shell)](apps/web/app/admin).
- **OWNER-ONLY?** Yes — several actions touch money/settlement.
- **KEY GAPS:** Money-relevant actions: **manual result entry → settlement** ([admin/results.route.ts](apps/api/src/routes/admin/results.route.ts), the Phase-1 primary settlement trigger); **settlement DLQ retry** + **reconciliation views** ([admin/dlq.route.ts](apps/api/src/routes/admin/dlq.route.ts)); **user KYC verification** (set `verificationStatus=VERIFIED`, which unlocks withdrawals) + status/role ([admin/users.route.ts](apps/api/src/routes/admin/users.route.ts)); bet list + GGR/open-liability metrics ([admin.service.ts](apps/api/src/services/admin.service.ts)). **No direct balance-adjust endpoint** (good — money only moves through ledger flows). All admin routes use `requireAdmin`; the web middleware cookie gate is UX-only, backend JWT is authoritative.
- **FILE PATHS:** [routes/admin/](apps/api/src/routes/admin/), [admin.service.ts](apps/api/src/services/admin.service.ts), [middleware.ts](apps/web/middleware.ts).

## 12. CROSS-CUTTING
- **STATUS:** 🟡 partial
- **KEY GAPS:**
  - **Auth/session propagation:** `api` client injects bearer from localStorage, single-flight 401 refresh-retry, then `clearSessionAndRedirect` ([lib/api.ts](apps/web/lib/api.ts)). Works; localStorage token storage is the standing risk (Stage 1).
  - **Zod at boundaries:** present on auth, bets, odds params, admin inputs, and webhooks ([routes/webhooks/](apps/api/src/routes/webhooks/)). Confirm every external callback (mpesa, b2c, results, casino) hard-validates before processing.
  - **Open go-live gates:** **(a) Daraja production credentials** (deposit STK + B2C withdrawal); **(b) prod web domain on the CORS allowlist** — `corsAllowedOrigins` defaults to `http://localhost:3000` only ([config.ts:133](apps/api/src/config.ts#L133), [index.ts:97](apps/api/src/index.ts#L97)); **(c) BulkTech SMS prod creds** (Stage 2).
- **FILE PATHS:** [lib/api.ts](apps/web/lib/api.ts), [config.ts](apps/api/src/config.ts), [index.ts](apps/api/src/index.ts).

---

## Biggest gaps to go-live, ranked

1. **External-provider production credentials (hard blockers).** Daraja prod creds for **both** STK deposit and B2C withdrawal, plus publicly reachable callback URLs, plus BulkTech SMS prod creds. All three flows are code-complete but inert without secrets/wiring — nothing real moves until these land.
2. **CORS + prod domain.** The API only allows `http://localhost:3000`; the production web origin must be added to `CORS_ALLOWED_ORIGINS` or every browser→API call (home odds, balance, placement) fails in prod.
3. **Ledger consistency — convert `cashoutBet` to double-entry.** It's the last single-entry money flow; it credits the player with no operator counter-entry, so that group isn't Σ=0 and reconciliation will flag it. Also revisit the flat 70%-of-stake cashout pricing.
4. **Settlement coverage — handicap grading (B3b/B3c) is missing.** Acceptable to launch without a handicap product (markets are locked end-to-end), but it's a known gap if handicaps are in scope for launch.
5. **Auth hardening.** Move JWTs off `localStorage` to httpOnly cookies (XSS exposure on the money path) and add a real server-side guard for player-protected routes rather than relying on reactive 401 redirects.
6. **Odds stack unification + /sports sport-tab bug.** Migrate `use-odds.ts` onto TanStack (Part A only added retry as a stopgap) and fix the `useSports`/`groupSports` field-shape mismatch (`key/group/title` vs `slug/name/activeEventCount`) that leaves the /sports sport tabs empty.
</content>
</invoke>
