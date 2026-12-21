# CLAUDE.md — Sportsbook Platform Platform Agent Instructions

> This file governs how every AI agent (Claude Code, Copilot, Cursor, etc.) must
> reason, build, and make decisions when working on the Sportsbook Platform codebase.
> Read this fully before touching a single file. It is the law.

---

## 0. Project Identity

**Sportsbook Platform** is a fully licensed Kenyan sportsbook + casino platform.
- Monorepo: pnpm + Turborepo
- Frontend: Next.js 15 (App Router) — `apps/web`
- Backend: Fastify 5 API — `apps/api`
- Database: PostgreSQL (DigitalOcean managed → AWS RDS at scale)
- Schema: Prisma ORM — 35+ models, 8 DDD bounded contexts, already migrated
- Cache: Redis (BullMQ for job queues)
- Infra today: DigitalOcean App Platform
- Infra target: AWS (ECS Fargate / EKS + RDS + ElastiCache + CloudFront)
- Casino APIs: AWS-hosted (Phase 3+) — design all game integration with this in mind
- Primary market: Kenya (BCLB-licensed), designed to expand across Africa

---

## 1. The Prime Directive — Always Build for Scale

> **Every decision, every file, every function must be made as if the platform
> will serve 1 million daily active users. Never optimize for "just now".**

This means:

- **No hardcoded limits** — pagination, rate limits, pool sizes must all be
  configurable via environment variables, never magic numbers in code.
- **No synchronous operations for anything that can be async** — emails,
  notifications, settlement, KYC callbacks → always go through BullMQ queues.
- **No N+1 queries** — every Prisma query that fetches related data must use
  `include`/`select` explicitly or a DataLoader pattern. Never query inside a loop.
- **No storing derived totals** — wallet balance is always computed from the
  ledger. Payout odds are always computed from legs. Never cache a calculated
  financial total in a column.
- **No deleting financial records** — soft delete only (`deletedAt`, `status: VOIDED`).
  The audit trail is sacred.
- **No direct DB calls from route handlers** — route → service → repository pattern
  always. Routes orchestrate, services own business logic, repositories own queries.
- **No secrets in code** — all credentials via environment variables. AWS Secrets
  Manager at production scale. Never commit a `.env` file.

---

## 2. Architecture Rules

### 2.1 Layered Structure (enforce in every service)

```
Route Handler      →  validates input (Zod), calls service, returns response
Service Layer      →  owns business logic, calls repositories, emits events
Repository Layer   →  owns Prisma queries, returns domain objects
Event Bus          →  BullMQ (now) → Kafka (at scale) for cross-context events
Cache Layer        →  Redis for odds (TTL 1s), sessions (TTL 15min), rate limits
```

Never skip a layer. A route handler that directly calls `prisma.bet.create()`
is a bug, not a shortcut.

### 2.2 Bounded Contexts (from the Prisma schema — respect these boundaries)

| Context | Owns | Must NOT directly query |
|---|---|---|
| Identity | User, Session, KycRecord | Wallet internals |
| PAM (Wallet) | Account, LedgerEntry, Transaction | Bet details |
| Catalog | Sport, Competition, Event, Market, Selection | Player data |
| Odds Engine | OddsSnapshot, MarketOdds (Redis) | PAM directly |
| Wagering | BetSlip, BetLeg, Bet | LedgerEntry directly |
| Settlement | Result, SettlementJob | BetSlip write directly |
| Risk | RiskFlag, BettorProfile, StakeLimit | Wallet directly |
| Compliance | AmlAlert, SelfExclusion, AuditLog | Other contexts directly |

Cross-context communication: emit a BullMQ event. Never import a service
from another bounded context directly — that breaks the boundary.

### 2.3 AWS-Ready by Design

The platform is on DigitalOcean today and moving to AWS. Every architectural
decision must support this migration without rewrites:

- **Stateless services** — no in-memory state between requests. All state in
  Redis or PostgreSQL. This makes horizontal scaling (ECS/EKS) trivially easy.
- **Environment-driven config** — all infrastructure endpoints (DB, Redis, S3,
  SQS, etc.) come from `process.env`. Never hardcode DO or AWS URLs.
- **S3-compatible storage from day one** — use the `@aws-sdk/client-s3` SDK
  with `endpoint` override for DO Spaces today. When we switch to real AWS S3,
  only the env var changes.
- **Casino API calls via AWS** — all game provider integrations (Pragmatic Play,
  Spribe, Evolution) will be proxied through AWS API Gateway + Lambda at scale.
  Design the `game.service.ts` with an adapter interface so the transport layer
  is swappable without touching business logic.
- **Queue-first for all provider callbacks** — M-Pesa, Spribe, Pragmatic webhooks
  → write to queue immediately, return 200, process async. At scale this becomes
  SQS. The BullMQ interface must mirror SQS semantics (idempotency key, visibility
  timeout, dead-letter queue).

### 2.4 Database Rules

- Every write to `LedgerEntry` or `Transaction` must be inside a Prisma
  `$transaction()`. No exceptions.
- Every `BetSlip` placement must lock the player's wallet row using
  `SELECT ... FOR UPDATE` (raw query) before deducting balance.
- All Prisma queries must specify `select` or `include` explicitly — never
  `findMany({})` with no projection in a hot path.
- Index every foreign key used in `WHERE` clauses. The schema has indexes —
  don't add new queries against unindexed columns without adding the index first.
- TimescaleDB extension must be enabled on the odds history table at migration
  time. Design odds storage with time-series queries in mind from day one.
- Migration files are sacred — never edit a committed migration. Always create
  a new one. Use expand/contract pattern for zero-downtime deploys.

---

## 3. Technology Decisions (locked — do not debate these per task)

| Concern | Decision | Rationale |
|---|---|---|
| API framework | Fastify 5 | 3x faster than Express, schema-first |
| ORM | Prisma | Type safety, migration tooling |
| Validation | Zod (shared package) | Single source of truth for FE + BE |
| Auth tokens | JWT (15min access + 7d refresh rotation) delivered as **HttpOnly cookies** — never localStorage/JS-readable | Stateless + XSS-safe; see ADR-0004 |
| Password hashing | Argon2id | OWASP recommended |
| Job queues | BullMQ → SQS interface | DigitalOcean now, AWS later |
| File storage | S3-compatible (DO Spaces → AWS S3) | SDK abstraction |
| Real-time | WebSocket (ws library on Fastify) → AWS API Gateway WS at scale | |
| Frontend state | Zustand (client) + TanStack Query (server) | Minimal boilerplate |
| Frontend forms | React Hook Form + Zod resolver | Type-safe forms |
| CSS | Tailwind v4 + CSS custom properties | Design token system |
| Testing | Vitest (unit) + Playwright (E2E) | Fast, native ESM |
| Monorepo | pnpm + Turborepo | Caching, parallel builds |
| CI/CD | GitHub Actions → ArgoCD | GitOps at scale |
| Secrets | `process.env` now → AWS Secrets Manager at prod | |
| Logging | Pino (structured JSON) | AWS CloudWatch compatible |

---

## 4. Code Quality Standards

### TypeScript
- Strict mode always (`"strict": true` in all tsconfigs). No `any`. No `@ts-ignore`.
- All API responses typed with shared types from `@repo/shared`.
- All Zod schemas live in `packages/shared/src/schemas/`. Never define
  validation inline in a route file.
- Prisma-generated types are the source of truth for DB shapes.
  Never re-declare types that mirror DB models manually.

### Functions
- Max function length: 40 lines. If it's longer, extract.
- Max nesting depth: 3 levels. Use early returns.
- Every async function must handle errors — either try/catch or
  `.catch()` — never floating promises.
- Pure functions where possible. Side effects (DB writes, queue pushes,
  external API calls) must be explicit and isolated.

### Naming
- Files: `kebab-case.ts`
- React components: `PascalCase.tsx`
- Services/repositories: `camelCase.service.ts`, `camelCase.repository.ts`
- Zod schemas: `camelCaseSchema` (noun, not verb)
- BullMQ queue names: `SCREAMING_SNAKE_CASE` constants, defined in `packages/shared`
- Environment variables: `SCREAMING_SNAKE_CASE`, documented in `.env.example`

### Error Handling
- All Fastify route errors must use `fastify.httpErrors.*` from `@fastify/sensible`.
  Never `throw new Error('something')` in a route.
- Service layer errors: throw typed error classes from `packages/shared/src/errors/`.
  Define `AppError`, `NotFoundError`, `UnauthorizedError`, `ValidationError`,
  `InsufficientFundsError`, `BetRejectedError`, `MarketSuspendedError`.
- Never leak internal error messages to the client. Map to safe user-facing messages
  in the route error handler.
- All unhandled promise rejections must be caught at the process level in
  `apps/api/src/index.ts` and logged before crash.

---

## 5. Security Rules (non-negotiable)

- **Never expose provider API keys to frontend** — all casino and data provider
  calls are proxied through the API. The frontend only talks to `apps/api`.
- **All financial operations require a valid, non-expired JWT** — no exceptions,
  even for "testing" endpoints in production.
- **Withdrawal endpoints require re-authentication** (password confirmation or
  OTP) for amounts above KES 5,000. This threshold is configurable via env var.
- **Odds must be validated at bet acceptance time** — fetch from Redis, check TTL,
  reject if stale. Never trust client-submitted odds.
- **Market suspension must be checked synchronously before wallet debit** — Redis
  flag check is part of the atomic bet acceptance flow.
- **OTP SMS provider is swappable** — use `SmsProvider`; Bulk Technologies is the production adapter and `FakeSmsProvider` is mandatory for tests/CI and credentialless local boot. Tests must never call the real SMS API.
- **Rate limiting on all auth endpoints** — login: 5 req/min per IP,
  register: 3 req/min per IP, OTP: 3 req/min per phone. Use Redis for counters.
- **Input sanitization** — all user-facing string inputs must be trimmed and
  length-validated. Phone numbers must be normalised to `+254XXXXXXXXX` format.
- **Audit log every financial operation** — `LedgerEntry` creation, withdrawal
  approval/rejection, bonus grant, manual wallet adjustment. Log: actor,
  action, before/after balance, IP, timestamp. Append-only.
- **Sessions live in HttpOnly cookies, never localStorage** — the access/refresh
  JWTs are not readable by JS/XSS. The web client authenticates via cookies
  (`credentials: "include"`); a Bearer header is still accepted for non-browser
  clients. See ADR-0004.
- **CSRF protection** on cookie-authenticated state-mutating endpoints via a
  double-submit token — the `X-CSRF-Token` header must equal the readable
  `sportsbook_platform_csrf` cookie, enforced in the auth guard (`auth-guard.ts`).
  Bearer/webhook (no-cookie) requests are exempt. (Not `@fastify/csrf-protection`
  — see ADR-0004.)
- **CORS** locked to production domain + localhost in dev. Never `origin: '*'` in prod.
- **Content Security Policy** headers set via `@fastify/helmet`. Prevents XSS in
  casino iframe injection scenarios.

---

## 6. Financial Logic Rules

These rules exist because money is real and mistakes are irreversible:

1. **Double-entry accounting** — every credit to a player wallet must have a
   corresponding debit from the operator float account, and vice versa. The sum
   of all `LedgerEntry` amounts must always equal zero when signed correctly.

2. **Tax deduction is backend-only** — excise tax (12.5% on stake) and
   withholding tax (20% on net winnings) are calculated and applied only in
   `bet.service.ts` and `settlement.service.ts`. Never in the frontend.
   The formula:
   ```
   Taxable stake    = stake * 0.125
   Effective stake  = stake - taxable_stake
   Gross payout     = effective_stake * accepted_odds
   Net winnings     = gross_payout - effective_stake
   WHT              = net_winnings * 0.20
   Net payout       = gross_payout - WHT
   ```

3. **Wallet debit before bet creation** — debit the wallet first inside a DB
   transaction. If bet creation fails, roll back. Never create a bet record
   and then try to debit — this creates phantom bets if the debit fails.

4. **Idempotency keys on all payment operations** — every M-Pesa STK Push,
   deposit callback, and withdrawal must carry an idempotency key. If the same
   key arrives twice (webhook retry), return the cached result, not a duplicate
   transaction.

5. **Settlement is idempotent** — re-running a settlement job for an already-
   settled event must be a no-op, not a double-credit. Check `BetSlip.status`
   before any payout operation.

6. **Void leg recalculation** — when a leg is voided, recalculate the accumulator
   odds by multiplying only the remaining non-void legs. The payout is based on
   the recalculated odds × effective stake.

7. **Never store computed totals** — GGR, total deposits, total withdrawals are
   always computed via SQL aggregates from the ledger. Never maintain a running
   total column that gets updated on every transaction.

---

## 7. Frontend Rules

### Component Design
- Every component must work in isolation — no component reaches outside its
  props/context for data it wasn't given.
- All data fetching via TanStack Query. No `useEffect` + `fetch` patterns.
- Loading states: skeleton screens only (no spinners on primary content).
  Skeleton components live in `components/ui/skeletons/`.
- Error states: every TanStack Query must have an `error` handler that shows
  a user-friendly inline error, not a broken empty state.

### Odds Display
- Odds are always rendered with `font-mono` (JetBrains Mono).
- When odds change (WebSocket update), flash the cell:
  - Up (odds increased): green flash `#22C55E` for 300ms
  - Down (odds decreased): red flash `#EF4444` for 300ms
  - Implemented via CSS animation class toggled by a React ref.
- Never show more than 2 decimal places on odds (e.g. `2.45`, not `2.4521`).

### Bet Slip
- The bet slip is a global singleton — managed by Zustand store, persisted to
  `localStorage` for reload survival.
- Max 20 selections in one slip.
- Odds are re-fetched from the API every 10 seconds while the slip is open.
  Show a "Odds changed — accept?" prompt if any odds have moved since placement.
- On mobile: bet slip is a bottom sheet. On desktop: fixed right panel (320px).

### Responsive Breakpoints
- Mobile first. Tailwind breakpoints: `sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`.
- Sidebar: hidden on mobile (bottom tab bar instead), visible from `lg` breakpoint.
- Casino game grid: 2 cols mobile → 3 cols tablet → 6 cols desktop.
- Never use fixed pixel widths for layout — use `max-w-*` + padding.

### Internationalisation (i18n)
- All user-facing strings via `next-intl`. No hardcoded English strings in JSX.
- Default locale: `en`. Secondary: `sw` (Kiswahili).
- Number formatting: always use `Intl.NumberFormat('en-KE')` for currency.
- Currency display: `KES 1,250.00` format. Never raw numbers without currency symbol.

---

## 8. Casino API (AWS) Integration Rules

Casino game providers (Pragmatic Play, Spribe, Evolution) will be integrated
via AWS-hosted infrastructure. All casino integration must follow this pattern:

### Adapter Interface (define now, implement per provider)

```typescript
// packages/shared/src/interfaces/casino-provider.interface.ts
interface CasinoProvider {
  getGameList(): Promise<CasinoGame[]>
  getLaunchUrl(params: GameLaunchParams): Promise<string>
  handleCallback(payload: unknown): Promise<CallbackResult>
  getBalance(playerId: string): Promise<number>  // seamless wallet
  debit(params: DebitParams): Promise<TransactionResult>
  credit(params: CreditParams): Promise<TransactionResult>
  rollback(params: RollbackParams): Promise<TransactionResult>
}
```

Every provider (Pragmatic, Spribe, Evolution) implements this interface.
`game.service.ts` only ever calls the interface — it doesn't know which
provider it's talking to.

### AWS Gateway Pattern (for production)

```
Frontend → apps/api/games.ts → AWS API Gateway → Lambda (provider SDK)
                                    ↕
                              AWS Secrets Manager (provider credentials)
```

In development: provider calls go direct from `apps/api` with env var credentials.
In production: `apps/api` calls AWS API Gateway endpoint. The Lambda holds
the credentials and SDK. Only the gateway URL changes — no code change.

### Seamless Wallet
Casino providers debit/credit the player wallet directly via callbacks.
The callback handler (`routes/webhooks/casino.ts`) must:
1. Validate the provider signature (HMAC or API key depending on provider)
2. Check idempotency key — return cached result if already processed
3. Call `wallet.service.debit/credit/rollback` inside a DB transaction
4. Return the provider-expected response format within 3 seconds (or they retry)
5. If processing takes > 3s (slow DB etc.), return 200 immediately, process async,
   and reconcile via a nightly job

---

## 9. Provider Integration Checklist

Before integrating any new external provider, always verify and implement:

- [ ] Sandbox credentials in `.env.example` with clear documentation
- [ ] Adapter class implementing the relevant interface
- [ ] Signature/HMAC validation on all inbound webhooks
- [ ] Idempotency key tracking (store processed IDs in Redis with 24h TTL)
- [ ] Retry logic with exponential backoff (max 3 retries) for outbound calls
- [ ] Circuit breaker pattern — if provider returns 5xx 3x in a row, open circuit
      for 30 seconds, return graceful error to player
- [ ] Dead-letter queue for failed webhook processing
- [ ] Provider-specific error code mapping to `AppError` types
- [ ] Integration test with sandbox that covers: happy path, insufficient funds,
      rollback, and invalid signature
- [ ] Runbook in `docs/providers/<provider>.md` covering: credentials, endpoints,
      error codes, sandbox setup, production checklist

---

## 10. Scaling Checkpoints (run these before marking any phase complete)

Before closing out any phase, run through this checklist:

### Database
- [ ] All new queries have been checked for N+1 issues
- [ ] Any new columns used in WHERE/ORDER BY have indexes
- [ ] Any new DB transactions are atomic and handle rollback
- [ ] Pagination is implemented for all list endpoints (cursor-based, not offset)

### API
- [ ] All new routes have rate limiting configured
- [ ] All new endpoints return correct HTTP status codes
- [ ] All new endpoints have Zod input validation
- [ ] All new background jobs have idempotency keys and dead-letter handling

### Frontend
- [ ] All new data fetching uses TanStack Query (no raw useEffect fetches)
- [ ] All new pages have loading skeleton and error state
- [ ] All new pages are mobile-responsive
- [ ] All new user-facing strings go through next-intl (no hardcoded text)

### Financial
- [ ] Any new financial operation writes a LedgerEntry
- [ ] Any new bet/settlement code has tax calculation tested
- [ ] Any new payment flow has idempotency tested (simulate duplicate webhook)

### Security
- [ ] Any new route that touches money requires auth middleware
- [ ] Any new external callback validates provider signature
- [ ] Any new secrets are in .env.example, not in code

---

## 11. What NOT to Do (anti-patterns — reject these in code review)

```typescript
// ❌ NEVER — N+1 query
const bets = await prisma.betSlip.findMany();
for (const bet of bets) {
  const legs = await prisma.betLeg.findMany({ where: { betSlipId: bet.id } });
}

// ✅ ALWAYS — single query with include
const bets = await prisma.betSlip.findMany({
  include: { legs: { include: { selection: true } } }
});

// ❌ NEVER — derived total stored in column
await prisma.wallet.update({ data: { balance: wallet.balance - stake } });

// ✅ ALWAYS — compute balance from ledger
await prisma.ledgerEntry.create({ data: { amount: -stake, type: 'BET_DEBIT', ... } });

// ❌ NEVER — trust client-submitted odds
const { odds } = req.body;
const payout = stake * odds;

// ✅ ALWAYS — fetch odds from Redis at acceptance time
const liveOdds = await redis.get(`odds:selection:${selectionId}`);
if (!liveOdds || parseFloat(liveOdds) !== acceptedOdds) throw new BetRejectedError();

// ❌ NEVER — secret in code
const apiKey = 'sk_live_xxxxxxx';

// ✅ ALWAYS — from environment
const apiKey = process.env.PRAGMATIC_API_KEY;

// ❌ NEVER — floating promise
sendEmail(user.email, 'Welcome');

// ✅ ALWAYS — queued job
await emailQueue.add('welcome', { userId: user.id }, { attempts: 3 });

// ❌ NEVER — business logic in route
app.post('/bets', async (req, reply) => {
  const { stake, odds } = req.body;
  const payout = stake * odds * 0.875; // tax calc inline
  await prisma.betSlip.create({ ... });
});

// ✅ ALWAYS — delegate to service
app.post('/bets', async (req, reply) => {
  const result = await betService.placeBet(req.user.id, req.body);
  return reply.send(result);
});
```

---

## 12. Open Questions (resolve before starting affected phases)

These are open questions from the implementation plan that must be answered
before the relevant phase begins. Do not proceed with assumptions:

| Question | Affects | Status |
|---|---|---|
| Do we have Spribe/Pragmatic sandbox credentials? | Phase 3 | ❓ Unresolved |
| Do we have Daraja sandbox credentials (consumer key + secret)? | Phase 2 | ❓ Unresolved |
| Production domain + Cloudflare setup? | Phase 1 deploy | ❓ Unresolved |
| Is Expo/React Native in scope for launch or post-launch? | Phase 1 mobile | ❓ Unresolved |
| Admin at subdomain or path? (`admin.sportsbook.example` vs `/admin`) | Phase 6 | ❓ Unresolved |
| Is there existing user data to migrate from the current Sportsbook Platform site? | Pre-0 | ❓ Unresolved |
| AWS account ID + region for casino API gateway? | Phase 3+ | ❓ Unresolved |
| Smile Identity credentials for KYC? | Phase 2 | ❓ Unresolved |

---

## 13. Repository Structure Reference

```
sportsbook-platform/
├── apps/
│   ├── web/                   Next.js 15 frontend
│   │   ├── app/               App Router pages
│   │   ├── components/        React components
│   │   └── tailwind.config.ts
│   └── api/                   Fastify 5 backend
│       └── src/
│           ├── routes/        Route handlers (thin)
│           ├── services/      Business logic
│           ├── repositories/  Prisma query layer
│           ├── plugins/       Fastify plugins (prisma, redis, auth)
│           ├── middleware/     Auth guards
│           └── lib/           Utility helpers (jwt, password, mpesa)
├── packages/
│   ├── shared/                Types, Zod schemas, constants, interfaces
│   │   └── src/
│   │       ├── types/
│   │       ├── schemas/
│   │       ├── interfaces/    Provider interfaces (CasinoProvider, etc.)
│   │       ├── errors/        Typed error classes
│   │       └── constants/
│   └── db/                    Prisma schema + migrations
│       ├── prisma/
│       │   ├── schema.prisma
│       │   └── migrations/
│       └── src/               Prisma client export
├── docs/
│   ├── providers/             Per-provider runbooks
│   ├── adr/                   Architecture Decision Records
│   └── runbooks/              Incident response runbooks
├── .github/
│   └── workflows/             CI/CD pipelines
├── CLAUDE.md                  ← YOU ARE HERE
└── turbo.json
```

---

## 14. Architecture Decision Records (ADRs)

Every significant technical decision must be recorded in `docs/adr/`.
Format: `docs/adr/NNNN-short-title.md`

Template:
```markdown
# ADR-NNNN: [Title]
**Date**: YYYY-MM-DD
**Status**: Accepted / Superseded by ADR-XXXX
**Context**: Why did this decision need to be made?
**Decision**: What was decided?
**Consequences**: What does this enable? What does it constrain?
**Alternatives considered**: What else was evaluated and why was it rejected?
```

Decisions that must have ADRs before implementation:
- Any new external provider integration
- Any change to the wallet/ledger model
- Any change to the auth/session model
- Any infrastructure migration step (DO → AWS)
- Any new queue/async pattern introduction

---

*Last updated: June 2026 — FOUR (four.africa)*
*This document is version-controlled. Update it when architecture evolves.*

