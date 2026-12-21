# ADR-0002: Match-markets domain model

**Date**: 2026-06-20
**Status**: Accepted — phase A (expand) implemented in B2 (data layer: migration + featured-market ingest). Per-event detail endpoint + bettable grading land in B3/B4.

## Context

We are building a full match-detail page: every market for a fixture (1X2, Double
Chance, Over/Under, BTTS, Asian/European handicap, correct score, …) plus
head-to-head / form. The platform today ingests and exposes **only 1X2 (`h2h`)**.

Evidence of the current ceiling:

- `apps/api/src/services/odds/odds-ingest.service.ts:78` and `:208` both hard-skip
  every non-1X2 market: `if (market.key !== "h2h") continue;`.
- The provider adapters only ask for and normalise `h2h`:
  `theoddsapi.provider.ts:18` requests `markets=h2h`; `oddspapi.provider.ts`
  maps a single `h2hMarketId` per sport.
- The shared provider contract carries no market taxonomy:
  `ProviderMarket.key` is documented as *"Always `h2h`"*
  (`packages/shared/src/types/odds-provider.ts:15-20`).

The **Prisma schema is already market-shaped** and does not block multi-market — it
just is not populated:

- `Market` has `providerMarketId`, `name`, `line Decimal?(18,4)`, `status`,
  `isLive`, `metadata Json?`, and `@@unique([eventId, providerMarketId])`
  (`schema.prisma:650-668`).
- `Selection` has `providerSelectionId`, `name`, `currentOdds`, `probability`,
  `metadata`, and `@@unique([marketId, providerSelectionId])`
  (`schema.prisma:670-688`).

What is missing is a **typed market taxonomy** (no `MarketType` enum), a **line/period
semantics convention**, and a **boundary contract** that validates the richer
provider payloads before they reach the bet engine. The OddsApi silent-failure
lesson (undefined fields flowing through unvalidated) is the reason step 4 mandates
Zod boundary schemas.

## Provider + market-coverage inventory

### Configured provider

| Var | Value | Meaning |
|---|---|---|
| `ODDS_PROVIDER` | `theoddsapi` | **active** provider for ingest |
| `ODDS_API_KEY` | set (real) | the-odds-api.com v4 key — **paid**, `x-requests-remaining: 20000` ⇒ the 20K/month plan |
| `ODDS_PAPI_API_KEY` | set | oddspapi.io key (secondary adapter, 1X2-only mapping) |

The paid key is **the-odds-api.com** (`https://api.the-odds-api.com/v4`). All
coverage below was pulled live with that key on 2026-06-20 against a real football
fixture: **Londrina vs Athletic Club (MG)** (`soccer_brazil_serie_b`, event
`84ce50c95b2d7df76ab9d8c38485be7f`).

### Endpoints & how markets arrive

- **Featured markets** come from the *list* endpoint
  `GET /v4/sports/{sport}/odds?regions=&markets=h2h,spreads,totals` — one call
  returns **all events** for a sport. (This is what we use today, h2h only.)
- **Additional markets** (BTTS, double chance, alternates, handicaps, props) come
  from the *event* endpoint
  `GET /v4/sports/{sport}/events/{eventId}/odds?regions=&markets=…` — **per event**.
- **Results** come from `GET /v4/sports/{sport}/scores?daysFrom=N` (N ≤ 3 on plan).

### Markets returned for the sample fixture (every type + payload shape)

`regions=eu`, `oddsFormat=decimal`. Each outcome is `{name, price}` and, for
line-based markets, carries a per-outcome `point`.

| `key` | Meaning | Selection shape (representative) |
|---|---|---|
| `h2h` | 1X2 / match winner | `{"name":"Londrina","price":2.3}`, `{"name":"Athletic Club (MG)","price":3.1}`, `{"name":"Draw","price":3.15}` |
| `h2h_3_way` | identical to `h2h` for soccer | same as above (duplicate for sports where `h2h` is 2-way) |
| `h2h_lay` | exchange lay side | `{"name":"Londrina","price":2.82}` … (Matchbook/Betfair only) |
| `spreads` | European/Asian handicap (main line) | `{"name":"Londrina","price":1.83,"point":0.0}`, `{"name":"Athletic Club (MG)","price":2.0,"point":0.0}` |
| `alternate_spreads` | handicap, all lines | `{"name":"Londrina","price":1.13,"point":1.0}`, `{"name":"Londrina","price":4.3,"point":-1.0}`, … (one row per line/side) |
| `totals` | Over/Under (main line) | `{"name":"Over","price":2.2,"point":2.5}`, `{"name":"Under","price":1.61,"point":2.5}` |
| `alternate_totals` | Over/Under, all lines | `{"name":"Over","price":1.1,"point":0.5}` … `{"name":"Over","price":13.0,"point":5.0}` (20 rows across lines) |
| `btts` | both teams to score | `{"name":"Yes","price":1.99}`, `{"name":"No","price":1.73}` |
| `double_chance` | 1X / 12 / X2 | `{"name":"Londrina or Draw","price":1.37}`, `{"name":"Athletic Club (MG) or Draw","price":1.46}`, `{"name":"Athletic Club (MG) or Londrina","price":1.36}` |
| `draw_no_bet` | DNB (requested; not offered by EU books on this low-tier fixture) | `{"name":"<team>","price":…}` (2-way) |
| `team_totals` / `alternate_team_totals` | per-team O/U (requested; not offered here) | `{"name":"Over","price":…,"point":…,"description":"<team>"}` |

Observed coverage breadth on this fixture: `h2h`(14 books), `h2h_3_way`(14),
`totals`(10), `spreads`(5), `alternate_totals`(3), `btts`(3), `double_chance`(2),
`alternate_spreads`(2), `h2h_lay`(2).

Notes that shape the model:
- **`point` is per-outcome**, not per-market. `alternate_totals` returns Over@0.5,
  Over@1.5, … all inside one provider `market.key`. We must **split by line** into
  one Sportsbook Platform `Market` per line value (see Decision §2).
- **`correct_score` is NOT a valid market key** for soccer on this API (422
  `Invalid markets: correct_score`). Correct-score-style granular markets are not
  available from the-odds-api for soccer — they must come from a different source or
  be derived. Treat `CORRECT_SCORE` in our taxonomy as **provider-unmapped for now**.
- **Player props** (`player_goal_scorer_anytime`, `player_first_goal_scorer`,
  `player_shots_on_target`, …) are *valid* market keys but returned **no data** for
  this lower-tier league/region (cost 0). They appear for top leagues / US-region
  books. Model them as `SPECIALS`-tier markets, ingested on demand only.
- **`cards`/`corners` totals are NOT valid keys** here (422). Out of scope.

### H2H / stats availability

**the-odds-api does NOT provide head-to-head history, recent form, lineups, league
tables, or team stats.** It provides odds + a 3-day `/scores` window only. Therefore
**H2H/form/stats need a separate source**. Candidates:

1. **API-Football** (api-football.com / RapidAPI) — `/fixtures/headtohead`,
   `/fixtures` (form), `/teams/statistics`, lineups, standings. Strongest fit.
2. **SportMonks Football** — H2H, form, xG, stats; richer but pricier.
3. **Football-Data.org** — free tier, top leagues only, limited depth.
4. **Bootstrap from our own results** — accumulate the-odds-api `/scores` into a
   `MatchResult` table over time and derive recent form + H2H for fixtures between
   teams we have already seen. Zero new vendor; thin history at first.

Recommendation: model H2H/stats behind a **separate `StatsProvider` interface**
(not folded into `OddsProvider`), default-bootstrap from accumulated `/scores`, and
add API-Football as the first real adapter when the match-detail page needs depth.
Vendor choice is an open question below.

## Current-model gap (supported vs needed)

| Concern | Today | Needed |
|---|---|---|
| Market types | 1X2 only (`h2h` hard-filtered in ingest) | full taxonomy enum |
| Line/handicap | `Market.line` column exists, never written | one Market per line, populated |
| Provider contract | `ProviderMarket.key` "always h2h" | typed market + per-outcome `point`/`handicap` |
| Boundary validation | none on provider payload | Zod schema per market family |
| H2H / form / stats | none | separate `StatsProvider` + storage |
| Ingestion endpoint usage | list `/odds` (featured) only | + event `/odds` (additional) on demand |

## Decision (proposed domain model)

### 1. Market taxonomy — `MarketType` enum

A closed, sport-agnostic enum is the spine. Provider keys map **into** it; the bet
engine and UI only ever read `MarketType`, never raw provider strings.

```
ONE_X_TWO          // h2h / h2h_3_way  (1 / X / 2)
DOUBLE_CHANCE      // 1X / 12 / X2
DRAW_NO_BET        // draw_no_bet
OVER_UNDER         // totals + alternate_totals  (line-bearing)
TEAM_TOTAL         // team_totals + alternate_team_totals (line + side)
BTTS               // both teams to score (Yes/No)
ASIAN_HANDICAP     // spreads/alternate_spreads where point is fractional (.25/.5/.75)
EUROPEAN_HANDICAP  // spreads/alternate_spreads where point is whole (3-way)
CORRECT_SCORE      // provider-unmapped today; reserved
HALF_TIME_FULL_TIME// reserved
PLAYER_PROP        // player_* (SPECIALS tier, on-demand)
OUTRIGHT           // futures / has_outrights sports
```

Mapping table (provider key → `MarketType`) lives in code as a single source of
truth (`MARKET_TYPE_MAP`), so unmapped keys are explicitly dropped, never silently
mislabelled.

### 2. A Market carries ONE line value; lines are split, not stacked

The provider returns all lines under one `market.key` with a per-outcome `point`.
We **normalise to one Sportsbook Platform `Market` per (type, line)**:

- `OVER_UNDER @ 2.5` is a Market with `line = 2.5`, selections `Over` / `Under`.
- `OVER_UNDER @ 3.5` is a **separate** Market with `line = 3.5`.
- `ASIAN_HANDICAP @ -1.0 (home)` groups the home/away selections at that line.

This is exactly what `Market.line` + `@@unique([eventId, providerMarketId])`
already support, provided `providerMarketId` **encodes the line** so each line is a
distinct row, e.g. `totals:2.5`, `alternate_totals:3.5`, `spreads:-1.0`. Markets
with no line (`ONE_X_TWO`, `BTTS`, `DOUBLE_CHANCE`, `DRAW_NO_BET`) keep `line = null`
and `providerMarketId = h2h | btts | double_chance | draw_no_bet`.

### 3. Selections hang off a Market; outcome semantics are normalised

`Selection.providerSelectionId` carries a **normalised role token** (not a display
name), so the bet engine and result-grading are language/team-name independent:

| MarketType | normalised `providerSelectionId` tokens |
|---|---|
| ONE_X_TWO | `home` \| `draw` \| `away` |
| DOUBLE_CHANCE | `home_or_draw` \| `home_or_away` \| `draw_or_away` |
| DRAW_NO_BET | `home` \| `away` |
| OVER_UNDER | `over` \| `under` (line on the Market) |
| TEAM_TOTAL | `home_over` \| `home_under` \| `away_over` \| `away_under` |
| BTTS | `yes` \| `no` |
| ASIAN/EUROPEAN_HANDICAP | `home` \| `away` (line on the Market) |
| CORRECT_SCORE | `cs_<h>_<a>` (e.g. `cs_2_1`) |

`Selection.name` stays human-facing ("Over 2.5", "Londrina or Draw").
`Selection.currentOdds` is the raw best/source odds; compiled (margined) odds remain
the Odds Engine's job — **this design changes the catalog shape only, not the
compilation or tax math**.

### 4. Entities & relationships (unchanged cardinality, richer content)

```
Sport 1─* SportEvent 1─* Market 1─* Selection 1─* OddsSnapshot
                              │
                       (MarketType, line)
SportEvent 1─1 MatchStats  (NEW, separate context: H2H + form, StatsProvider-sourced)
```

Boundaries (CLAUDE.md §2.2 Catalog) are preserved: markets/selections stay in
Catalog; the new `MatchStats`/H2H data is **read-only catalog enrichment**, sourced
by a `StatsProvider`, and must not import Wagering/PAM.

### 5. H2H model

H2H is **not** a market. Model it as event enrichment:

```
MatchResult   (id, sportKey, homeName, awayName, homeScore, awayScore, playedAt)  // accumulated from /scores
H2hSummary    (derived: lastN meetings, home/draw/away counts) — computed, never stored as a total (CLAUDE.md §1)
TeamForm      (derived: last N results per team) — computed
```

Sourced first by bootstrap (accumulate `/scores`), later by a `StatsProvider`
adapter. Served read-only on the match-detail page; no betting logic depends on it.

## Artifacts (promoted to real in B2, exported from the `@repo/shared` barrel)

- `packages/shared/src/types/match-markets.ts` — `MarketType`, `SelectionRole`,
  `MARKET_TYPE_MAP`, `marketTypeHasLine`, the view types, `RichOddsProvider`
  (`getEventMarkets`, for B4), and `StatsProvider`.
- `packages/shared/src/schemas/match-markets.ts` — Zod boundary contracts for the
  provider's market payloads (per-outcome `point`, per market family) — the
  silent-failure guard, applied in `featured-markets.ts` before any write.
- `apps/api/src/services/odds/featured-markets.ts` — pure normaliser: maps raw
  provider markets to the line-split, role-tokened plan the ingest persists.

## Prisma schema / migration PLAN (NOT applied)

Expand/contract, additive — no committed migration is edited (CLAUDE.md §2.4).

**Expand (migration A):**
1. `enum MarketType { … }` (the taxonomy above).
2. `Market.marketType MarketType?` — **nullable** initially (backfill-safe).
3. `@@index([eventId, marketType])` on `Market`.
4. (Optional) `Selection.point Decimal?(18,4)` — only if we later need per-outcome
   points that the Market line can't express; **not required** for the markets
   inventoried (line lives on the Market). Default: skip.
5. New tables for H2H: `MatchResult` (+ `@@unique([sportKey, externalId])`,
   indexes on `[homeName, awayName, playedAt]`).

**Backfill:** set `marketType = ONE_X_TWO` for all existing `providerMarketId = 'h2h'`
markets (single `UPDATE`).

**Contract (migration B, after ingest writes `marketType` for all rows):** make
`Market.marketType` **required** (`NOT NULL`).

No change to `Market.line`, `Market.metadata`, `@@unique([eventId, providerMarketId])`,
`Selection`, `OddsSnapshot`, `BetLeg`, or any financial model. `BetLeg → Selection`
is untouched, so bet placement/settlement are unaffected by the catalog enrichment.

## Quota economics (paid key) + recommended polling budget

**Plan:** 20,000 requests / month ≈ **645 / day** (`x-requests-remaining: 20000`).

**Cost model (measured 2026-06-20):**
- `/sports` = **0**, `/sports/{s}/events` = **0**.
- `/sports/{s}/odds` (featured list) = **#markets × #regions**, returns *all* events
  for the sport in one call.
- `/sports/{s}/events/{id}/odds` (additional) = **#markets × #regions, per event**
  (measured: 11 markets × 1 region billed **9**, i.e. billed per valid market
  returned).
- `/scores?daysFrom=N` = **2** (1 without `daysFrom`).

**The expensive axis is event-detail × #events.** All markets for one event ≈ 8–10
credits *per refresh*. Background-polling full markets for every event is
infeasible: 100 live events × 9 × even once/min = 54,000/hour.

**Recommended budget (fits ~645/day with headroom):**

| Use | Endpoint | Markets×Regions | Cadence | Daily cost (≈) |
|---|---|---|---|---|
| Catalog 1X2 (all leagues, list views) | `/odds` | h2h × 1 (eu) per sport; ~15 active sports = 15/cycle | every 5 min, 16h | ~2,880 ❌ too high |
| → tighten: TIER_1 sports only frequent | `/odds` | ~4 sports × 1 = 4/cycle @1min; rest @15min | tiered | **~430/day** ✅ |
| Match-detail (all markets) | `/events/{id}/odds` | ~9 × 1 | **on-demand only**, Redis-cached 30–60s, single-flight | demand-bounded |
| Results / settlement | `/scores?daysFrom=1` | n/a (=1) | per active sport, every 5 min | ~80/day |

**Recommendations:**
1. **Do not background-poll additional markets.** Fetch `/events/{id}/odds`
   **only when a match-detail page is opened**, cache the compiled result in Redis
   (TTL ~30s live / ~120s pre-match), and **single-flight** concurrent requests for
   the same event so 1,000 viewers cost one call.
2. **Tier the list poll** with the existing `EventTier` system: TIER_1 leagues
   `/odds` every 60s; TIER_2/3 every 10–15 min. Keep list polling to **h2h only**
   (the catalog only shows 1X2); never request alternates on the list endpoint.
3. **Regions = `eu` only** (1 region). Adding `uk,us,au` multiplies cost 4×.
4. **Settlement uses `/scores`**, not event-odds.
5. Make every cadence and the market set **env-configurable** (CLAUDE.md §1 — no
   magic numbers): `ODDS_LIST_POLL_TIER1_SEC`, `ODDS_DETAIL_CACHE_TTL_SEC`,
   `ODDS_DETAIL_MARKETS`, `ODDS_REGIONS`.
6. If match-detail demand outgrows 20K/mo, **upgrade the plan** (100K tier) rather
   than widening background polling.

## Consequences

- Enables B2/B3/B4 to ingest, store, compile, and render the full market board and a
  match-detail page against a stable taxonomy.
- The catalog shape changes are **purely additive**; the wallet/ledger/bet/settlement
  paths are untouched (`BetLeg → Selection` unchanged).
- Boundary Zod schemas stop undefined provider fields reaching the bet engine.
- Quota becomes a first-class budget: detail is pull-based + cached, not pushed.

## Alternatives considered

- **Stack all lines in one Market via `metadata` JSON.** Rejected: breaks
  `Market.line`/selection grouping, makes suspension and result-grading per-line
  impossible, and re-introduces the unvalidated-JSON silent-failure risk.
- **Fold H2H/stats into `OddsProvider`.** Rejected: the-odds-api doesn't supply it;
  conflating odds and stats couples two vendors behind one interface.
- **Background-poll all markets for all events.** Rejected on quota (infeasible at
  any useful cadence on a 20K/mo plan).
- **Add a free `correct_score` from the-odds-api.** Not possible — invalid market
  key for soccer (422). Deferred to a stats/derived source.

## Open questions / decisions needed

1. **H2H/stats vendor:** API-Football vs SportMonks vs bootstrap-from-`/scores`
   first? (Cost + depth trade-off; affects the new `StatsProvider` adapter.)
2. **Plan ceiling:** stay on 20K/mo (detail strictly on-demand + cached) or budget
   for the 100K tier so we can pre-warm popular fixtures' detail markets?
3. **Region set:** `eu` only, or include `uk`/`us` for better props/line coverage
   (4× cost)?
4. **Asian vs European handicap split:** keep them as two `MarketType`s (clean for
   UI/grading) or one `HANDICAP` with a sub-flag? (Recommendation: two.)
5. **Correct score / HT-FT:** acceptable to launch the match-detail page **without**
   these (provider-unmapped), adding them later from a stats source?
6. **OddsPapi secondary adapter:** retire it now that the paid the-odds-api key is in
   place, or keep it as a 1X2 fallback?
