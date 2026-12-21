# SPORTSBOOK PLATFORM
## Sports-First Product Architecture

**Lean Build Strategy: Ship → Acquire → Layer → Scale**

> Owner: Bug (Jefferson Gakuya) • June 2026 • CONFIDENTIAL

---

## Table of Contents

0. [Strategic Rationale](#0-strategic-rationale)
1. [The Build Phases](#1-the-build-phases)
2. [Phase 0 — Foundation](#2-phase-0--foundation)
3. [Phase 1 — Sports MVP](#3-phase-1--sports-mvp)
4. [Phase 2 — Live Betting](#4-phase-2--live-betting)
5. [Phase 3 — Mobile App](#5-phase-3--mobile-app)
6. [Phase 4 — Virtual Sports](#6-phase-4--virtual-sports)
7. [Phase 5 — Crash Games](#7-phase-5--crash-games)
8. [Phase 6 — Full Casino](#8-phase-6--full-casino)
9. [The API — Non-Negotiable Standards](#9-the-api--non-negotiable-standards)
10. [User Acquisition Strategy](#10-user-acquisition-strategy)
11. [Testing Strategy](#11-testing-strategy)
12. [Infrastructure Progression](#12-infrastructure-progression)
13. [What Not to Build Yet](#13-what-not-to-build-yet)
14. [Quick-Start — What to Build This Week](#14-quick-start--what-to-build-this-week)

---

## 0. Strategic Rationale

Most sportsbook platforms try to launch everything at once — sports, casino, virtuals, mobile app — and end up with nothing working well. This document defines a different approach: ship the one feature that generates immediate revenue and user registration, then layer everything else on top of a proven, live system.

**The bet placement flow is the entire business in one function.** A user places a bet → wallet debits → risk is tracked → result settles → wallet credits. If that loop works flawlessly, everything else is additive. If it does not, nothing else matters.

| | |
|---|---|
| **Core principle** | Ship sports betting first. Acquire registered, depositing users. Then layer virtuals → casino → mobile app on top of a live platform with real users. |
| **Why football** | Football is 70%+ of betting volume in Kenya. KPL, EPL, Champions League. It is the only sport you need to own at launch. |
| **API is everything** | The API is a day-to-day production system. It handles money, real-time odds, and user trust simultaneously. It must be over-engineered from day one. |
| **User acquisition** | Every new feature added while the platform is live retains existing users and attracts new ones. The platform compounds. A big-bang launch does not. |
| **Casino timing** | Add casino games only after sports is stable. Casino is the highest-margin product — it should be the reward for a working sports platform, not a launch distraction. |

---

## 1. The Build Phases

Eight phases. Each ships independently to production. Each generates revenue or user acquisition that funds the next. Nothing is built speculatively — every phase has a clear business trigger before it starts.

| Phase | Name | Trigger to Start | Ships | Revenue Driver |
|---|---|---|---|---|
| **0** | Foundation | Now — infrastructure only | Monorepo, CI/CD, Auth, PAM, DB schema | None — cost only |
| **1** | Sports MVP | Phase 0 complete | Pre-match football betting, M-Pesa deposits, KYC lite | First GGR from sports |
| **2** | Live Betting | 500+ registered users placing bets | In-play betting, WebSocket odds, cash-out | Higher margin (live > pre-match) |
| **3** | Mobile App | 1,000+ DAU on web | Expo React Native app (same backend) | Wider acquisition, M-Pesa UX |
| **4** | Virtuals | Mobile app live, sports stable | Kiron virtual football/horses — always-on betting | Revenue during match gaps |
| **5** | Casino — Crash | 2,000+ DAU, stable settlement | Aviator, JetX, Comet Crash (Spribe + Smartsoft) | Highest margin product |
| **6** | Casino — Full | Crash games generating revenue | Slots (Pragmatic), Live Casino (Evolution) | Jackpots, live dealer retention |
| **7** | Scale & Expand | KES 1M+ GGR/month | Second market, more sports, Go migration for hotpaths | Geographic expansion |

> ⚡ The trigger to start Phase 2 is user behaviour data, not a calendar date. If 500 users are placing bets and the sports platform is stable, start Phase 2. If not, fix sports first.

> ⚠️ Never start a new phase while the previous phase has unresolved P1 or P2 incidents. A broken live betting feature with 5,000 users is worse than no live betting at all.

---

## 2. Phase 0 — Foundation

> **Duration: 3–4 weeks • No revenue • Cost only — invest well**

This phase is invisible to users. It exists purely to ensure every subsequent phase can be built fast, deployed safely, and scaled without rewrites. Cutting corners here causes rewrites in Phase 3 when you have real users and real money on the line.

### 2.1 Monorepo Structure

```
sportsbook-platform/
├── apps/
│   ├── web/          Next.js 15 (App Router) — sports-first UI
│   └── api/          Fastify 5 — the core API
├── packages/
│   ├── shared/       Types, Zod schemas, constants, errors
│   └── db/           Prisma schema + migrations
├── docs/
│   ├── adr/          Architecture Decision Records
│   └── runbooks/     Incident response playbooks
├── .github/workflows/ CI/CD pipelines
└── CLAUDE.md          Agent instructions (always read first)
```

### 2.2 Database Schema — Sports-First Domains

Only the domains needed for bet placement are built in Phase 0. Casino, virtuals, and loyalty schemas are stubbed with TODO comments — not built yet.

| Domain | Models Built in Phase 0 | Deferred To |
|---|---|---|
| Identity | User, Session, RefreshToken, KycRecord (stub) | KYC detail in Phase 1 |
| PAM/Wallet | Wallet, LedgerEntry, Transaction | Bonus/loyalty in Phase 4+ |
| Catalog | Sport, Competition, Event, Market, Selection | Virtual events in Phase 4 |
| Wagering | BetSlip, BetLeg | System bets in Phase 6 |
| Settlement | Result, SettlementJob | Ready from day one |
| Risk | RiskFlag, StakeLimit (basic) | BettorProfile ML in Phase 2 |
| Casino | GameSession (stub only) | Phase 5 |
| Compliance | AuditLog, SelfExclusion | AML alerts in Phase 2 |

### 2.3 Phase 0 Deliverables Checklist

- [ ] pnpm monorepo with Turborepo — build caching working
- [ ] GitHub Actions CI: lint (ESLint + Prettier), typecheck, unit tests on every PR
- [ ] Docker Compose for local dev — PostgreSQL, Redis, API, Web all start with one command
- [ ] Prisma schema with all Phase 0 models + first migration applied
- [ ] Fastify 5 API with: JWT auth middleware, Zod request validation, Pino structured logging, error handler
- [ ] Next.js 15 with: Tailwind v4, design tokens configured, DM Sans + Sora + JetBrains Mono loaded
- [ ] Environment variable documentation in `.env.example` — every variable documented
- [ ] `CLAUDE.md` at repo root — agent instructions in place
- [ ] DigitalOcean staging environment deploying from main branch

---

## 3. Phase 1 — Sports MVP (The Money Phase)

> **Duration: 8–10 weeks • First revenue • Football only at launch**

This is the most important phase. Everything else depends on this working perfectly. The goal is simple: a user visits Sportsbook Platform, registers, deposits via M-Pesa, selects football odds, places a bet, and sees a confirmation. That loop must work 100% of the time before Phase 2 begins.

### 3.1 What Ships in Phase 1

| Feature | Details | API Dependency |
|---|---|---|
| User registration | Email/phone + password, OTP verification via Bulk Technologies SMS behind `SmsProvider` | Internal auth service |
| KYC (lite) | Name + national ID collected at registration. Full doc verification on first withdrawal | Smile Identity (withdrawal only) |
| M-Pesa deposit | STK Push via Safaricom Daraja API. Min KES 100. Real-time wallet credit on callback | Daraja API v2 |
| Football odds display | Pre-match: Match Result, Both Teams to Score, Over/Under 2.5 | API-Sports (start cheap) |
| Odds selection | OddsButton → BetSlip store → WebSocket odds refresh every 10s | Internal Redis cache |
| Bet placement | Single + Acca. Idempotency key. Wallet debit. Tax calc. Confirmation. | Internal bet.service |
| Bet history | Open bets, settled bets, transactions. Read-only page. | Internal |
| Settlement | Manual result entry in admin for Phase 1. Automated in Phase 2. | Internal settlement worker |
| Admin panel (basic) | View bets placed, user list, wallet balances, manual result entry | Internal admin routes |

### 3.2 The Bet Placement API — Critical Path

This is the core loop. Every line of code here must be reviewed twice. Every error case must be tested. This is where money moves.

#### Request → Response flow (target < 200ms end-to-end)

```
POST /api/v1/bets/place
  │
  ├─ 1.  JWT validation (Kong gateway, ~2ms)
  ├─ 2.  Zod schema validation (~1ms)
  ├─ 3.  Rate limit check — Redis (10 bets/min/user, ~2ms)
  ├─ 4.  Idempotency check — Redis GET bet:idem:{key} (~2ms)
  ├─ 5.  Odds freshness — Redis GET odds:{selectionId} (~2ms each leg)
  ├─ 6.  Suspension check — Redis GET suspended:{marketId} (~1ms)
  ├─ 7.  Odds drift check — |stored - accepted| < 0.01 (~0ms)
  ├─ 8.  Tax calculation — pure function (~0ms)
  ├─ 9.  Prisma transaction:
  │       SELECT wallet FOR UPDATE NOWAIT (~5ms)
  │       Balance check
  │       INSERT LedgerEntry (debit)
  │       INSERT BetSlip + BetLegs
  │       UPDATE Wallet.balance
  │       (~20–40ms total)
  ├─ 10. Redis SETEX idempotency result (~2ms)
  ├─ 11. BullMQ enqueue: settle + notify (non-blocking)
  └─ 12. Return 201 ACCEPTED response
```

#### Kenya Tax Calculation — lives only in `bet.service.ts`

```typescript
function calculateKenyaTax(stake: number, odds: number) {
  const exciseTax      = stake * 0.125               // 12.5% excise on stake
  const effectiveStake = stake - exciseTax            // what actually gets wagered
  const grossPayout    = effectiveStake * odds        // gross win
  const netWinnings    = grossPayout - effectiveStake
  const wht            = netWinnings * 0.20           // 20% WHT on net profit
  const netPayout      = grossPayout - wht            // what player receives
  return { exciseTax, effectiveStake, grossPayout, netWinnings, wht, netPayout }
}
```

> 🚨 Tax logic lives **ONLY** in `bet.service.ts`. Never in routes. Never in frontend. Never in settlement without importing this exact function.

#### Error Response Contract

| Error Code | HTTP | When | Frontend Action |
|---|---|---|---|
| `ODDS_CHANGED` | 422 | Stored odds differ from accepted by > 0.01 | Show inline warning per selection. User accepts or removes. |
| `MARKET_SUSPENDED` | 422 | Suspension flag set in Redis | Mark selection suspended. Auto-remove after 2s. |
| `INSUFFICIENT_FUNDS` | 422 | Wallet balance < stake | Show balance + Deposit button. Slip stays open. |
| `DUPLICATE_BET` | 409 | Idempotency key already in Redis | Route to confirmation page with cached betId. |
| `RATE_LIMITED` | 429 | > 10 bets/min from same user | Toast: "Slow down — try again in Xs" |
| `BET_REJECTED` | 422 | Risk engine blocks the bet | Show rejection reason. Slip stays open. |
| `DEFAULT` | 500 | Any unhandled error | Toast: "Bet NOT placed. Please try again." Slip intact. |

### 3.3 M-Pesa Deposit Flow

```
Player taps "Deposit" → enters KES amount → submits
  │
  ├─ POST /api/v1/payments/mpesa/initiate
  │     Generate idempotency key
  │     Call Daraja STK Push API
  │     Return { checkoutRequestId, message: "Check your phone" }
  │
  ├─ Daraja calls webhook: POST /api/v1/webhooks/mpesa
  │     Validate Daraja signature
  │     Check idempotency (checkoutRequestId)
  │     If success: credit LedgerEntry + update Wallet
  │     If failure: update Transaction status = FAILED
  │     Return 200 immediately (Daraja needs fast response)
  │
  └─ Frontend polls GET /api/v1/payments/mpesa/{checkoutRequestId}
         every 3s for up to 90s
         On COMPLETED: show success, update displayed balance
         On FAILED: show failure message
```

> ⚡ Daraja webhook must respond with 200 within 5 seconds. Process the credit asynchronously via BullMQ if the DB operation takes longer.

### 3.4 Phase 1 API Routes

> **Canonical scheme: `/api/v1` (single prefix).** See
> [ADR-0001](./adr/0001-route-scheme.md). Public catalog routes
> (`/sports`, `/sports/:sportId/events`, `/events/:eventId`, `/events/:eventId/odds`)
> and the admin `metrics`/`bets` routes below are implemented at these exact
> paths. Payments serve `/api/v1/payments` only (the legacy `/payments` and
> `/api/payments` mounts were dropped; asserted by `route-table.test.ts`).

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Register with phone/email + password |
| POST | `/api/v1/auth/login` | Public | Login, returns JWT access + refresh tokens |
| POST | `/api/v1/auth/refresh` | Public | Refresh access token |
| POST | `/api/v1/auth/logout` | Auth | Revoke refresh token |
| GET | `/api/v1/auth/me` | Auth | Current user profile |
| GET | `/api/v1/sports` | Public | List sports with active event counts |
| GET | `/api/v1/sports/:sportId/events` | Public | Events for a sport (paginated, filterable) |
| GET | `/api/v1/events/:eventId` | Public | Single event with markets + selections |
| GET | `/api/v1/events/:eventId/odds` | Public | Current odds for all markets on an event |
| POST | `/api/v1/bets/place` | Auth | Place a bet (single or acca) |
| GET | `/api/v1/bets` | Auth | List user bets (paginated, filter by status) |
| GET | `/api/v1/bets/:betId` | Auth | Single bet detail with legs |
| GET | `/api/v1/wallet/balance` | Auth | Current wallet balance |
| GET | `/api/v1/wallet/transactions` | Auth | Transaction history (paginated) |
| POST | `/api/v1/payments/mpesa/initiate` | Auth | Initiate M-Pesa STK Push deposit |
| GET | `/api/v1/payments/mpesa/:requestId` | Auth | Poll deposit status |
| POST | `/api/v1/webhooks/mpesa` | Signed | Daraja payment callback |
| POST | `/api/v1/webhooks/results` | Signed | Result feed from provider |
| GET | `/api/v1/admin/bets` | Admin | All bets (admin view) |
| POST | `/api/v1/admin/results` | Admin | Manual result entry (Phase 1 only) |
| GET | `/api/v1/admin/metrics` | Admin | Today's GGR, bets, stakes, liability |

### 3.5 Phase 1 Frontend Pages

| Route | Page | Key Components |
|---|---|---|
| `/` | Home | HeroBanner, SportQuickSelect, FeaturedMatchCards, TopMatchesTable |
| `/football` | Football | CompetitionFilter, MatchList, LiveStrip |
| `/events/[id]` | Event detail | EventHeader, MarketAccordions, BetSlip |
| `/auth/register` | Register | RegistrationForm, OTPVerification |
| `/auth/login` | Login | LoginForm, ForgotPassword |
| `/account` | Account | BalanceCard, DepositButton, ProfileSummary |
| `/account/deposit` | Deposit | MpesaDepositForm, DepositStatus |
| `/bets` | My Bets | BetTabs (Open/Settled), BetHistoryRow |
| `/bets/confirmation` | Bet confirmed | AnimatedCheck, BetReceipt, ActionButtons |
| `/admin` | Admin dashboard | MetricsCards, BetFeed, UserList |

---

## 4. Phase 2 — Live Betting

> **Trigger: 500+ registered users placing bets • Duration: 6–8 weeks**

Live (in-play) betting generates 3–4x higher margin than pre-match on the same event. The moment Phase 1 proves the sports platform works, this is the next highest-value feature.

### 4.1 What Ships in Phase 2

- In-play betting on live football matches
- WebSocket gateway — real-time odds pushed to all connected clients
- Live odds ingestion from LSports TRADE (upgrade from API-Sports polling)
- Cash-out feature — player can settle open bets early at current market price
- Live match tracker — score, minute, key events (goals, cards, corners)
- Automated result settlement (replaces manual entry from Phase 1)
- Basic bettor profiling — flag sharp bettors by stake pattern

### 4.2 WebSocket Architecture

```
LSports TRADE (TCP) ──► Go Feed Adapter ──► Redis Pub/Sub
                                                   │
                                   WebSocket Gateway (Fastify ws)
                                                   │
                         ┌─────────────────────────┘
                      Browser                  Mobile
                    (WS client)             (WS client)
```

> ⚡ WebSocket connection established on page load. Client subscribes to specific `eventId`s. Server only pushes deltas — changed markets only, not full snapshots. This keeps bandwidth low and update speed high.

### 4.3 New API Routes in Phase 2

| Method | Route | Description |
|---|---|---|
| GET | `/api/v1/events/live` | All currently live events |
| GET | `/api/v1/events/:id/live-odds` | Live odds snapshot for reconnecting clients |
| POST | `/api/v1/bets/:betId/cashout` | Request cash-out at current price |
| GET | `/api/v1/bets/:betId/cashout-value` | Current cash-out value for an open bet |
| WS | `/ws/odds` | WebSocket — subscribe to odds updates |
| WS | `/ws/scores` | WebSocket — subscribe to live match scores |

---

## 5. Phase 3 — Mobile App

> **Trigger: 1,000+ DAU on web • Duration: 4–6 weeks**

The mobile app is not a new product — it is the same product in a native wrapper with a better mobile UX. The API is already built. The business logic is already proven. This phase is purely a frontend concern.

### 5.1 Mobile Stack

| | |
|---|---|
| **Framework** | Expo (React Native) — iOS + Android from same codebase |
| **State** | Same Zustand stores as web — shared from `packages/` |
| **API calls** | Same TanStack Query hooks — shared from `packages/` |
| **Shared types** | `packages/shared` — identical types, schemas, constants |
| **Navigation** | Expo Router (file-based, mirrors Next.js App Router) |
| **Push notifs** | Expo Notifications → FCM (Android) + APNs (iOS) |
| **Payments** | M-Pesa deep-link (opens Safaricom app) for STK on mobile |
| **Biometric** | Expo LocalAuthentication for fast login on repeat visits |

### 5.2 Mobile-Only Features

- Bottom tab navigation: Home | Sports | My Bets | Account
- Bet slip as bottom sheet (not right panel)
- FAB (Floating Action Button) for bet slip when sheet is closed
- Push notifications: bet settled, deposit confirmed, new promotions
- Biometric login (FaceID / fingerprint) after first login

> ⚡ Do not rebuild shared logic for mobile. If a hook or store works on web, it must work on mobile unchanged. Duplication between web and mobile codebases is a bug, not a feature.

---

## 6. Phase 4 — Virtual Sports

> **Trigger: Mobile app live + sports stable • Duration: 3–4 weeks**

Virtual sports fill the gap between real football matches. Between the morning KPL matches and the evening EPL kickoffs, players have nothing to bet on. Virtuals run 24/7, every few minutes, always on. This is a retention feature as much as a revenue feature.

### 6.1 Virtual Sports Provider

| | |
|---|---|
| **Primary provider** | Kiron Interactive — dominant in Kenya (Betika, SportPesa use them) |
| **Products** | Virtual Football, Virtual Horse Racing, Virtual Greyhounds, Virtual Basketball |
| **Integration model** | Single API + WebSocket for game events + result feed |
| **Settlement** | Automated — Kiron provides results, our settlement worker processes them |
| **Revenue share** | ~10–15% of virtual GGR — negotiate hard once Phase 1 volume is proven |

### 6.2 Technical Integration

- Virtuals use the same BetSlip, same Wallet, same LedgerEntry as sports
- New Catalog entity: `VirtualEvent` (short TTL — expires after match ends)
- Kiron result webhook → same `SettlementWorker` processes it
- New sidebar section: Virtuals (Football, Horses, Dogs, Basketball)
- Mobile: new "Virtuals" tab added to bottom tab bar

> 🚨 Virtual game results must never be manually overridden. Kiron is the authoritative source. If their result feed fails, suspend all open virtual bets — do not guess.

---

## 7. Phase 5 — Casino: Crash Games

> **Trigger: 2,000+ DAU + stable settlement • Duration: 4–6 weeks**

Aviator and JetX are the most popular casino products in Kenya by a significant margin. They are not traditional slots — they are provably fair crash games that appeal to sports bettors. This makes them the ideal first casino product to add to a sports-first platform.

### 7.1 Crash Game Providers

| Game | Provider | Integration |
|---|---|---|
| Aviator | Spribe | REST launch URL + WebSocket game feed + seamless wallet callbacks |
| JetX | Smartsoft | Same pattern — REST + WS + wallet |
| Comet Crash | Turbo Games | Same pattern |
| Aero | Turbo Games | Same pattern |

### 7.2 Seamless Wallet Integration

Every casino provider calls your wallet API when a player bets or wins in their game. This is the seamless wallet model — the provider does not hold the funds, your wallet does.

```
Provider game event → POST /api/v1/casino/wallet/debit
                    → POST /api/v1/casino/wallet/credit
                    → POST /api/v1/casino/wallet/rollback
```

- Each callback must validate provider HMAC signature
- Each callback must check idempotency key — providers retry on timeout
- Each callback must respond within 3 seconds or the provider retries
- Debit/credit go through the same `LedgerEntry` system as sports bets
- Rollback must be implemented — providers call it on network errors

> ⚡ Implement the `CasinoProvider` interface from `CLAUDE.md`. Every provider implements the same interface. `game.service.ts` never knows which provider it is talking to.

---

## 8. Phase 6 — Casino: Slots + Live Tables

> **Trigger: Crash games generating consistent revenue • Duration: 6–8 weeks**

| Product | Provider | Why |
|---|---|---|
| Slots | Pragmatic Play | Largest catalogue, African market presence, easy SDK |
| Live Casino | Evolution Gaming | Gold standard for live dealer — roulette, blackjack, baccarat |
| Jackpots | Pragmatic Play | High-value jackpot games drive large deposit sessions |
| Live Shows | Evolution Gaming | Crazy Time, Deal or No Deal — retention products |

> ⚡ By Phase 6 the seamless wallet is already built from Phase 5. Adding new providers is a configuration change, not a code change.

---

## 9. The API — Non-Negotiable Standards

The API is a day-to-day production system. Real money moves through it every minute. These standards apply from Phase 1 and cannot be relaxed as the platform grows.

### 9.1 Financial Rules

1. Every credit has a matching debit. Double-entry ledger always. The sum of all `LedgerEntry.amount` values must equal zero when signed correctly.
2. Wallet balance is never stored as a derived total. It is computed from `LedgerEntry` on read. A cached balance column is acceptable for performance — but it is always validated against the ledger, never trusted blindly.
3. Every financial operation is inside `prisma.$transaction()`. No exceptions. No debit without the corresponding record being created atomically.
4. Idempotency keys on every bet, every deposit, every withdrawal, every casino callback. Store processed keys in Redis with 24h TTL. Return cached result on duplicate.
5. Tax is calculated in `bet.service.ts` only. The formula never changes: 12.5% excise on stake, 20% WHT on net winnings. Both stored on every `BetSlip` record.
6. Financial records are never deleted. Soft-delete only. `VoidedAt` + `VoidedBy` + `VoidReason`.

### 9.2 API Quality Standards

1. Route handlers are thin. A route that is longer than 10 lines is a bug. Validate → call service → return.
2. All Zod schemas live in `packages/shared/src/schemas`. Never define validation inline in a route file.
3. All user-facing errors are human-readable. Never expose stack traces, SQL errors, or internal codes to the client.
4. Structured JSON logging on every request. Include: `userId`, `requestId`, `method`, `path`, `statusCode`, `duration`. Use Pino.
5. Rate limiting on all mutation endpoints. Use Redis counters. Bets: 10/min/user. Auth: 5/min/IP. Deposits: 3/min/user.
6. All webhook endpoints validate the provider signature before processing. Reject unsigned callbacks with 401.

### 9.3 Performance Targets

| Endpoint | P50 Target | P99 Target | Notes |
|---|---|---|---|
| `POST /bets/place` | < 150ms | < 300ms | Most critical — money moves here |
| `GET /events/:id/odds` | < 30ms | < 80ms | Served from Redis cache |
| WS odds update (push) | < 100ms | < 300ms | From feed → client screen |
| `GET /wallet/balance` | < 40ms | < 100ms | Redis cached, DB fallback |
| `POST /payments/mpesa` | < 300ms | < 800ms | External Daraja call |
| `GET /bets` | < 100ms | < 250ms | Paginated, indexed queries |

---

## 10. User Acquisition Strategy

Each phase must have a specific hook that makes users register and return. Ship the platform AND the reason to use it simultaneously.

| Phase | Acquisition Hook | Retention Hook | Implementation |
|---|---|---|---|
| **1 — Sports** | 100% deposit bonus up to KES 10,000 | Weekly football jackpot (pick 13 correct scores) | BonusCredit on first deposit, JackpotPool model |
| **2 — Live** | "Bet in-play — your odds move with the game" | Cash-out promotion — cash out any time | LiveNow badge, CashoutValue displayed in real-time |
| **3 — Mobile** | "Download the app, get KES 200 free bet" | Push notifications: "Arsenal vs Chelsea starts in 1h" | Expo push + deeplinking into the event page |
| **4 — Virtuals** | "24/7 football — matches every 3 minutes" | Virtual league standings across the week | Kiron integration + leaderboard in sidebar |
| **5 — Casino** | "100 free Aviator spins on first play" | Daily Aviator challenges | Spribe promo wallet API + challenge engine |

> ⚡ Every bonus, free bet, and promotion must be implemented as a `LedgerEntry` with `type: BONUS_CREDIT`. Never add a separate "bonus balance" column. The ledger is the truth.

---

## 11. Testing Strategy

No phase ships without tests. The bet placement flow has the highest test coverage requirement because it handles money.

### 11.1 Test Coverage Requirements

| Layer | Tool | Minimum Coverage | Focus |
|---|---|---|---|
| `bet.service.ts` | Vitest | 100% of branches | Every error path, tax calc, idempotency |
| `settlement.service.ts` | Vitest | 100% of branches | Idempotency, void leg recalc, payout accuracy |
| Wallet operations | Vitest | 100% of branches | Double-entry, transaction rollback, concurrent debit |
| API routes | Supertest | 80%+ | Auth guards, rate limits, error responses |
| OddsButton component | Vitest + RTL | 90%+ | All visual states, flash animation, selection logic |
| BetSlip store | Vitest | 100% | All state transitions, localStorage, stale check |
| E2E — happy path | Playwright | Must pass | Register → Deposit → Select → Bet → Confirm |
| E2E — error paths | Playwright | Must pass | Insufficient funds, odds changed, suspended market |

### 11.2 Pre-Production Checklist

Runs before every phase deploy:

- [ ] All unit tests passing (zero failures, zero skips)
- [ ] E2E happy path passing on staging environment
- [ ] Load test: 50 concurrent bet placements, all succeed, P99 < 400ms
- [ ] Wallet reconciliation test: 100 bets placed, ledger sums to zero
- [ ] Tax calculation audit: 10 test bets, verify BCLB formula exactness
- [ ] M-Pesa webhook simulation: deposit + duplicate webhook = single credit
- [ ] Odds changed scenario: verify client shows warning before API is called
- [ ] Network failure scenario: verify slip stays intact when API returns 500

---

## 12. Infrastructure Progression

| Phase | Hosting | DB | Cache | Queue | Monthly Cost |
|---|---|---|---|---|---|
| **0–1** | DigitalOcean App Platform (2 dynos) | DO Managed PostgreSQL | DO Managed Redis | BullMQ on Redis | USD 100–300 |
| **2–3** | DigitalOcean + dedicated Redis node | DO PostgreSQL + read replica | Redis Cluster (3 nodes) | BullMQ | USD 300–700 |
| **4–5** | AWS ECS Fargate (auto-scaling) | AWS RDS PostgreSQL Multi-AZ | AWS ElastiCache Redis | BullMQ → SQS interface | USD 1,000–3,000 |
| **6–7** | AWS EKS + Cloudflare | RDS + read replicas + Citus | Redis Cluster + sentinel | SQS + Kafka (Confluent) | USD 5,000–16,000 |

> ⚡ DigitalOcean is the right choice for Phase 0–1. The cost is low, the deployment is simple, and it forces good stateless service design. Migration to AWS at Phase 4–5 is straightforward because all state lives in PostgreSQL and Redis, not in the app servers.

---

## 13. What Not to Build Yet

The instinct when designing a system is to build everything upfront. Resist it. These features are explicitly deferred — not forgotten, deferred.

| Feature | Deferred Until | Reason |
|---|---|---|
| Go microservices (odds, bet acceptance) | Phase 6–7 | TypeScript + Fastify handles Phase 1–5 load. Go only when P99 > 300ms at scale. |
| Kafka event streaming | Phase 5+ | BullMQ on Redis is sufficient for Phase 1–4. Kafka adds operational overhead before you need it. |
| Machine learning bettor profiling | Phase 3+ | Need real data first. Phase 1 collects the training data. Phase 3 starts using it. |
| Multi-jurisdiction licensing | Phase 7 | Get Kenya right first. A second market is not a Phase 1 problem. |
| USSD interface | Phase 3 | Valid for rural users. But the web app must work first. |
| Responsible gambling ML model | Phase 4 | Manual review queue is sufficient at launch volumes. |
| Kubernetes orchestration | Phase 5 | DigitalOcean App Platform auto-scales. K8s before you need it is wasted ops time. |
| API-Sports → Sportradar migration | Phase 2–3 | API-Sports is sufficient and cheap for Phase 1. Migrate when volume justifies Sportradar cost. |

---

## 14. Quick-Start — What to Build This Week

Not a long roadmap. Not a Gantt chart. Just the next 5 tasks that move the needle.

| Priority | Task | Who | Definition of Done |
|---|---|---|---|
| **1** | Odds display working on `/football` — MatchCard + MatchRow rendering real data from API-Sports | Frontend | User can see live EPL odds on the football page |
| **2** | OddsButton selects into BetSlip store — localStorage persistence, flash animation, suspension state | Frontend | Selecting an odds button adds to bet slip, survives page refresh |
| **3** | `POST /api/v1/bets/place` — full service with idempotency, tax, atomic wallet debit | Backend | Unit tests passing, Postman collection verified |
| **4** | Place Bet button wired to API — all error states handled inline, confirmation page renders | Frontend | E2E test: select odds → enter stake → place bet → see confirmation |
| **5** | M-Pesa STK Push deposit — initiate + webhook + wallet credit | Backend | Test deposit of KES 100 via Daraja sandbox credits wallet correctly |

---

*Sportsbook Platform • Sports-First Product Architecture • Version 1.0 • June 2026*
*Owner: Bug (Jefferson Gakuya) • Built with FOUR (four.africa)*

