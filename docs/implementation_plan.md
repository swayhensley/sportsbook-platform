# Sportsbook Platform Platform — Full Implementation Plan

## Overview

Build a premium sportsbook + casino platform on the existing pnpm/Turbo monorepo scaffold. The database schema (966-line Prisma schema) is already complete and covers all 8 bounded contexts. The platform is hosted on **DigitalOcean** (managed PostgreSQL + App Platform). The frontend leads — we build the full player-facing UI first with mock data, then wire it to real API routes, then integrate live providers.

### What Exists Today

| Layer | Status |
|---|---|
| Monorepo (pnpm + Turbo) | ✅ Scaffold complete |
| Next.js 15 web app | ✅ Shell only (health check page) |
| Fastify 5 API | ✅ Shell only (`/health` endpoint) |
| Prisma schema | ✅ Full production schema (35+ models, all enums, indexes) |
| Database (DO PostgreSQL) | ✅ Hosted, connected via `DATABASE_URL` |
| Redis (optional in dev) | ⚠️ Available via `REDIS_URL`, BullMQ prepared |
| Domain logic | ❌ Nothing built |
| Frontend UI | ❌ Nothing built |
| Provider integrations | ❌ Nothing built |

### Design North Star

> **Stake.com meets African royalty** — dark, rich, premium. Not flashy-cheap, but confident luxury. Gold should feel earned, not slapped on everything.

Reference sites: Current Sportsbook Platform (casino layout), Betika (sports + nav structure), Stake.com (premium dark aesthetic).

---

## Pre-Phase 0: Foundation Hardening (Current Sprint)

**Goal**: Lock down the monorepo tooling, design system, and API scaffold so every subsequent phase builds on solid ground.

**Duration**: 3–5 days

### 0.1 — Design System & Theming

> [!IMPORTANT]
> This is the single most impactful step. Every component in every phase depends on these tokens being right.

#### Color Tokens

```
--color-page:         #0A0A0F     (page background)
--color-card:         #12121A     (card surfaces)
--color-sidebar:      #1A1A26     (sidebar/nav panels)
--color-gold:         #D4A843     (primary accent — gold)
--color-gold-light:   #E8B84B     (warm amber highlights)
--color-blue:         #2563EB     (sports/CTA accent)
--color-green:        #22C55E     (live/success states)
--color-red:          #EF4444     (error/loss states)
--color-text:         #FFFFFF     (primary text)
--color-text-secondary: #94A3B8   (secondary text)
--color-text-muted:   #4A5568     (muted/disabled)
--color-border:       rgba(212, 168, 67, 0.15) (gold-tinted borders)
```

#### Typography

```
--font-heading:   'Sora', sans-serif        (bold, wide tracking)
--font-body:      'DM Sans', sans-serif      (clean, readable)
--font-mono:      'JetBrains Mono', monospace (odds, amounts)
```

#### Files to create/modify

| File | Action |
|---|---|
| [globals.css](file:///run/media/termito/Mad%20Stalker/_What_that_again/_workspace/sportsbook-platform/apps/web/app/globals.css) | Replace with full design system (CSS custom properties, base resets, utility classes) |
| [tailwind.config.ts](file:///run/media/termito/Mad%20Stalker/_What_that_again/_workspace/sportsbook-platform/apps/web/tailwind.config.ts) | Extend with custom colors, fonts, spacing, animations |
| [layout.tsx](file:///run/media/termito/Mad%20Stalker/_What_that_again/_workspace/sportsbook-platform/apps/web/app/layout.tsx) | Add Google Fonts (Sora, DM Sans, JetBrains Mono), dark body class, metadata |
| `apps/web/app/fonts.ts` | **[NEW]** Next.js font declarations with `next/font/google` |

### 0.2 — API Scaffold Expansion

Expand [apps/api/src/index.ts](file:///run/media/termito/Mad%20Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/index.ts) with route registration pattern.

```text
apps/api/src/
├── index.ts              (entry — register plugins + routes)
├── config.ts             (exists — env validation)
├── queues.ts             (exists — BullMQ setup)
├── plugins/
│   ├── prisma.ts         [NEW] Prisma client as Fastify plugin
│   ├── auth.ts           [NEW] JWT verification plugin
│   └── redis.ts          [NEW] Redis/IORedis plugin
├── routes/
│   ├── health.ts         [NEW] extracted health route
│   ├── auth.ts           [NEW] register/login/refresh/logout
│   ├── users.ts          [NEW] profile, KYC status
│   ├── wallets.ts        [NEW] balance, transaction history
│   ├── payments.ts       [NEW] deposit/withdraw (M-Pesa STK)
│   ├── sports.ts         [NEW] catalog browse
│   ├── bets.ts           [NEW] place/history/cashout
│   ├── games.ts          [NEW] casino catalog, launch
│   ├── admin/            [NEW] admin-only routes (separate auth)
│   └── webhooks/         [NEW] provider callback handlers
├── services/             [NEW] business logic layer
│   ├── auth.service.ts
│   ├── wallet.service.ts
│   ├── bet.service.ts
│   ├── game.service.ts
│   └── payment.service.ts
├── middleware/
│   ├── requireAuth.ts    [NEW] player JWT guard
│   └── requireAdmin.ts   [NEW] admin JWT guard
└── lib/
    ├── jwt.ts            [NEW] sign/verify helpers
    ├── password.ts       [NEW] argon2 hash/verify
    └── mpesa.ts          [NEW] Daraja STK Push client
```

### 0.3 — Shared Package Expansion

Expand [packages/shared/src/index.ts](file:///run/media/termito/Mad%20Stalker/_What_that_again/_workspace/sportsbook-platform/packages/shared/src/index.ts) to export shared types and Zod schemas used by both web and API.

```text
packages/shared/src/
├── index.ts              (barrel export)
├── types/
│   ├── auth.ts           [NEW] LoginRequest, RegisterRequest, AuthTokens
│   ├── user.ts           [NEW] UserProfile, KycStatus
│   ├── wallet.ts         [NEW] WalletBalance, TransactionHistory
│   ├── sports.ts         [NEW] Sport, Competition, Event, Market, Selection, Odds
│   ├── bets.ts           [NEW] BetSlipRequest, BetSlipResponse, BetHistory
│   ├── games.ts          [NEW] CasinoGame, GameSession, GameCategory
│   ├── payments.ts       [NEW] DepositRequest, WithdrawRequest, PaymentStatus
│   └── api.ts            [NEW] ApiResponse<T>, PaginatedResponse<T>, ErrorResponse
├── schemas/
│   ├── auth.schema.ts    [NEW] Zod validators for auth payloads
│   ├── bet.schema.ts     [NEW] Zod validators for bet placement
│   └── payment.schema.ts [NEW] Zod validators for payment requests
└── constants/
    ├── sports.ts         [NEW] sport slugs, icon mappings
    └── games.ts          [NEW] game type categories, provider slugs
```

### 0.4 — Database Migration

Run the first migration against DigitalOcean PostgreSQL to materialize the full schema.

```bash
pnpm db:generate
pnpm --filter @repo/db db:migrate
# Commit migration files to Git
```

---

## Phase 1: Player-Facing Frontend — The Shell (Week 1–2)

**Goal**: Build the complete layout chrome (sidebar, topbar, page shell) and the homepage with mock data. A user should be able to open the site and feel like they're on a premium betting platform.

### 1.1 — Component Architecture

```text
apps/web/
├── app/
│   ├── layout.tsx                    [MODIFY] PageShell wrapper
│   ├── page.tsx                      [REPLACE] Homepage
│   ├── globals.css                   [REPLACE] Design system
│   ├── fonts.ts                      [NEW] Font config
│   ├── sports/
│   │   ├── page.tsx                  [NEW] Sports lobby
│   │   └── [sportSlug]/
│   │       └── page.tsx              [NEW] Sport detail (matches)
│   ├── casino/
│   │   ├── page.tsx                  [NEW] Casino lobby
│   │   └── [gameSlug]/
│   │       └── page.tsx              [NEW] Game launch page
│   ├── virtuals/
│   │   └── page.tsx                  [NEW] Virtual games lobby
│   ├── live/
│   │   └── page.tsx                  [NEW] Live betting
│   ├── promotions/
│   │   └── page.tsx                  [NEW] Bonus/promo page
│   ├── account/
│   │   ├── page.tsx                  [NEW] Account overview
│   │   ├── wallet/page.tsx           [NEW] Deposit/withdraw
│   │   ├── bets/page.tsx             [NEW] Bet history
│   │   └── settings/page.tsx         [NEW] Profile settings
│   └── auth/
│       ├── login/page.tsx            [NEW] Login page
│       └── register/page.tsx         [NEW] Registration page
├── components/
│   ├── layout/
│   │   ├── Sidebar.tsx               [NEW] Fixed nav, collapsible sections
│   │   ├── TopBar.tsx                [NEW] Logo + auth buttons
│   │   ├── PageShell.tsx             [NEW] Sidebar + topbar wrapper
│   │   ├── MobileNav.tsx             [NEW] Bottom tab bar (mobile)
│   │   └── BetSlipDrawer.tsx         [NEW] Right-side bet slip panel
│   ├── home/
│   │   ├── HeroBanner.tsx            [NEW] Split hero with bonus + sports CTA
│   │   ├── PaymentStrip.tsx          [NEW] Scrolling payment logos
│   │   ├── GameGrid.tsx              [NEW] Casino game cards grid
│   │   ├── PopularGames.tsx          [NEW] Section with header + fire emoji
│   │   ├── LiveMatchStrip.tsx        [NEW] Horizontal live match cards
│   │   └── RecentWins.tsx            [NEW] Scrolling recent winner ticker
│   ├── sports/
│   │   ├── MatchRow.tsx              [NEW] Compact match with odds pills
│   │   ├── MatchList.tsx             [NEW] Grouped match list
│   │   ├── SportNav.tsx              [NEW] Sport category tabs
│   │   └── CompetitionGroup.tsx      [NEW] League/competition header + matches
│   ├── casino/
│   │   ├── GameCard.tsx              [NEW] Artwork card with hover glow
│   │   ├── GameCategoryTabs.tsx      [NEW] Category filter tabs
│   │   └── ProviderFilter.tsx        [NEW] Provider logo filter
│   ├── betslip/
│   │   ├── BetSlip.tsx               [NEW] Full bet slip component
│   │   ├── BetSlipItem.tsx           [NEW] Individual selection row
│   │   └── BetSlipSummary.tsx        [NEW] Stake, odds, potential payout
│   ├── shared/
│   │   ├── OddsButton.tsx            [NEW] Pill button with flash animation
│   │   ├── LiveBadge.tsx             [NEW] Pulsing green dot
│   │   ├── RewardCard.tsx            [NEW] Sidebar mini reward cards
│   │   ├── Skeleton.tsx              [NEW] Gold shimmer loading skeleton
│   │   ├── Badge.tsx                 [NEW] Notification badge
│   │   ├── Button.tsx                [NEW] Primary/secondary/ghost variants
│   │   ├── Input.tsx                 [NEW] Form input with dark theme
│   │   ├── Modal.tsx                 [NEW] Dialog/modal overlay
│   │   └── Toast.tsx                 [NEW] Notification toast
│   └── icons/
│       └── index.tsx                 [NEW] SVG icon components (sports, nav)
├── hooks/
│   ├── useAuth.ts                    [NEW] Auth state + token management
│   ├── useBetSlip.ts                 [NEW] Bet slip state (Zustand)
│   ├── useApi.ts                     [NEW] Fetch wrapper with auth headers
│   └── useWebSocket.ts              [NEW] WS connection for live odds
├── stores/
│   ├── authStore.ts                  [NEW] Zustand auth store
│   ├── betSlipStore.ts               [NEW] Zustand bet slip store
│   └── oddsStore.ts                  [NEW] Zustand live odds cache
└── lib/
    ├── api.ts                        [NEW] API client (fetch + interceptors)
    ├── constants.ts                  [NEW] Route paths, sport mappings
    └── utils.ts                      [NEW] Format odds, currency, dates
```

### 1.2 — Sidebar (Betika-inspired, Sportsbook Platform-elevated)

Structure (from the screenshots + design spec):

```
┌─────────────────────────┐
│  🏠 UNDA logo           │  ← Gold text on dark
│─────────────────────────│
│  🎁 Reward  🎡 Wheel  💰 │  ← 3 mini reward cards
│─────────────────────────│
│  CASINO                 │  ← Section header (collapsible)
│    🎰 Popular            │
│    💥 Crash Games         │
│    🎲 Live Casino         │
│    🎭 Game Shows          │
│    🎰 Slots              │
│    ⭐ Providers           │
│─────────────────────────│
│  SPORTS                 │  ← Section header (collapsible)
│    ⚽ Soccer             │
│    🏀 Basketball          │
│    🎾 Tennis             │
│    🏐 Volleyball          │
│    🏒 Ice Hockey          │
│    ...more              │
│─────────────────────────│
│  VIRTUALS               │
│    ⚽ Virtual Soccer      │
│    🏇 Virtual Horses      │
│─────────────────────────│
│  📞 Live Support         │
│  🔗 Refer & Earn         │
│  👑 VIP Club             │
│  📋 Terms & Conditions   │
│  🛡️ Responsible Gaming   │
│  🌐 Language: EN ▾       │
│  🔑 Login               │
└─────────────────────────┘
```

Active state: Left gold border `4px solid #D4A843` + `background: rgba(212, 168, 67, 0.08)`.

### 1.3 — TopBar

```
┌──────────────────────────────────────────────────────────────────────┐
│  ≡ (mobile)  SPORTSBOOK PLATFORM logo     Home  Live  Casino  Virtuals  Promos │
│                                                    Login  [Sign Up] │
└──────────────────────────────────────────────────────────────────────┘
```

- Logo: left-aligned, bold white "UNDA" + gold "BET"
- Nav links: center, `DM Sans`, subtle hover underline in gold
- Auth CTAs: right-aligned, "Login" ghost button, "Sign Up" gold pill with glow

### 1.4 — Homepage Sections (top to bottom)

| Section | Component | Description |
|---|---|---|
| Hero | `HeroBanner.tsx` | Split panel — left: welcome bonus (KES amount, 3D character, radial gradient #2A1F0A→#0A0A0F), right: sports CTA with glowing ball |
| Popular Games | `PopularGames.tsx` | 🔥 "Popular Games" header + 6-col grid of `GameCard` components |
| Sportsbook Platform Originals | `GameGrid.tsx` | Crash games row (Aviator, JetX, Spaceman, F777, Comet Crash) |
| Recent Wins | `RecentWins.tsx` | Horizontal scrolling ticker showing recent winner amounts |
| Live Matches | `LiveMatchStrip.tsx` | Compact live match cards with pulsing green badges |
| Payment Strip | `PaymentStrip.tsx` | M-Pesa, Airtel Money, Visa, Mastercard logos |
| Live Casino | `GameGrid.tsx` | Live casino game cards |

### 1.5 — Key Micro-Interactions

| Interaction | CSS/JS | Spec |
|---|---|---|
| Card hover | CSS `transform + box-shadow` | `scale(1.04)` + `box-shadow: 0 0 20px rgba(212,168,67,0.4)` over 150ms ease-out |
| Odds flash | CSS `@keyframes` | Background flashes `#E8B84B` then fades to base over 200ms |
| Live badge pulse | CSS `@keyframes` | Green dot scales 1→1.4→1 with opacity pulse, 2s infinite |
| Sidebar active | CSS border-left | `4px solid #D4A843` + bg highlight transition 200ms |
| Skeleton shimmer | CSS `@keyframes` | Gold gradient sweep left→right, infinite 1.5s |
| Button glow | CSS `box-shadow` | Gold glow on hover: `0 0 30px rgba(212,168,67,0.3)` |
| Notification badge | CSS | Gold pill `#D4A843` with white counter text |

---

## Phase 2: Backend Core — Auth, Wallet, Payments (Week 2–3)

**Goal**: Wire the frontend to real backend endpoints. Users can register, login, see their wallet, and deposit/withdraw via M-Pesa.

### 2.1 — Auth System

| Route | Method | Purpose |
|---|---|---|
| `/auth/register` | POST | Phone + password registration → create User + Wallet |
| `/auth/login` | POST | Phone/email + password → JWT access + refresh tokens |
| `/auth/refresh` | POST | Rotate refresh token → new access token |
| `/auth/logout` | POST | Revoke session |
| `/auth/me` | GET | Current user profile |

- **Password hashing**: argon2id (via `argon2` npm package)
- **JWT**: 15-min access tokens, 7-day refresh rotation
- **Session model**: `UserSession` table for refresh token tracking
- **Frontend**: Zustand `authStore` with token persistence in `httpOnly` cookies (set by API)

### 2.2 — Wallet & Ledger

| Route | Method | Purpose |
|---|---|---|
| `/wallets/balance` | GET | Current available + reserved balance |
| `/wallets/transactions` | GET | Paginated ledger entries |
| `/payments/deposit` | POST | Initiate M-Pesa STK Push deposit |
| `/payments/withdraw` | POST | Request withdrawal (pending admin review) |
| `/payments/status/:id` | GET | Check payment status |

- **Double-entry**: Every wallet mutation writes a `LedgerEntry` in the same DB transaction
- **Idempotency**: All payment operations use `idempotencyKey`
- **M-Pesa**: Daraja API STK Push for deposits, B2C for withdrawals

### 2.3 — M-Pesa Integration (Daraja API)

```text
Player taps "Deposit" → Frontend sends amount + phone
→ API calls Daraja STK Push → Player gets M-Pesa prompt on phone
→ Player enters PIN → Safaricom sends callback to /webhooks/providers/mpesa/callback
→ API validates callback → Credits wallet + creates LedgerEntry
→ Frontend polls /payments/status/:id until SUCCEEDED
```

### 2.4 — Frontend ↔ Backend Connection

```text
apps/web/lib/api.ts
├── Base URL from NEXT_PUBLIC_API_URL env var
├── Automatic Authorization header injection from authStore
├── Response interceptor for 401 → auto-refresh
├── Type-safe wrappers using @repo/shared types
└── Error handling → Toast notifications
```

Install in `@repo/web`:
- `zustand` — client state (auth, betslip, odds)
- `@tanstack/react-query` — server state (data fetching, caching, mutations)

---

## Phase 3: Casino & Virtual Games (Week 3–4)

**Goal**: Full casino lobby with real game catalog, game launch flow, and virtual games section.

### 3.1 — Casino Catalog API

| Route | Method | Purpose |
|---|---|---|
| `/games` | GET | Paginated game list with filters (type, provider, search) |
| `/games/:slug` | GET | Single game detail |
| `/games/:slug/launch` | POST | Create `GameSession`, return launch URL |
| `/games/categories` | GET | Available game categories with counts |
| `/games/providers` | GET | Active providers list |

### 3.2 — Casino Game Types

| Type | DB Enum | UI Section | Examples |
|---|---|---|---|
| Crash games | `CRASH` | Sportsbook Platform Originals | Aviator, JetX, Spaceman, F777, Comet Crash |
| Slots | `SLOT` | Slots | Provider-hosted slot games |
| Live casino | `LIVE` | Live Casino | Evolution/Pragmatic tables |
| Table games | `TABLE` | Table Games | Blackjack, Roulette, Baccarat |
| Virtual sports | `VIRTUAL` | Virtuals | Virtual Football, Horses, Dogs |

### 3.3 — Game Launch Flow

```text
Player clicks game card → POST /games/:slug/launch
→ API creates GameSession → returns { launchUrl, sessionId }
→ Frontend opens game in iframe/new tab
→ Provider sends debit/win/refund callbacks to /webhooks/providers/:slug/*
→ Each callback: validate → update GameRound → update Wallet + LedgerEntry
```

### 3.4 — Casino Frontend Pages

| Page | Route | Content |
|---|---|---|
| Casino Lobby | `/casino` | Category tabs + game grid + provider filter + search |
| Game Launch | `/casino/[gameSlug]` | Full-screen iframe with game + back nav |
| Virtuals Lobby | `/virtuals` | Virtual sports games grid |

### 3.5 — Provider Integration Pattern

All providers follow the same adapter pattern:

```text
Provider Callback → /webhooks/providers/:slug/:action
→ Store raw payload in ProviderWebhookEvent
→ Validate signature/auth
→ Process action (debit/win/refund/rollback)
→ Update GameRound + GameTransaction + Wallet + LedgerEntry
→ Return standardized response
```

> [!IMPORTANT]
> Every provider callback must be idempotent. Use `idempotencyKey` to prevent double-processing. Store the raw webhook payload before processing.

---

## Phase 4: Sportsbook — Pre-Match Betting (Week 4–6)

**Goal**: Full sports catalog with pre-match odds, bet placement, bet history, and basic settlement.

### 4.1 — Sports Catalog API

| Route | Method | Purpose |
|---|---|---|
| `/sports` | GET | Active sports list |
| `/sports/:slug` | GET | Sport with competitions |
| `/sports/:slug/events` | GET | Events for a sport (filters: date, competition, status) |
| `/events/:id` | GET | Full event detail with markets + selections + odds |
| `/events/:id/markets` | GET | Markets for an event |

### 4.2 — Bet Placement API

| Route | Method | Purpose |
|---|---|---|
| `/bets/place` | POST | Place a bet (single or multi) |
| `/bets/history` | GET | User bet history (paginated, filterable) |
| `/bets/:id` | GET | Single bet detail with legs |
| `/bets/:id/cashout` | POST | Cash out an open bet |

#### Bet Placement Flow (< 200ms target)

```text
1. Validate user session + wallet status
2. Validate all selections: event active, market open, selection active
3. Check odds freshness (compare submitted odds vs current Redis/DB odds)
4. Calculate total odds + potential payout
5. Check responsible gaming limits (stake limits, loss limits)
6. BEGIN TRANSACTION:
   a. Debit wallet (availableAmount -= stakeAmount)
   b. Create BetSlip (status: ACCEPTED)
   c. Create BetLeg rows for each selection
   d. Create LedgerEntry (BET_DEBIT)
7. COMMIT
8. Return acceptance response
```

### 4.3 — Sports Frontend Components

| Component | Purpose |
|---|---|
| `MatchRow.tsx` | Team names + odds pills (1 / X / 2 format) + live badge + "+N Markets" link |
| `MatchList.tsx` | Grouped by competition, sorted by start time |
| `SportNav.tsx` | Horizontal sport category tabs with icons |
| `CompetitionGroup.tsx` | League header + list of matches |
| `BetSlip.tsx` | Right-side panel: selections, stake input, place bet CTA |
| `BetSlipDrawer.tsx` | Mobile: bottom sheet with bet slip |

### 4.4 — Odds Display

- Format: Decimal (default for Kenya market)
- Font: JetBrains Mono for all odds values
- Odds pills: `bg-[#1E2030]` default → `bg-[#D4A843]` on selection/hover
- Odds change: Flash yellow animation (200ms) when odds update
- Suspended: Greyed out pill with lock icon

---

## Phase 5: Live Betting & Real-Time (Week 6–8)

**Goal**: WebSocket-powered live odds, in-play betting, live match tracking.

### 5.1 — WebSocket Architecture

```text
API adds WebSocket endpoint: ws://api/ws/odds
→ Client subscribes to event IDs
→ Server pushes delta odds updates from Redis pub/sub
→ Client updates Zustand oddsStore → React re-renders odds pills
→ Odds change triggers flash animation
```

### 5.2 — Live Page Features

| Feature | Component | Details |
|---|---|---|
| Live match list | `LiveMatchList.tsx` | Green left border, pulsing "LIVE" badge, auto-updating odds |
| Match tracker | `MatchTracker.tsx` | Score, time, key events (goals, cards) |
| Live stats | `MatchStats.tsx` | Possession, shots, corners |
| In-play markets | `LiveMarkets.tsx` | Expanded market list with fast-updating odds |

### 5.3 — Cash-Out

```text
Player has open bet → "Cash Out" button shows calculated amount
→ POST /bets/:id/cashout
→ API recalculates based on current odds
→ Settles bet, credits wallet with cashout amount
→ LedgerEntry: BET_WIN_CREDIT (partial)
```

---

## Phase 6: Admin Dashboard Upgrade (Week 6–8, parallel with Phase 5)

**Goal**: Rebuild the admin dashboard with the same dark premium aesthetic, improved UX, and all 17 screens from the handover doc.

> [!NOTE]
> The admin dashboard runs on the same Next.js app under `/admin/*` routes, gated by admin session auth. This keeps the monorepo simple.

### 6.1 — Admin Routes

```text
/admin/login              ← Admin login (separate from player auth)
/admin                    ← Dashboard overview (charts, KPIs)
/admin/users              ← User search + profile viewer
/admin/users/[id]         ← User detail (profile, wallet, bets, games, KYC, notes)
/admin/wallets            ← Wallet overview, balance search
/admin/ledger             ← Ledger entry browser
/admin/deposits           ← Deposit list + filters
/admin/withdrawals        ← Withdrawal queue + review actions
/admin/bets               ← Bet history browser
/admin/games              ← Game rounds + transactions
/admin/providers          ← Provider catalog + health status
/admin/webhooks           ← Webhook event log
/admin/reconciliation     ← Reconciliation runs
/admin/risk               ← Risk flag review queue
/admin/kyc                ← KYC document review queue
/admin/responsible        ← Responsible gaming limits + exclusions
/admin/audit              ← Audit log viewer
/admin/reports            ← Reports dashboard (DailyReportMetric charts)
/admin/settings           ← Roles, permissions, admin user management
```

### 6.2 — Dashboard KPI Cards (from existing screenshot, upgraded)

| KPI | Source | Display |
|---|---|---|
| Daily Deposits | `DailyReportMetric.depositAmount` | Chart + total |
| Daily Withdrawals | `DailyReportMetric.withdrawalAmount` | Chart + total |
| Net Amount | deposits - withdrawals | Donut chart (green/purple) |
| Active Users | `DailyReportMetric.activeUsers` | Counter + trend |
| GGR | stake - payout | Line chart |
| Open Risk Flags | `RiskFlag.status = OPEN` | Counter with severity breakdown |
| Pending Withdrawals | `PaymentTransaction.withdrawalReview = PENDING` | Counter + queue link |
| Pending KYC | `KycRecord.status = PENDING` | Counter + queue link |

### 6.3 — Admin API Routes

```text
/admin/auth/login         POST  ← Admin login
/admin/auth/me            GET   ← Current admin user
/admin/users              GET   ← Paginated user list
/admin/users/:id          GET   ← User detail
/admin/users/:id/wallet   GET   ← User wallet + ledger
/admin/users/:id/notes    POST  ← Add admin note
/admin/wallets/adjust     POST  ← Manual wallet adjustment (audit logged)
/admin/withdrawals        GET   ← Withdrawal review queue
/admin/withdrawals/:id    PATCH ← Approve/reject withdrawal
/admin/risk               GET   ← Risk flag queue
/admin/risk/:id           PATCH ← Resolve/dismiss flag
/admin/kyc                GET   ← KYC review queue
/admin/kyc/:id            PATCH ← Approve/reject KYC
/admin/reports/daily      GET   ← Daily metrics
/admin/reports/financial  GET   ← Financial summary
/admin/audit              GET   ← Audit logs
/admin/providers          GET   ← Provider list
/admin/providers/:id      PATCH ← Update provider status
/admin/roles              GET   ← RBAC roles
/admin/permissions        GET   ← Available permissions
```

---

## Phase 7: Settlement, Risk & Compliance (Week 8–10)

**Goal**: Automated bet settlement, risk flagging, responsible gaming enforcement, and regulatory reporting.

### 7.1 — Settlement Pipeline

```text
Result arrives (webhook/feed) → Update Selection statuses (WON/LOST/VOID)
→ BullMQ settlement job per event:
  1. Find all BetLegs linked to settled Selections
  2. Update BetLeg statuses
  3. Check if all legs on each BetSlip are settled
  4. Settle BetSlip:
     - All legs WON → status: WON, credit wallet with settledPayout
     - Any leg LOST → status: LOST, no payout
     - Any leg VOID → recalculate odds excluding void legs
  5. Create LedgerEntry (BET_WIN_CREDIT or BET_REFUND)
  6. Emit settlement event for compliance
```

### 7.2 — Risk Engine

| Check | Trigger | Action |
|---|---|---|
| Stake limit exceeded | Bet placement | Reject bet, create RiskFlag |
| Velocity check | Multiple bets < 30s | Flag for review |
| Large payout | Settlement > threshold | Flag for manual review |
| Multi-account | Same device/IP, different user | Flag for review |
| Responsible gaming | Deposit/stake/loss limits | Block action, notify user |

### 7.3 — Responsible Gaming

- Deposit limits checked at deposit time
- Stake limits checked at bet placement time
- Loss limits checked at bet placement time
- Session time limits: frontend timer + API session tracking
- Self-exclusion: checked at login, deposit, bet, game launch
- Reality check popup: frontend timer after 60 minutes continuous session

### 7.4 — Kenya Tax Compliance

| Tax | Rate | Applied At |
|---|---|---|
| Excise tax | 12.5% on stake | Bet placement — deducted from stake before calculating odds |
| Withholding tax | 20% on net winnings | Settlement — deducted from payout |

Both tax calculations happen **only in the backend** settlement/bet service. Never in the frontend.

---

## Phase 8: Provider Feed Integration (Week 10–12)

**Goal**: Connect real odds/data providers for live sports data.

### 8.1 — Feed Adapter Pattern

```text
Provider Feed → Feed Adapter (normalize) → Upsert to DB
                                         → Publish to Redis (live cache)
                                         → WebSocket broadcast (live odds)
```

### 8.2 — Provider Priority

| Priority | Provider | Data Type | Protocol |
|---|---|---|---|
| 1 | API-Sports | Pre-match fixtures + odds | REST (cheaper for MVP) |
| 2 | Spribe | Crash games (Aviator) | REST + WebSocket |
| 3 | Pragmatic Play | Slots + live casino | REST + WebSocket |
| 4 | Safaricom Daraja | M-Pesa payments | REST + STK Push |
| 5 | Smile Identity | KYC verification | REST |
| 6 | Sportradar UOF | Pre-match (upgrade from API-Sports) | AMQP |
| 7 | LSports TRADE | Live odds | TCP |
| 8 | Kiron Interactive | Virtual sports | WebSocket |
| 9 | Evolution Gaming | Live casino tables | REST + WebSocket |

---

## Phase Summary & Execution Order

| Phase | Name | Duration | Focus | Depends On |
|---|---|---|---|---|
| **Pre-0** | Foundation Hardening | 3–5 days | Design system, API scaffold, DB migration, shared types | Nothing |
| **1** | Frontend Shell | 2 weeks | Layout chrome, homepage, all pages with mock data | Pre-0 |
| **2** | Auth + Wallet + Payments | 1.5 weeks | Registration, login, M-Pesa deposit/withdraw | Pre-0 |
| **3** | Casino + Virtuals | 1.5 weeks | Game catalog, launch flow, virtual games | Phase 1, 2 |
| **4** | Sportsbook Pre-Match | 2 weeks | Sports catalog, bet placement, bet history | Phase 1, 2 |
| **5** | Live Betting | 2 weeks | WebSocket odds, in-play betting, cash-out | Phase 4 |
| **6** | Admin Dashboard | 2 weeks (parallel) | All 17 admin screens, KPI charts | Phase 2 |
| **7** | Settlement + Risk | 2 weeks | Auto-settlement, risk flags, responsible gaming, tax | Phase 4, 5 |
| **8** | Provider Integration | 2+ weeks | Real data feeds, KYC, production payments | Phase 3, 4, 7 |

```mermaid
gantt
    title Sportsbook Platform Build Phases
    dateFormat YYYY-MM-DD
    axisFormat %b %d

    section Foundation
    Pre-Phase 0 - Design System + Scaffold    :p0, 2026-06-12, 5d

    section Frontend
    Phase 1 - Frontend Shell + Homepage        :p1, after p0, 14d

    section Backend Core
    Phase 2 - Auth + Wallet + M-Pesa           :p2, after p0, 10d

    section Games
    Phase 3 - Casino + Virtuals                :p3, after p1, 10d

    section Sports
    Phase 4 - Sportsbook Pre-Match             :p4, after p1, 14d
    Phase 5 - Live Betting + WebSocket         :p5, after p4, 14d

    section Admin
    Phase 6 - Admin Dashboard                  :p6, after p2, 14d

    section Platform
    Phase 7 - Settlement + Risk + Compliance   :p7, after p5, 14d
    Phase 8 - Provider Integration             :p8, after p7, 14d
```

---

## Verification Plan

### Automated Tests

```bash
# TypeScript type checking across all packages
pnpm typecheck

# Lint all packages
pnpm lint

# Build all packages (catches import/export issues)
pnpm build

# API route tests (to be added)
pnpm --filter @repo/api test

# E2E tests (Playwright — to be added in Phase 5+)
pnpm --filter @repo/web test:e2e
```

### Manual Verification

- **Phase 1**: Visual QA — open site in browser, verify dark theme, responsive layout, animations
- **Phase 2**: Register → login → deposit (mock M-Pesa in dev) → check wallet balance
- **Phase 3**: Browse casino → launch game (iframe) → verify game session created
- **Phase 4**: Browse sports → add to betslip → place bet → verify in bet history
- **Phase 5**: Open live page → verify odds update in real-time via WebSocket
- **Phase 6**: Admin login → verify all 17 screens render with real data
- **Phase 7**: Settle a bet → verify payout + tax deduction + ledger entries
- **Phase 8**: Verify provider callbacks create correct DB records

---

## Open Questions

> [!IMPORTANT]
> **Provider credentials**: Do you already have sandbox/test credentials for any providers (Spribe, Pragmatic Play, API-Sports, Daraja)? This affects whether Phase 3/8 uses real or mocked integrations.

> [!IMPORTANT]
> **Domain & SSL**: What's the production domain? Is Cloudflare already set up in front of DigitalOcean, or are we using DO's built-in SSL?

> [!WARNING]
> **Mobile app**: The blueprint mentions React Native / Expo. Are we building that in a future phase, or is the responsive web app sufficient for launch?

> [!NOTE]
> **Admin dashboard URL**: Should the admin run at `admin.sportsbook.example` (subdomain) or `sportsbook.example/admin` (path-based)? Path-based is simpler in the monorepo.

> [!NOTE]
> **Existing user data**: Is there any existing user/bet/game data from the current Sportsbook Platform site that needs to be migrated into the new schema?
