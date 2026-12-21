# Deployment Runbook

This repo is a pnpm monorepo. DigitalOcean App Platform builds from the repository root, so each component must use root-level commands that build its workspace dependencies first.

## API Component

Component: `sportsbook-platform`

Build command:

```bash
corepack enable && corepack prepare pnpm@10.0.0 --activate && pnpm install --frozen-lockfile && pnpm build:api
```

Run command:

```bash
pnpm start:api
```

Public HTTP port:

```text
8080
```

Readiness path:

```text
/api/health
```

Required environment variables:

```bash
PORT=8080
DATABASE_URL=...
REDIS_URL=...
CORS_ORIGIN=...
```

Do not set `API_PORT=4000` in DigitalOcean. If `API_PORT` is set, it overrides `PORT`.

## Web Component

Component: `sportsbook-platform`

Build command:

```bash
corepack enable && corepack prepare pnpm@10.0.0 --activate && pnpm install --frozen-lockfile && pnpm build:web
```

Run command:

```bash
pnpm --filter ./apps/web start
```

Public HTTP port:

```text
3000
```

Environment variables:

```bash
NEXT_PUBLIC_API_URL=https://lionfish-app-ovbr4.ondigitalocean.app/api
```

Do not set `NEXT_PUBLIC_BASE_PATH` unless the app code is intentionally configured with a Next.js `basePath`.

## Current DigitalOcean Routing

Use clean public routes:

```text
/      -> sportsbook-platform   Preserve Full Path
/api   -> sportsbook-platform    Preserve Full Path
```

With this setup, these URLs should work:

```text
https://lionfish-app-ovbr4.ondigitalocean.app/
https://lionfish-app-ovbr4.ondigitalocean.app/sports
https://lionfish-app-ovbr4.ondigitalocean.app/casino
https://lionfish-app-ovbr4.ondigitalocean.app/api/health
```

Do not keep the web component mounted at `/sportsbook-platform` once clean routes are enabled. If the API route uses `Trim Prefix` instead of `Preserve Full Path`, `/api/health` still works because the API supports both `/health` and `/api/health`.

## Why Package Build Order Matters

The API runs with plain Node:

```bash
node apps/api/dist/index.js
```

Node cannot execute TypeScript source files from workspace packages. Therefore `@repo/shared` and `@repo/db` must be built to `dist` before the API starts.

The root `build:api` script handles this:

```bash
pnpm db:generate && pnpm --filter @repo/shared build && pnpm --filter @repo/db build && pnpm --filter ./apps/api build
```

Do not change package entrypoints back to `src/index.ts`. Production package entrypoints must point to:

```json
{
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts"
}
```

The web app also imports workspace packages. Because `@repo/shared` points to `dist`, the web build must compile `@repo/shared` first. The root `build:web` script handles this:

```bash
pnpm --filter @repo/shared build && pnpm --filter ./apps/web build
```

Do not use this as the web build command anymore:

```bash
pnpm --filter ./apps/web build
```

It can fail on DigitalOcean with:

```text
Module not found: Can't resolve '@repo/shared'
```

## Dependency Rules

DigitalOcean may prune `devDependencies` for runtime/build layers. Anything needed for the API build command must be in `apps/api.dependencies`.

Keep these in `apps/api.dependencies`:

```text
typescript
@types/node
prisma
@prisma/client
```

If `@types/node` is moved to `devDependencies`, API build fails with:

```text
TS2688: Cannot find type definition file for 'node'
```

## Database Changes

Create migrations locally:

```bash
pnpm --filter @repo/db db:migrate
```

Deploy migrations in production:

```bash
pnpm --filter @repo/db exec prisma migrate deploy --schema prisma/schema.prisma
```

Do not edit production tables manually unless there is an emergency and the change is later captured in a migration.

## Before Pushing

Run:

```bash
pnpm install
pnpm db:generate
pnpm build:api
pnpm build:web
pnpm typecheck
pnpm build
```

At minimum, before touching API deployment, run:

```bash
pnpm build:api
node apps/api/dist/index.js
```

Then check:

```text
http://localhost:4000/health
```
