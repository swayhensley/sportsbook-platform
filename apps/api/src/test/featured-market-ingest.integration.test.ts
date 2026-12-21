/**
 * Featured-market ingest — B2 (real Postgres).
 *
 * Drives OddsIngestService with a fake provider returning ONE rich event and
 * asserts the persisted catalog rows. Writes Catalog-domain rows (Market/
 * Selection/OddsSnapshot) → real-DB integration test is mandatory.
 *
 *   RI-1  1X2 (h2h)        → ONE_X_TWO, home/draw/away role tokens
 *   RI-2  Over/Under       → one Market PER LINE (2.5, 3.5), over/under
 *   RI-3  Double Chance    → 3 selections (home_or_draw, draw_or_away, home_or_away)
 *   RI-4  BTTS             → yes/no
 *   RI-5  Handicap         → EUROPEAN_HANDICAP carrying its line (-1)
 *   RI-6  Malformed market → REJECTED at boundary, no corrupt market written
 *   RI-7  Snapshots        → aggregated across bookmakers (2 sources on home win)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma, MarketType } from "@repo/db";
import type { OddsProvider, ProviderEvent } from "@repo/shared";
import { OddsIngestService } from "../services/odds/odds-ingest.service.js";

test("Featured-market ingest (real Postgres)", async (t) => {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const sportKey = `soccer_b2_${rand}`;
  const externalId = `b2_evt_${rand}`;
  let eventId = "";
  let sportId = "";

  const richEvent: ProviderEvent = {
    id: externalId,
    sport_key: sportKey,
    sport_title: "B2 Test League",
    commence_time: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    home_team: "Alpha FC",
    away_team: "Beta FC",
    bookmakers: [
      {
        key: "book1",
        markets: [
          { key: "h2h", outcomes: [{ name: "Alpha FC", price: 2.1 }, { name: "Draw", price: 3.2 }, { name: "Beta FC", price: 3.5 }] },
          { key: "totals", outcomes: [{ name: "Over", price: 1.9, point: 2.5 }, { name: "Under", price: 1.95, point: 2.5 }] },
          { key: "alternate_totals", outcomes: [{ name: "Over", price: 3.1, point: 3.5 }, { name: "Under", price: 1.36, point: 3.5 }] },
          { key: "spreads", outcomes: [{ name: "Alpha FC", price: 1.85, point: -1.0 }, { name: "Beta FC", price: 1.95, point: 1.0 }] },
          { key: "btts", outcomes: [{ name: "Yes", price: 1.8 }, { name: "No", price: 1.9 }] },
          { key: "double_chance", outcomes: [
            { name: "Alpha FC or Draw", price: 1.3 },
            { name: "Beta FC or Draw", price: 1.5 },
            { name: "Alpha FC or Beta FC", price: 1.25 },
          ] },
          // Malformed: invalid decimal odds (0) → must be rejected, never written.
          { key: "alternate_spreads", outcomes: [{ name: "Alpha FC", price: 0, point: -7.0 }] },
        ],
      },
      {
        key: "book2",
        markets: [
          { key: "h2h", outcomes: [{ name: "Alpha FC", price: 2.05 }, { name: "Draw", price: 3.3 }, { name: "Beta FC", price: 3.6 }] },
          { key: "totals", outcomes: [{ name: "Over", price: 1.88, point: 2.5 }, { name: "Under", price: 1.97, point: 2.5 }] },
        ],
      },
    ],
  };

  const fakeProvider: OddsProvider = {
    getEvents: async () => [richEvent],
  };

  t.after(async () => {
    try {
      if (eventId) {
        await prisma.oddsSnapshot.deleteMany({ where: { selection: { market: { eventId } } } });
        await prisma.selection.deleteMany({ where: { market: { eventId } } });
        await prisma.market.deleteMany({ where: { eventId } });
        await prisma.sportEvent.deleteMany({ where: { id: eventId } });
      }
      if (sportId) {
        await prisma.competition.deleteMany({ where: { sportId } });
        await prisma.sport.deleteMany({ where: { id: sportId } });
      }
    } catch (err) {
      console.error("[b2 cleanup]", err);
    }
  });

  const result = await new OddsIngestService(fakeProvider).ingestSportOdds(sportKey);
  assert.equal(result.eventsProcessed, 1, "one event ingested");

  const sport = await prisma.sport.findUnique({ where: { slug: sportKey } });
  assert.ok(sport);
  sportId = sport.id;
  const event = await prisma.sportEvent.findFirst({ where: { externalId } });
  assert.ok(event);
  eventId = event.id;

  const markets = await prisma.market.findMany({
    where: { eventId },
    include: { selections: { include: { oddsSnapshots: true } } },
  });
  const byPid = new Map(markets.map((m) => [m.providerMarketId, m]));
  const roles = (pid: string) => (byPid.get(pid)?.selections ?? []).map((s) => s.providerSelectionId).sort();

  await t.test("RI-1: 1X2 → ONE_X_TWO with home/draw/away role tokens", () => {
    const h2h = byPid.get("h2h");
    assert.ok(h2h);
    assert.equal(h2h.marketType, MarketType.ONE_X_TWO);
    assert.equal(h2h.line, null);
    assert.deepEqual(roles("h2h"), ["away", "draw", "home"]);
  });

  await t.test("RI-2: Over/Under → one Market PER LINE (2.5 and 3.5)", () => {
    const m25 = byPid.get("totals:2.5");
    const m35 = byPid.get("totals:3.5");
    assert.ok(m25 && m35, "two distinct O/U markets");
    assert.equal(m25.marketType, MarketType.OVER_UNDER);
    assert.equal(Number(m25.line), 2.5);
    assert.equal(Number(m35.line), 3.5);
    assert.deepEqual(roles("totals:2.5"), ["over", "under"]);
  });

  await t.test("RI-3: Double Chance → 3 role-tokened selections", () => {
    const dc = byPid.get("double_chance");
    assert.ok(dc);
    assert.equal(dc.marketType, MarketType.DOUBLE_CHANCE);
    assert.deepEqual(roles("double_chance"), ["draw_or_away", "home_or_away", "home_or_draw"]);
  });

  await t.test("RI-4: BTTS → yes/no", () => {
    const btts = byPid.get("btts");
    assert.ok(btts);
    assert.equal(btts.marketType, MarketType.BTTS);
    assert.deepEqual(roles("btts"), ["no", "yes"]);
  });

  await t.test("RI-5: Handicap → EUROPEAN_HANDICAP carrying its line (-1)", () => {
    const h = byPid.get("spreads:-1");
    assert.ok(h, "handicap market keyed by home line");
    assert.equal(h.marketType, MarketType.EUROPEAN_HANDICAP);
    assert.equal(Number(h.line), -1);
    assert.deepEqual(roles("spreads:-1"), ["away", "home"]);
  });

  await t.test("RI-6: malformed market rejected — no corrupt market written", () => {
    assert.equal(byPid.get("spreads:-7"), undefined, "corrupt handicap absent from DB");
    assert.ok(result.errors.some((e) => /decimal odds must be > 1\.0/.test(e)), "boundary error recorded");
    // Every persisted market carries a non-null marketType (no corrupt/untyped rows).
    assert.ok(markets.every((m) => m.marketType !== null), "all written markets are typed");
  });

  await t.test("RI-7: snapshots aggregated across bookmakers", () => {
    const h2h = byPid.get("h2h");
    const homeSel = h2h?.selections.find((s) => s.providerSelectionId === "home");
    assert.ok(homeSel);
    const sources = homeSel.oddsSnapshots.map((s) => s.source).sort();
    assert.deepEqual(sources, ["book1", "book2"], "home win has a snapshot from each bookmaker");
  });

  await t.test("RI-8: allowlist gates OPEN — settleable families OPEN, handicap SUSPENDED", () => {
    // B3a: a market is OPEN iff its type is in SETTLEABLE_MARKET_TYPES. bet.service
    // rejects status !== OPEN, so SUSPENDED markets are catalog-visible but unbettable.
    const settleable = new Set<MarketType>([
      MarketType.ONE_X_TWO,
      MarketType.DOUBLE_CHANCE,
      MarketType.OVER_UNDER,
      MarketType.BTTS,
    ]);
    for (const m of markets) {
      const expected = settleable.has(m.marketType!) ? "OPEN" : "SUSPENDED";
      assert.equal(m.status, expected, `${m.providerMarketId} (${m.marketType}) must be ${expected}`);
    }
    // The handicap family is explicitly NOT in the allowlist → SUSPENDED.
    assert.equal(byPid.get("spreads:-1")?.status, "SUSPENDED", "handicap stays unbettable");
    assert.equal(byPid.get("h2h")?.status, "OPEN");
    assert.equal(byPid.get("btts")?.status, "OPEN");
    assert.equal(byPid.get("double_chance")?.status, "OPEN");
    assert.equal(byPid.get("totals:2.5")?.status, "OPEN");
  });
});
