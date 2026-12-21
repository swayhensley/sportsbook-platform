# Sportsbook Platform Platform

Monorepo for Sportsbook Platform, a sportsbook and casino platform: a Next.js player app, a Fastify API, PostgreSQL (Prisma), and optional Redis for background jobs.

## Stack

| Layer | Technology |
| --- | --- |
| Monorepo | pnpm workspaces, Turborepo |
| Runtime | Node.js 22.x |
| Web | Next.js 15, React 19, TypeScript, Tailwind CSS, TanStack Query, Zustand |
| API | Fastify 5, TypeScript, Zod |
| Database | PostgreSQL via `DATABASE_URL`, Prisma 6 (`packages/db`) |
| Cache / jobs | Redis via `REDIS_URL`, BullMQ (optional in development) |
| Shared types | `@repo/shared` — Zod schemas, API types, constants |

## Repository layout

```
apps/
  web/          Next.js player + admin UI
  api/          Fastify REST API
packages/
  db/           Prisma schema, migrations, client
  shared/       Shared types and validation schemas
```

## Prerequisites

- **Node.js 22.x** (see `engines` in root `package.json`)
- **pnpm 10.x** — the repo pins `pnpm@10.0.0` via `packageManager`

  ```bash
  corepack enable && corepack prepare pnpm@10.0.0 --activate
  # or: npm install -g pnpm@10.0.0
  ```

- **PostgreSQL** — required. Use a hosted instance (e.g. DigitalOcean Managed PostgreSQL) or a local server on port `5432`.

`REDIS_URL` is optional in development. Without it, BullMQ workers stay disabled and odds ingestion falls back to a `setInterval` tick.

## Local setup

### 1. Install dependencies

```bash
pnpm install
```

### 2. Copy environment files

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp packages/db/.env.example packages/db/.env
```

Create the web env file (there is no `apps/web/.env.example`):

```bash
echo "NEXT_PUBLIC_API_URL=http://localhost:4000" > apps/web/.env.local
```

### 3. Configure environment variables

Set the same `DATABASE_URL` in **both** `apps/api/.env` and `packages/db/.env`.

**Development (local PostgreSQL):**

```bash
DATABASE_URL=postgresql://postgres@localhost:5432/sportsbook
```

**Staging / production (hosted PostgreSQL with SSL):**

```bash
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/sportsbook?sslmode=require
```

**Required for the API to start in development**

| Variable | Where | Notes |
| --- | --- | --- |
| `DATABASE_URL` | `apps/api/.env`, `packages/db/.env` | PostgreSQL connection string |
| `ODDS_PAPI_API_KEY` | `apps/api/.env` | Default odds provider is OddsPapi (`ODDS_PROVIDER` defaults to `oddspapi`) |

**Alternative odds provider** — set in `apps/api/.env`:

```bash
ODDS_PROVIDER=theoddsapi
ODDS_API_KEY=your-the-odds-api-key
```

**Recommended in development**

| Variable | Notes |
| --- | --- |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Generate with `openssl rand -hex 64`. Dev defaults exist but should not be used outside local work. |
| `CORS_ALLOWED_ORIGINS` | Defaults to `http://localhost:3000` |
| `REDIS_URL` | e.g. `redis://localhost:6379` — enables BullMQ workers and queue-based odds scheduling |

M-Pesa / Daraja variables are only required when testing payments. See `apps/api/.env.example` and `.env.example` for the full list.

#### Payments: play money by default
`PAYMENT_PROVIDER=playmoney` (the default) settles deposits and withdrawals instantly with play money: no payment account, no keys, no real money. It runs through the same ledger, double-entry and idempotency code as a real provider, so load tests and demos behave like production.
Set `PAYMENT_PROVIDER=mpesa` to use real M-Pesa through Safaricom Daraja instead (needs a Daraja account and the `DARAJA_*` / `MPESA_*` values).

### 4. Build workspace packages

The API imports compiled output from `@repo/shared` and `@repo/db`. Build them once before the first dev run (and again after pulling shared-package changes):

```bash
pnpm --filter @repo/shared build
pnpm --filter @repo/db build
```

### 5. Generate the Prisma client

```bash
pnpm db:generate
```

### 6. Run database migrations

Migrations are required — the schema includes 35+ models across sportsbook, wallet, casino, risk, and compliance domains.

```bash
pnpm db:migrate
```

Create the database first if it does not exist, e.g. `createdb sportsbook`.

### 7. Start development servers

```bash
pnpm dev
```

| App | URL |
| --- | --- |
| Web | http://localhost:3000 |
| API | http://localhost:4000 |

`pnpm dev` runs both apps via Turborepo. On Linux/macOS, the `predev` script frees ports `3000`, `3001`, and `4000`; on Windows that step is a no-op and you may need to stop stale processes manually.

## Health check

- **API:** `GET http://localhost:4000/health`
- **Web:** the home page calls the API health endpoint and shows the current status.

Example API response:

```json
{
  "status": "ok",
  "service": "api",
  "dependencies": {
    "database": "configured",
    "redis": "not_configured"
  },
  "timestamp": "2026-06-15T12:22:01.468Z"
}
```

## Commands

```bash
# Development
pnpm dev

# Production builds
pnpm build
pnpm build:api
pnpm build:web
pnpm start:api

# Quality
pnpm lint
pnpm typecheck

# Database
pnpm db:generate
pnpm db:migrate
pnpm db:studio

# Tests (per package)
pnpm --filter @repo/api test
pnpm --filter @repo/web test
```

## Production notes

- `REDIS_URL` is **required** in production (`NODE_ENV=production`).
- Use strong, unique `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values.
- Set `CORS_ALLOWED_ORIGINS` to your real frontend origin(s) — never `*`.
- Replace all Daraja sandbox credentials and webhook URLs before going live. See the checklist in `.env.example`.

## Further documentation

- `docs/CLAUDE.md` — architecture and coding standards
- `docs/deployment-runbook.md` — deployment guide
- `docs/database-schema-handover.md` — schema reference
