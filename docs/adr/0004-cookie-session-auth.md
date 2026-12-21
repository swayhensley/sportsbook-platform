# ADR-0004: HttpOnly cookie sessions + CSRF double-submit

**Date**: 2026-06-22
**Status**: Accepted — implemented on `security/auth-cookie-hardening` (GO-LIVE PR #1). Gated for prod by a same-site/`COOKIE_DOMAIN` deployment step (see Consequences).

## Context

Session JWTs were issued in the `/auth/login` response body and stored by the
web app in `localStorage` (`sportsbook_platform_access_token` / `sportsbook_platform_refresh_token`),
then attached as an `Authorization: Bearer` header on every request.

For a real-money platform this is the wrong floor:

- **XSS can exfiltrate the token.** Any script with DOM access reads
  `localStorage` directly; a stolen long-lived refresh token is a full account
  takeover on the money path (deposit, placement, withdrawal).
- **No server-side page guard was possible.** Edge middleware cannot read
  `localStorage`, so player routes (`/account/**`, `/bets/**`) had no
  pre-render gate — only reactive client redirects after a failed API call.
  (Admin already used a separate role cookie for exactly this reason.)

The backend already enforced `requirePlayerAuth` on every money route, so the
API boundary was sound; the gap was *token storage* and *page-level gating*.

## Decision

Move the session into **HttpOnly cookies** and add **CSRF protection** suited to
cookie auth.

- **Cookies** (`apps/api/src/lib/cookies.ts`): `/auth/login` and `/auth/refresh`
  set three cookies —
  - `sportsbook_platform_access_token` — access JWT (15 min), **HttpOnly**;
  - `sportsbook_platform_refresh_token` — refresh JWT (7 d), **HttpOnly**;
  - `sportsbook_platform_csrf` — random CSRF token (7 d), **readable** (not HttpOnly).
  All carry `SameSite` + `Secure`-in-prod; attributes are configurable via
  `COOKIE_SECURE` / `COOKIE_SAMESITE` / `COOKIE_DOMAIN`. `/auth/logout` clears
  them. Tokens remain in the login response body for non-browser API clients;
  the web app ignores them.
- **Guard** (`apps/api/src/middleware/auth-guard.ts`): read the access token
  from the cookie first, then fall back to `Authorization: Bearer`
  (server-to-server / non-browser clients keep working).
- **CSRF — double-submit, not a library.** We do **not** use
  `@fastify/csrf-protection` (it assumes a server-rendered session-token flow).
  Instead the guard, for **cookie-authenticated mutating requests only**,
  requires the `X-CSRF-Token` header to equal the `sportsbook_platform_csrf` cookie. A
  cross-site attacker cannot read the victim's CSRF cookie, so cannot forge the
  header. Bearer-authenticated and webhook (no-cookie) requests are exempt — the
  gate covers exactly the browser surface, with no per-route wiring.
- **Server-side page guard** (`apps/web/middleware.ts`): unauthenticated
  `/account/**` and `/bets/**` requests are redirected before render, keyed on
  the durable refresh cookie (the access cookie expires mid-session).
- **Web client** (`apps/web/lib/api.ts`): `credentials: "include"`, no token
  read from JS, `X-CSRF-Token` echoed on mutations, refresh via the cookie. The
  auth store no longer persists tokens.

## Consequences

- **XSS can no longer read the session.** The access/refresh JWTs are
  unreadable by JavaScript; only the (low-value, single-use-by-design) CSRF
  token is JS-visible.
- **CSRF now applies to every cookie-authenticated mutation** — deposit,
  withdrawal, placement, cashout. The web client attaches the header centrally
  in `lib/api.ts`; any new money mutation MUST route through that client (or
  send the header) or it will 403. Proven green end-to-end by
  `apps/api/src/test/money-csrf-gate.integration.test.ts`.
- **Deployment gate (prod).** The API sets the cookies, so they must be visible
  to the web origin. Automatic in dev (same host `localhost`; cookies ignore
  ports). In prod, run web + API on the **same registrable domain** and set
  `COOKIE_DOMAIN` to the shared parent (e.g. `.sportsbook.example`); for a cross-site
  split set `COOKIE_SAMESITE=none` (+ `COOKIE_SECURE=true`). The web prod origin
  must also be on the API CORS allowlist (`credentials: true` is already set).
- **Bearer still accepted** by the API for non-browser clients; tokens still
  appear in the login response body. Removing them from the body is a separate
  breaking API-contract change, deliberately deferred.
- **Supersedes** the `localStorage` JWT decision recorded in CLAUDE.md §3, and
  replaces the `@fastify/csrf-protection` line in §5.
