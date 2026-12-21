# ADR-0008: Native mobile app (Expo / React Native)

**Date**: 2026-07-09
**Status**: Accepted (architecture + placement). Two items in §"Open decisions"
need owner sign-off before the first APK ships. **No app code exists yet** — this
ADR records the target shape; `apps/mobile` is a follow-up PR.

> Numbering note: the mobile-app ADR was scoped as "ADR-0007" in the original
> ticket, but 0007 was taken by the ledger-reconciliation job before this landed.
> This is **ADR-0008**; the branch is `docs/adr-0008-mobile-app`.

## Context

The primary market is Kenya (CLAUDE.md §0). In that market a native Android app
delivered as a **direct-download APK from the operator's own domain** is the
standard distribution channel for betting products: Play Store gambling review is
slow, jurisdiction-gated, and routinely rejects real-money gambling apps, so the
Kenyan incumbents (and BCLB-licensed peers) ship sideloaded APKs and treat the
Play Store as a later, optional channel. We follow that norm.

This also finally answers a standing open question in CLAUDE.md §12 — *"Is
Expo/React Native in scope for launch or post-launch?"* — as **post-launch, but
architected now**: the app is a **cohort surface** (RUNBOOK §1/§8), added after
the web cohort loop is proven, reusing the exact same Fastify API and
`packages/shared` contract.

The prime directive (CLAUDE.md §1) and the financial-logic rules (§6) both point
to one hard boundary: **the app carries zero money logic.** Every naira/shilling
of value movement — deposit, stake, settlement, withdrawal, bonus — is already
server-owned and ledger-backed (double-entry, Σ=0, computed balances, ADR-0003/
0005/0006). A second client must not re-derive, cache, or "optimistically" mutate
any of it. The app is a *renderer of server truth and a submitter of intents*,
nothing more. That single principle drives every decision below.

We choose **Expo (managed React Native)** rather than bare RN or a second
framework because: the team's language is already TypeScript + React; Expo's
managed native modules (`expo-secure-store`, `expo-font`, `expo-updates`,
`expo-notifications`) cover every capability this app needs without ejecting; and
**EAS Build + expo-updates give us a store-independent build-and-patch pipeline**,
which is exactly what a sideloaded money app requires (see Distribution below).

## Decision

### 1. Placement — inside the monorepo (`apps/mobile`)

The app lives at `apps/mobile`, a first-class workspace in the existing pnpm +
Turborepo monorepo (CLAUDE.md §3, §13), a sibling of `apps/web` and `apps/api`.
It consumes `packages/shared` (Zod schemas, typed errors, constants — the FE/BE
contract) the same way `apps/web` does. One repo, one dependency graph, one CI,
one source of truth for the API contract.

**Consequence to design around — the pnpm ⇄ Metro friction.** Expo's bundler
(Metro) does not, by default, understand pnpm's symlinked, non-hoisted
`node_modules` layout, and Metro must be told which folders outside the app to
watch (so edits to `packages/shared` hot-reload) and where to resolve hoisted
deps. This is deliberate wiring, not an afterthought.

**Chosen approach: keep pnpm's default `node-linker=isolated` repo-wide; confine
every RN/Expo resolution quirk to `apps/mobile` (Metro config) plus one repo-wide
single-React version pin.** We do **not** switch the workspace to
`node-linker=hoisted`. `metro.config.js` in `apps/mobile`:
- adds the **monorepo root** to `watchFolders` (so `packages/shared` edits rebuild
  the app),
- sets `resolver.nodeModulesPaths` to `[apps/mobile/node_modules, <root>/node_modules]`,
  leaving **hierarchical lookup enabled** (Metro's default), and
- adds a **`resolveRequest` fallback** that, when the default resolver misses a
  pnpm-nested package, resolves it from `apps/mobile`'s own dependency tree.

The RN/Expo runtime packages that the strict resolver misses
(`@expo/metro-runtime`, `react-native-css-interop`) are declared as **direct deps**
of `apps/mobile` so that fallback can find them. Root `package.json` pins
`react`/`react-dom` to a single version via `pnpm.overrides` (see amendment).

> **Amendment (2026-07-10, validated by building the `apps/mobile` scaffold — PR #114).**
> The original draft claimed Metro config *alone* (with
> `disableHierarchicalLookup = true`) would suffice. Building the scaffold — and
> reproducing the EAS bundle step locally with `expo export:embed --eager` —
> disproved it, in three lessons:
> 1. `disableHierarchicalLookup = true` (a *hoisted*-monorepo idiom) **prevents**
>    the nested-symlink walk under pnpm; it was removed.
> 2. The native-embed bundler EAS runs (`expo export:embed`, a stricter "Expo
>    Autolinking" resolver) still could not resolve `@expo/metro-runtime` from
>    pnpm's isolated tree. A targeted root `.npmrc` `public-hoist-pattern`
>    satisfied plain `expo export` but **not** `export:embed`, so EAS still failed.
>    `node-linker=hoisted` *did* fix bundling but **duplicated React**
>    (root + `apps/web/node_modules`) and broke `apps/web`'s test renderer — the
>    exact money-path blast radius this ADR rejects. Both were abandoned.
> 3. The wiring that works **and** keeps the isolated linker (so `apps/api`/`web`
>    are untouched): a Metro **`resolveRequest` fallback** to the app's own tree +
>    the missed packages as **direct deps of `apps/mobile`**. `export:embed`
>    then bundles cleanly.
>
> Separately, `apps/mobile`'s exact `react@19.2.3` pin (required by RN 0.86) skewed
> `apps/web` to `react 19.2.3` / `react-dom 19.2.7` — a "must be the exact same
> version" violation that broke `apps/web`'s tests. Fixed by a root
> `pnpm.overrides` pinning **`react` + `react-dom` to `19.2.3`** — a single React
> pair repo-wide (standard monorepo hygiene). Verified after all of the above:
> repo-wide typecheck 7/7, lint 7/7, `apps/web` tests 104/104, mobile 3/3.

Rationale: `node-linker=hoisted` would change dependency resolution for `apps/api`
and `apps/web` too (flattening the tree, duplicating React) to satisfy one
consumer — an unacceptable blast radius, empirically confirmed by the broken web
tests above. Confining the fix to `apps/mobile`'s Metro config + direct deps, with
only a single-React version pin touching the wider repo, keeps the money-path apps
on strict isolated resolution. This is the Expo-documented
monorepo pattern and matches how `apps/web`'s Next config already reaches into
`packages/shared`.

### 2. Distribution — direct APK via EAS Build, OTA from day one

- **Build**: EAS Build, `preview` profile → a signed **APK** artifact (not an AAB;
  AAB is Play-Store-only). The APK is published to a **versioned download link on
  the operator domain** (e.g. `sportsbook.example/app` → `sportsbook-platform-vX.Y.Z.apk`). Play
  Store submission is explicitly **deferred**, not designed out.
- **MANDATORY corollary — `expo-updates` OTA from the very first build.** A
  sideloaded APK has **no store update channel**: without OTA there is no way to
  push a fix to already-installed apps. For a money app that is not acceptable, so
  OTA is a launch-blocking requirement, not a nice-to-have. `expo-updates` is wired
  and pointed at an EAS Update channel per release profile before the first APK is
  ever handed to a user.

**Update policy (documented, enforced by the pipeline):**

| Change type | Ship mechanism | User action |
|---|---|---|
| **JS/TS-only** (UI, copy, query logic, most bug fixes) | `eas update` → **OTA**, delivered on next app launch | none — silent |
| **Native / SDK change** (new Expo module, RN/SDK bump, permission, native config, `runtimeVersion` bump) | **new APK** + **new versioned download link** | must download & install |

`runtimeVersion` gates the two: an OTA bundle only reaches clients whose installed
binary shares its `runtimeVersion`, so a JS bundle can never land on an
incompatible native binary. When a native change forces a `runtimeVersion` bump,
that release **must** go out as a fresh APK. The app also surfaces a **soft
"update available" prompt** and — for money-critical fixes — a **hard minimum-
version gate** enforced by the server (a version field the API can reject below),
so a known-bad client can be forced to upgrade.

### 3. Client-only boundary — read/request client, zero money logic

The app is a **read / request** client of the existing Fastify API. Restating the
boundary as enforceable rules:

- **No money logic client-side.** No tax math (CLAUDE.md §6.2 is backend-only), no
  payout/odds computation, no balance arithmetic. Balance is **read** from the API
  (server-computed from the ledger), never accumulated on-device.
- **All money paths are server-owned.** Deposit → STK push initiated server-side;
  stake → `POST` a bet *intent*, server validates odds/suspension/funds and writes
  the ledger; withdrawal → server-owned, including the re-auth/OTP step above
  KES 5,000 (§5). The client submits intents and renders results.
- **Typed kill-switch codes are first-class UI states.** When intake is paused the
  API returns `503` with the typed codes already defined in
  `packages/shared/src/constants/platform-flags.ts` —
  `DEPOSITS_PAUSED` / `WITHDRAWALS_PAUSED` (ADR-0007 kill switches, PR #112). The
  app renders these as **explicit, branded "temporarily paused" states** (using the
  shared `PAYMENTS_PAUSED_COPY`), never a generic error toast or a spinner that
  hangs. A paused deposit screen is a designed state, not a failure.
- **`packages/shared` Zod schemas are the contract.** Every API response is parsed
  through the shared schema; a response that fails the schema is a typed error, not
  an `any`. The app re-declares **no** DB or API shapes locally (CLAUDE.md §4).

### 4. Shared API layer — new `packages/api-client` (target shape)

Web and mobile must not each hand-roll a divergent fetch layer against the same
API. We introduce a new workspace package, **`packages/api-client`**, consumed by
**both** `apps/web` and `apps/mobile`:

- a thin **fetch layer** (base URL from env/config, auth-header/credential
  injection, response parsing through `packages/shared` Zod schemas, typed-error
  mapping), and
- **TanStack Query hooks** (`useBalance`, `useBetSlip`, `usePlaceBet`, …) — the
  same server-state library already mandated for the web (CLAUDE.md §3, §7).

Transport differs per platform (web authenticates via **HttpOnly cookies**,
ADR-0004; mobile has no cookie jar and sends a **Bearer token** from
`expo-secure-store`, §6 below), so the fetch layer takes an injectable auth/
transport strategy while the query hooks above it are shared verbatim.

**Sequencing (explicit):** the extraction of `packages/api-client` from the web's
current in-app fetch/query code is **its own later PR**, done once and consumed by
both apps — it is **not** part of the `apps/mobile` bootstrap and **not** part of
this ADR. This ADR only records the target shape so the mobile app is built
against it rather than forking a second client. Until it lands, `apps/mobile` may
call the API through a minimal local client that is later replaced by the shared
package.

### 5. Styling / brand — NativeWind on the existing token set

- **NativeWind** (Tailwind for React Native) over the **existing design tokens** so
  the visual system is shared with `apps/web` rather than reinvented: Navy
  `#2B3990`, Orange `#F26522`, Blue `#0255F8` (the same values already in
  `apps/web/tailwind.config.ts`).
- **Fonts via `expo-font`**: **Sora** (display), **DM Sans** (body), **JetBrains
  Mono** (numerics).
- **JetBrains Mono on ALL numerics is law in the app, exactly as on web**
  (CLAUDE.md §7 odds display): every odds value, stake, balance, payout, and
  currency amount renders in JetBrains Mono. This is a hard rule, not a preference.
  Currency stays `KES 1,250.00` via `Intl.NumberFormat('en-KE')` (CLAUDE.md §7).

### 6. Auth / storage — `expo-secure-store`, never AsyncStorage for secrets

- Access/refresh JWTs live in **`expo-secure-store`** (Keychain / Keystore-backed).
  **No credential or token is ever written to AsyncStorage** (unencrypted,
  world-readable within the sandbox on a rooted device).
- The web's cookie-based session (ADR-0004) does not transfer to a native client
  with no cookie jar, so mobile uses the **Bearer-token path the API already
  accepts** (CLAUDE.md §5 — "a Bearer header is still accepted for non-browser
  clients"). Refresh-rotation semantics are identical to web (15-min access / 7-day
  refresh); only the storage + transport differ. Non-secret UI state (theme, last
  tab) may use AsyncStorage; **secrets never**.

### 7. Quality gates — same bar as web, money-path gate blocks ship

`apps/mobile` runs the same CI bar as `apps/web`: **strict TS** (no `any`, no
`@ts-ignore` — CLAUDE.md §4), **ESLint**, and **tests in CI** (Vitest for units;
Expo-compatible component tests). Concretely:

- The app is a Turborepo workspace, so `turbo run typecheck lint test` covers it
  alongside the other apps — no separate, weaker pipeline.
- **Hard ship gate:** the app **cannot ship while any money-path API contract test
  is red.** Because the app trusts the server for all money truth, a red
  contract test on deposit/stake/settlement/withdrawal/bonus/kill-switch means the
  app would render or submit against a broken contract. Green money-path contracts
  are a precondition for cutting any APK or OTA bundle.

### 8. Launch relation — cohort surface, RUNBOOK §2 app addendum

The app is a **cohort surface** (RUNBOOK §1/§8), not a separate launch. It ships
*after* the web cohort loop is proven and reuses the same real-money smoke gate.
**RUNBOOK §2 gains an app addendum** (added in this PR): before any cohort user
receives the download link, an **APK smoke test with real money** must pass on a
physical device — install the signed APK, deposit a small real amount via
production STK, place a bet, withdraw via production B2C, and confirm the
subsequent reconciliation run is green — mirroring the web real-money launch gate
that RUNBOOK §2 already calls the *true launch gate*. No cohort user gets the APK
link until that loop closes cleanly on-device.

## Open decisions (need owner sign-off before the first APK)

Per house format (cf. ADR-0005 §"Open decisions"), these are **not** decided in
this ADR — they need an explicit owner call, and each is flagged so the mobile
bootstrap PR is built to accept the chosen answer without rework.

| # | Decision | Options | Recommendation |
|---|---|---|---|
| M1 | **APK signing-key custody** | (a) EAS-managed signing keystore; (b) operator-held keystore in the production secret store | **DECIDED — EAS-managed credentials + a full keystore backup held in the production secret store.** EAS manages the signing keystore for day-to-day builds, but the **complete** keystore material is mirrored into the production secret store as a break-glass copy: the **keystore file**, the **keystore password**, the **key alias**, and the **key password**. A sideloaded APK's signing key **is** its identity and its update-trust root: lose it and you cannot ship an APK that upgrades the installed one, and OTA can't rescue a native/`runtimeVersion` change — so the operator holds a recoverable backup of all four elements independent of the EAS account. |
| M2 | **Hard minimum-version enforcement policy** | (a) soft prompt only; (b) soft prompt **+ server-enforced hard floor** that rejects money endpoints below a minimum client version | **(b) — DECIDED & IMPLEMENTED; see "§M2 — Decided policy" below.** The mechanism is built; only the operational floor *value* (which version, when) remains an owner lever, set live with no deploy. |

Everything else in this ADR (placement, Metro wiring, EAS `preview`+OTA, the
client-only boundary, `packages/api-client` target, NativeWind + tokens,
secure-store auth, CI gates, cohort relation) is **decided and accepted**. **M2 is
now decided and implemented** (below); **M1** (signing-key custody) is **now
decided** too — EAS-managed credentials with a full keystore backup (file,
keystore password, key alias, key password) in the production secret store.

### M2 — Decided policy (server-enforced app-version floor)

Implemented as option (b). The mechanism ships enabled-but-inert (no floor set =
no floor); the operator arms it live by setting a version, no deploy.

- **Config store.** The live floor is a `PlatformConfig` row `MIN_APP_VERSION` — a
  new string-valued sibling of the boolean `PlatformFlag` kill-switch store (a
  version is a string, not a boolean). **Row absent = no floor**, the same
  default-open philosophy as the kill switches defaulting enabled. An admin sets
  or clears it via `PUT`/`DELETE /api/v1/admin/app-version-floor` (ADMIN JWT),
  every change audit-logged in one transaction (who / when / old→new), mirroring
  the payment switches. `downloadUrl` is deploy config (`APP_DOWNLOAD_URL`).
- **Client contract.** The mobile client sends `X-App-Version` (its semver) on
  every request. Web sends nothing and is **never** floor-checked.
- **Enforcement — exactly three money entry points:** deposit initiate
  (`POST /api/v1/payments/mpesa` + its `/initiate` alias), withdrawal request
  (`POST /api/v1/payments/withdrawal`), and bet placement
  (`POST /api/v1/bets/place`). Below the floor → **`426` `APP_UPGRADE_REQUIRED`**
  with `details: { minVersion, downloadUrl }`, returned in a preHandler **before**
  the handler — so no `PaymentTransaction`, no ledger write, no bet ever happens.
- **Ordering.** The floor runs **after auth, before** the kill-switch check — a
  below-floor client gets `APP_UPGRADE_REQUIRED` even while rails are paused
  (upgrade instruction beats pause banner).
- **Fail-open (documented limitation).** Header **absent** → pass. The floor only
  bites clients that *self-identify* below it; it is not a general "block old
  clients" gate, because web and pre-header app builds send no version and must
  not break. Malformed semver → pass + `warn` (never `500`). This is deliberate:
  a version gate must never strand a paying user on our own bad input.
- **Callbacks/webhooks are never floor-checked** — Daraja sends no app version,
  and an in-flight confirmation must never be stranded (same guarantee as the
  kill switches).
- **Zero money-logic change.** Enforcement is purely at the route layer; no
  ledger/posting code is touched.

## Consequences

**Enables**
- A native Android surface for the Kenyan market on the standard distribution
  channel (direct APK), with a **store-independent patch path** (OTA for JS,
  versioned APK for native) — the only safe shape for a sideloaded money app.
- **One contract, two clients**: web and mobile parse the same `packages/shared`
  Zod schemas and (post-extraction) share `packages/api-client`, so an API change
  can't silently diverge the two clients.
- The kill-switch codes, ledger truth, and money paths built for web are reused
  verbatim — the app adds **zero** new money-movement code (CLAUDE.md §6 intact).
- Resolves CLAUDE.md §12's "Expo in scope?" question: post-launch cohort surface,
  architected now.

**Constrains / defers**
- `apps/mobile` must carry Metro monorepo wiring (`watchFolders` +
  `nodeModulesPaths`, hierarchical lookup on, **`resolveRequest` fallback**) and a
  few RN/Expo runtime packages as direct deps (see §1 amendment); the repo keeps
  `node-linker=isolated` and does **not** hoist. The only repo-wide change is a
  `pnpm.overrides` single-React pin (`react`/`react-dom` = `19.2.3`).
- No APK ships until: `expo-updates` OTA is wired, money-path contract tests are
  green (**M1 is now decided** — EAS-managed signing with a full keystore backup
  in the production secret store; **M2 is decided + implemented** — the floor
  mechanism ships inert and is armed live by an admin), and the on-device
  real-money smoke test (RUNBOOK §2 addendum) passes.
- `packages/api-client` extraction is a prerequisite for *sharing* the client but
  is sequenced as its own PR; until then mobile uses a minimal local client.
- Play Store distribution is deferred; if/when pursued, it is a **new APK/AAB
  channel + a separate gambling-review workstream**, not a change to this design.

## Alternatives considered

- **Separate repository for the mobile app.** Rejected: it would fork the API
  contract — the app would consume a *copy* of `packages/shared` types or hand-
  rolled duplicates, and the web/mobile clients would drift. The monorepo keeps one
  dependency graph and one contract (CLAUDE.md §3 locks pnpm + Turborepo).
- **Bare React Native (no Expo).** Rejected: we'd hand-build what Expo already
  gives us managed — secure storage, fonts, notifications, and crucially the **EAS
  Build + expo-updates OTA pipeline** that a sideloaded money app depends on — for
  no capability this app actually needs from ejecting.
- **Play-Store-first distribution.** Rejected for launch: Play Store gambling
  review is slow and jurisdiction-gated and frequently rejects real-money apps;
  direct APK is the Kenyan-market norm. Deferred, not designed out.
- **Flutter (or any non-React framework).** Rejected: it throws away the team's
  TypeScript + React skillset and, fatally, cannot consume `packages/shared` Zod
  schemas — it would reintroduce the exact contract-duplication the monorepo exists
  to prevent (CLAUDE.md §3–4).
