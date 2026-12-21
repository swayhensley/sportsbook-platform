# ADR-0001: Canonical API route scheme

**Date**: 2026-06-16
**Status**: Accepted

## Context

The Fastify API mounted most bounded-context plugins at **three** prefixes —
`/<ctx>`, `/api/<ctx>`, and `/api/v1/<ctx>` — to be tolerant of however the
platform's reverse proxy stripped path prefixes. This divergence already caused
two production bugs (`/api/bets` vs `/api/v1/bets`, and a stale-base merge that
re-exposed a mock withdrawal path), because the same logical route could exist at
some prefixes and not others.

Separately, architecture §3.4 specifies public catalog routes
(`/api/v1/sports`, `/api/v1/sports/:sportId/events`, `/api/v1/events/:eventId`,
`/api/v1/events/:eventId/odds`) and admin routes (`/api/v1/admin/metrics`,
`/api/v1/admin/bets`) that were missing or only present under non-spec paths
(e.g. odds-centric `/odds/event/:eventId`). Doc and code had drifted.

The web client (`apps/web/lib/api.ts`) already targets a single base URL,
defaulting to **`/api/v1`**, and `API_ROUTES` uses bare suffixes (`/sports`,
`/events`, `/payments`, …) that resolve under that base.

## Decision

1. **`/api/v1` is the one canonical, versioned API scheme.** New routes are
   mounted only at `/api/v1/...`. The unversioned `/<ctx>` and `/api/<ctx>`
   mirrors are legacy and are being retired plugin-by-plugin (not in one sweep,
   to limit blast radius).
2. **Public catalog routes are added at the §3.4 spec paths** rather than
   canonicalizing the doc to the existing `/odds/*` paths. The spec paths match
   the frontend's `API_ROUTES` and read naturally (`/events/:id` vs
   `/odds/event/:id`). The odds-centric `/odds/*` endpoints remain as an
   internal/compatibility surface.
3. **Payments are now mounted at `/api/v1/payments` only.** The `/payments` and
   `/api/payments` mounts are dropped; `route-table.test.ts` asserts the single
   prefix so the divergence cannot silently return.

## Consequences

- Doc (§3.4), code, and frontend now agree on `/api/v1/*`.
- One canonical path per route → no "exists at prefix A but not B" class of bug.
- The remaining multi-mounted plugins (odds, risk, auth, wallets, games, casino
  webhooks) are flagged for a follow-up canonicalization sweep; this ADR sets the
  target end-state for them.

## Alternatives considered

- **Canonicalize to the existing `/odds/*` paths and rewrite the doc.** Rejected:
  the spec paths are clearer, already referenced by the frontend, and §3.4 is
  treated as law.
- **Drop all non-`/api/v1` mounts at once.** Rejected for this change: too broad;
  risks breaking an unknown proxy/caller. Done incrementally instead.

## Update — B-15 (2026-06): canonicalization sweep completed

The follow-up sweep flagged above is now done; the end-state is enforced:

- **All groups serve `/api/v1/<ctx>` only.** odds, risk, auth, wallets, games were
  already single-mounted; the last legacy mount — casino webhooks at
  `/api/webhooks` — moved to `/api/v1/webhooks`. `route-table.test.ts` now asserts,
  per group, that the legacy `/<ctx>` and `/api/<ctx>` prefixes return 404 and the
  `/api/v1/<ctx>` route exists.
- **Event-odds de-dup.** `GET /api/v1/odds/event/:eventId` was a duplicate of
  `GET /api/v1/events/:eventId/odds` (catalog `getEventOdds` just delegates to the
  same `oddsQueryService.getEventOdds`, returning an identical `CompiledEvent`).
  The canonical endpoint is **`/api/v1/events/:eventId/odds`** (§3.4); the
  `/odds/event/:eventId` duplicate is removed and the web event-detail page now
  calls the canonical path. `/api/v1/events/:eventId` (catalog metadata: markets +
  selections) and `/api/v1/odds/selection/:selectionId` (bet-time validation)
  remain — distinct resources, not duplicates.
- Health probes (`/`, `/health`, `/api`, `/api/health`) are intentionally retained
  as infra health aliases — they carry no business logic and are not part of the
  versioned API surface.
