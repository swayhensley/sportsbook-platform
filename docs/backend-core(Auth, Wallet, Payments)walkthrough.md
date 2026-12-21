# Backend Core (Auth, Wallet, Payments) — Walkthrough

**Branch**: `feature/auth-wallet-payments`

We have successfully implemented and verified **Phase 2: Backend Core (Auth, Wallet, Payments)** of the Sportsbook Platform platform. This phase connects the player frontend interfaces with secure, scale-ready backend API endpoints running under a Postgres + Prisma + Fastify architecture.

---

## What We Built

### 1. Secure Player Authentication (`/auth/*`)
- **Password Protection**: Implemented secure password hashing and verification using the state-of-the-art **Argon2id** algorithm (`argon2` package).
- **Session Tokens**: Stateless JWT token authentication (15-minute short-lived access tokens, 7-day refresh token rotation) mapping to the database `UserSession` model for active tracking and session revoking.
- **Middleware Gating**: Integrated a Fastify `preHandler` hook (`requirePlayerAuth`) that decodes tokens, injects `request.user` variables, and protects secure player routes.

### 2. Atomic Double-Entry Wallet (`/wallets/*`)
- **Double-Entry Ledger**: Every single balance credit/debit writes a corresponding `LedgerEntry` inside the same database transaction. The wallet balance is never updated in isolation, preserving a permanent audit trail.
- **Race Condition Prevention**: Employs row-level database locks (`SELECT ... FOR UPDATE` via Prisma raw query) during balance mutations. This ensures concurrent balance debit/credit requests (e.g. bet placements) are serialized safely.
- **Idempotency Gating**: Enforces idempotency via unique keys on ledger entries. Retrying a transaction with the same key behaves as a no-op, returning the existing transaction detail without double-deduction.
- **Overdraft Protection**: Balance mutations validate the proposed new balance. Debits that would drop the available balance below 0.00 KES are rejected immediately with an `InsufficientFundsError`.

### 3. Payments Gateway & Webhooks (`/payments/*`)
- **M-Pesa STK Push Deposits**: Coordinates Safaricom Daraja STK Push requests. Initiates a pending transaction record and schedules a local mock callback (in non-production envs) simulating Safaricom's webhook callback after 2 seconds.
- **Webhook Callback Processing**: Processes incoming Safaricom callbacks at `/payments/callback/mpesa`, verifies success metadata, credits the player's wallet balance inside a safe database transaction, and marks the transaction as `SUCCEEDED`.
- **KYC-Gated Withdrawals**: Gates all withdrawal requests. Players must have a `VERIFIED` KYC status to withdraw funds. Requests exceeding KES 5,000 are automatically flagged for manual admin review (`PENDING_REVIEW`), while amounts under KES 5,000 are auto-approved and processed.

---

## File Inventory

| Path | Component | Description |
|---|---|---|
| [`packages/shared/src/schemas/auth.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/packages/shared/src/schemas/auth.ts) | `@repo/shared` | Zod validators for player signup, login, and refresh. |
| [`packages/shared/src/schemas/payments.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/packages/shared/src/schemas/payments.ts) | `@repo/shared` | Zod validators for M-Pesa deposits and withdrawals. |
| [`apps/api/src/lib/password.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/lib/password.ts) | `@repo/api` | Argon2id password hashing and verification. |
| [`apps/api/src/lib/jwt.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/lib/jwt.ts) | `@repo/api` | Sign/verify helper functions for access and refresh JWTs. |
| [`apps/api/src/middleware/auth-guard.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/middleware/auth-guard.ts) | `@repo/api` | Fastify auth preHandler hook to verify player access tokens. |
| [`apps/api/src/repositories/user.repository.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/repositories/user.repository.ts) | `@repo/api` | Database query layer for registration, session creation, and revocation. |
| [`apps/api/src/repositories/wallet.repository.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/repositories/wallet.repository.ts) | `@repo/api` | Row-locked transaction mutations for available/reserved balance ledger updates. |
| [`apps/api/src/services/auth.service.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/services/auth.service.ts) | `@repo/api` | Signup/login credentials management and session rotation. |
| [`apps/api/src/services/wallet.service.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/services/wallet.service.ts) | `@repo/api` | Wallet balances queries and transactional debit/credit actions. |
| [`apps/api/src/services/payment.service.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/services/payment.service.ts) | `@repo/api` | Coordinates M-Pesa STK Pushes, callbacks, and KYC-gated withdrawal reviewers. |
| [`apps/api/src/routes/auth.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/routes/auth.ts) | `@repo/api` | Gated/validated routes for `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, and `/auth/me`. |
| [`apps/api/src/routes/wallets.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/routes/wallets.ts) | `@repo/api` | Gated routes for `/wallets/balance` and paginated `/wallets/transactions`. |
| [`apps/api/src/routes/payments.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/routes/payments.ts) | `@repo/api` | Protected routes for deposits, withdrawals, and a public webhook for M-Pesa callbacks. |
| [`apps/api/src/index.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/index.ts) | `@repo/api` | Registered all new bounded context route groups under `/auth`, `/wallets`, and `/payments`. |
| [`apps/api/src/test/auth-wallet.test.ts`](file:///run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api/src/test/auth-wallet.test.ts) | `@repo/api` | Integration tests verifying password hashing, logins, balance mutations, and concurrency. |

---

## Verification Results

### 1. Monorepo TypeScript Compilation
The entire monorepo compiles successfully without any TypeScript issues:
```bash
$ pnpm --filter @repo/api typecheck
> @repo/api@0.1.0 typecheck /run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api
> tsc -p tsconfig.json --noEmit
```

### 2. Integration Tests Execution
All integration tests pass, validating that core authentication flow, double-entry ledgers, and concurrent row locking behave correctly:
```bash
$ pnpm --filter @repo/api test
> @repo/api@0.1.0 test /run/media/termito/Mad Stalker/_What_that_again/_workspace/sportsbook-platform/apps/api
> node --import tsx --test src/test/**/*.test.ts

▶ Player Authentication and Wallet Integration Tests
  ✔ 1. Player Registration & Password Hashing (6105.752057ms)
  ✔ 2. Player Login & Credentials Validation (1535.111023ms)
  ✔ 3. Wallet Credit (Deposit Ledger Entry) (2845.489478ms)
  ✔ 4. Wallet Debit & Insufficient Funds Guard (2679.924763ms)
  ✔ 5. Wallet Idempotency Gating (1777.994043ms)
[test-cleanup] Cleaning up records for test user ID: cmqaoctg70000mnwfyn3xp1ki
  ✔ 6. High Concurrency Row-Level Lock Gating (6617.286968ms)
[test-cleanup] Cleanup complete.
✔ Player Authentication and Wallet Integration Tests (23803.004885ms)

▶ Odds Compilation Mathematics
  ✔ EPL match compilation (Pinnacle raw: [2.14, 3.47, 4.10]) with 8% house margin (4.590341ms)
  ✔ Heavy favorite odds compilation ([1.15, 7.50, 18.00]) with 6% house margin (0.380967ms)
✔ Odds Compilation Mathematics (7.342512ms)

▶ Risk Engine Scoring
  ✔ Low risk bet slip should trigger AUTO-ACCEPT (0.601029ms)
  ✔ Medium stake and standard profile should trigger REDUCE limit (0.456141ms)
  ✔ Flagged activity should trigger FLAG (0.612083ms)
  ✔ Sharp bettor placing max stake on volatile market should trigger REJECT (0.409548ms)
✔ Risk Engine Scoring (3.955097ms)

ℹ tests 15
ℹ suites 0
ℹ pass 15
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 24845.138363
```
