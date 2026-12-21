# Database Schema Handover

This document explains the first production-shaped database schema for the platform. It is intended for the next developer who will build the web UI, admin dashboard, API routes, provider integrations, and operational workflows.

The schema lives in:

```text
packages/db/prisma/schema.prisma
```

## Important Security Note

Do not store provider API keys, payment secrets, Redis URLs, database passwords, or admin passwords directly in the database. `ProviderCredential.secretRef` should point to a secret stored in the deployment environment or a secrets manager.

Any credentials shared in chat, tickets, screenshots, or docs should be rotated.

## How To Work With The Database

Install dependencies:

```bash
pnpm install
```

Generate Prisma client:

```bash
pnpm db:generate
```

Create the first migration after reviewing the schema:

```bash
pnpm --filter @repo/db db:migrate
```

Open Prisma Studio:

```bash
pnpm db:studio
```

For production deploys, use migration deploy after migration files exist:

```bash
pnpm --filter @repo/db exec prisma migrate deploy --schema prisma/schema.prisma
```

Do not use `db push` for long-term production changes. Use migrations so every schema change is reviewed and committed.

## Main Areas

### Identity

Models:

- `User`
- `UserProfile`
- `UserSession`
- `KycRecord`
- `KycDocument`

Use `User` for login identity, account status, phone/email uniqueness, and verification state. Keep profile details in `UserProfile` so the core user row stays small.

Use `KycRecord` and `KycDocument` for identity review workflows. Store document file URLs only if the files are already stored in private object storage. Do not store raw documents directly in PostgreSQL.

Useful admin queries:

- Find users by phone or email.
- Filter suspended users.
- Filter users by verification state.
- Review recent signups by `createdAt`.

Key indexes:

- `User.phone`
- `User.email`
- `User.status, createdAt`
- `User.verificationStatus, createdAt`
- `KycRecord.status, submittedAt`
- `KycRecord.providerId, providerRef`

### Admin Dashboard

Models:

- `AdminUser`
- `AdminSession`
- `AdminRole`
- `AdminPermission`
- `AdminUserRole`
- `AdminRolePermission`
- `AuditLog`
- `AdminNote`

Use these for the backend dashboard login, RBAC, and traceability. Every sensitive admin action should create an `AuditLog` row with the entity type, entity id, before/after JSON, IP address, and actor.

Use `AdminNote` for support notes on user accounts. Notes should be append-only in the UI unless an admin has a specific high-trust permission.

Suggested permissions:

```text
users.read
users.update
wallets.read
wallets.adjust
transactions.read
bets.read
bets.settle
games.read
providers.manage
reports.read
admins.manage
audit.read
```

### Providers

Models:

- `Provider`
- `ProviderCredential`
- `ProviderWebhookEvent`
- `ReconciliationRun`

Use `Provider` for sportsbook, casino, crash, and payment providers. Store provider-specific config in `metadata`, but keep real secrets outside the DB.

Key rule:

- External provider IDs are kept on sports, events, games, and transactions so callbacks/webhooks can be reconciled safely.
- Store every important provider callback in `ProviderWebhookEvent` before processing it. This gives you replay, debugging, and reconciliation.
- Use `ReconciliationRun` for daily checks against payment, sportsbook, casino, and crash provider reports.

### Wallet And Ledger

Models:

- `Wallet`
- `LedgerEntry`
- `PaymentTransaction`

This is the most important part of the system.

The wallet row stores current balances:

- `availableAmount`
- `reservedAmount`

The ledger stores immutable money movement:

- deposits
- withdrawals
- bet debits
- bet winnings
- bet refunds
- game debits
- game winnings
- game refunds
- bonuses
- manual adjustments

Rules for the backend:

- Never change balances without writing a matching `LedgerEntry`.
- Use a database transaction when updating `Wallet` and inserting `LedgerEntry`.
- Use `idempotencyKey` for every payment, bet, game, and callback operation.
- Admin adjustments must create audit logs.
- Do not delete ledger rows.
- Withdrawals can use `PaymentTransaction.withdrawalReview` for admin approval queues before sending money out.

Key indexes:

- `LedgerEntry.walletId, createdAt`
- `LedgerEntry.userId, createdAt`
- `LedgerEntry.type, status, createdAt`
- `PaymentTransaction.type, status, requestedAt`
- `PaymentTransaction.providerId, providerReference`
- `PaymentTransaction.withdrawalReview, requestedAt`

### Sportsbook Catalog

Models:

- `Sport`
- `Competition`
- `SportEvent`
- `Market`
- `Selection`
- `OddsSnapshot`

Provider feeds should upsert into these tables.

Hierarchy:

```text
Sport -> Competition -> SportEvent -> Market -> Selection
```

Examples:

```text
Football -> English Premier League -> Arsenal vs Chelsea -> Match Winner -> Arsenal
```

Use `OddsSnapshot` for historical odds movement. Use `Selection.currentOdds` for fast display and bet placement.

Key indexes:

- `Sport.slug`
- `SportEvent.status, startsAt`
- `SportEvent.sportId, startsAt`
- `Market.eventId, status`
- `Selection.marketId, status`
- `OddsSnapshot.selectionId, capturedAt`

### Bets

Models:

- `BetSlip`
- `BetLeg`

`BetSlip` is the full ticket. `BetLeg` is each selection inside it.

For a single bet:

```text
BetSlip.type = SINGLE
1 BetLeg
```

For a multibet:

```text
BetSlip.type = MULTI
Many BetLeg rows
```

Bet placement flow:

1. Validate user and wallet.
2. Validate event, market, selection, and odds freshness.
3. Create `BetSlip` and `BetLeg` rows.
4. Debit wallet in the same DB transaction.
5. Create `LedgerEntry` with `BET_DEBIT`.
6. Return accepted/rejected result.

Settlement flow:

1. Provider result arrives.
2. Update selection/leg statuses.
3. Settle `BetSlip`.
4. Credit payout with `BET_WIN_CREDIT` or refund with `BET_REFUND`.
5. Create audit/event logs.

Key indexes:

- `BetSlip.userId, createdAt`
- `BetSlip.status, createdAt`
- `BetSlip.settledAt`
- `BetLeg.selectionId, status`

### Casino And Crash Games

Models:

- `CasinoGame`
- `GameSession`
- `GameRound`
- `GameTransaction`

Use these for provider-hosted casino, slots, crash, virtuals, and live games.

`CasinoGame` is the catalog. `GameSession` is a user launch/session. `GameRound` is a playable round. `GameTransaction` stores provider debit/win/refund callbacks.

Rules:

- Every provider callback needs an `idempotencyKey`.
- Every debit/win/refund must map to wallet ledger entries.
- Use `providerRoundId` and `providerReference` for reconciliation.

Key indexes:

- `CasinoGame.providerId, externalId`
- `GameSession.userId, startedAt`
- `GameRound.userId, startedAt`
- `GameRound.gameId, providerRoundId`
- `GameTransaction.walletId, createdAt`

### Risk, Bonuses, And Reporting

Models:

- `RiskFlag`
- `ResponsibleGamingLimit`
- `SelfExclusion`
- `BonusCampaign`
- `UserBonus`
- `DailyReportMetric`

`RiskFlag` supports admin review queues. Keep detection logic in backend jobs, not in the schema.

Use `ResponsibleGamingLimit` and `SelfExclusion` before accepting deposits, bets, and game launches. Even if the first UI is simple, the backend should check these records.

`BonusCampaign.rules` is JSON so marketing rules can evolve without changing tables every time.

Use `DailyReportMetric` for dashboard speed. A scheduled job should roll up the raw ledger, payment, bet, and game tables into this table once per day.

Reporting should initially query:

- `LedgerEntry`
- `PaymentTransaction`
- `BetSlip`
- `GameRound`
- `User`
- `DailyReportMetric`

For high-volume reporting later, add daily aggregate tables instead of querying raw transactions for every dashboard view.

## Admin Dashboard Screens The UI Dev Should Build

Start with these screens:

1. Login
2. Admin users and roles
3. User search and profile
4. Wallet view
5. Ledger entries
6. Deposits and withdrawals
7. Bet history
8. Game rounds and transactions
9. Provider catalog health
10. Provider webhook events
11. Reconciliation runs
12. Risk flags
13. KYC review
14. Withdrawal review
15. Responsible gaming limits and exclusions
16. Audit logs
17. Reports dashboard

## API Work The Backend Dev Should Build

Suggested route groups:

```text
/auth
/users
/wallets
/payments
/sports
/bets
/games
/admin
/reports
/providers
/webhooks
```

Provider callbacks should go under:

```text
/webhooks/providers/:providerSlug/...
```

Admin routes should require admin sessions and permissions.

## Migration Handover

Recommended handover sequence:

1. Review `schema.prisma`.
2. Confirm naming with frontend/backend devs.
3. Run:

   ```bash
   pnpm --filter @repo/db db:migrate
   ```

4. Commit generated migration files:

   ```bash
   git add packages/db/prisma
   git commit -m "Add initial product database schema"
   git push origin main
   ```

5. In DigitalOcean deployments, run migrations before starting the API once the migration workflow is ready.

If the database is already the production database, prefer:

```bash
pnpm --filter @repo/db exec prisma migrate deploy --schema prisma/schema.prisma
```

For the first migration, one developer should create the migration file locally with:

```bash
pnpm --filter @repo/db db:migrate
```

Then commit the generated migration folder. Future deployments should use `migrate deploy`.

## Live Database Publish Notes

To publish this schema to the hosted PostgreSQL database, the machine running Prisma must be allowed by the database firewall or DigitalOcean trusted sources.

Commands:

```bash
pnpm db:generate
pnpm --filter @repo/db db:migrate
```

If Prisma reports `P1001`, the database host/port is reachable but Prisma cannot establish a database session. Check:

- DigitalOcean trusted sources include your current IP, or allow the app/private network that runs migrations.
- `DATABASE_URL` is correct and includes `sslmode=require`.
- The database user still has permission to create tables and indexes.

## Notes For Scaling Later

When traffic grows:

- Add read replicas for admin reporting.
- Add daily aggregate tables for deposits, withdrawals, GGR, active users, bet counts, and provider performance.
- Partition very large tables by month if needed: `LedgerEntry`, `BetSlip`, `OddsSnapshot`, `GameTransaction`.
- Keep provider raw webhook payloads in object storage or a dedicated append-only table if reconciliation requirements grow.

Do not optimize too early. The current indexes are enough for the first production build and admin dashboard.
