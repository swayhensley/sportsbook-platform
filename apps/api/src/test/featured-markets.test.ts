/**
 * Featured-market normalisation — B2 (pure, no DB).
 *
 * FM-1: line-split — one OVER_UNDER market per total line.
 * FM-2: Double Chance → 3 role-tokened selections.
 * FM-3: BTTS → yes/no.
 * FM-4: handicap carries its point + Asian/European split.
 * FM-5: Zod boundary REJECTS a malformed market — no corrupt market planned.
 * FM-6: unmapped provider keys (h2h_lay, props) are dropped silently.
 */
import assert from "node:assert/strict";
import test from "node:test";
import type { ProviderEvent } from "@repo/shared";
import { planFeaturedMarkets } from "../services/odds/featured-markets.js";

function evt(markets: ProviderEvent["bookmakers"][number]["markets"]): ProviderEvent {
  return {
    id: "evt-1",
    sport_key: "soccer_test",
    sport_title: "Test League",
    commence_time: new Date().toISOString(),
    home_team: "Alpha FC",
    away_team: "Beta FC",
    bookmakers: [{ key: "book1", markets }],
  };
}

test("FM-1: Over/Under splits into one market per line", () => {
  const plan = planFeaturedMarkets(
    evt([
      { key: "totals", outcomes: [{ name: "Over", price: 1.9, point: 2.5 }, { name: "Under", price: 1.95, point: 2.5 }] },
      { key: "alternate_totals", outcomes: [{ name: "Over", price: 3.1, point: 3.5 }, { name: "Under", price: 1.36, point: 3.5 }] },
    ])
  );
  const m25 = plan.markets.get("totals:2.5");
  const m35 = plan.markets.get("totals:3.5");
  assert.ok(m25 && m35, "two separate O/U markets, one per line");
  assert.equal(m25.marketType, "OVER_UNDER");
  assert.equal(m25.line, 2.5);
  assert.deepEqual([...m25.selections.keys()].sort(), ["over", "under"]);
  assert.equal(m35.line, 3.5);
});

test("FM-2: Double Chance maps to 3 role-tokened selections", () => {
  const plan = planFeaturedMarkets(
    evt([
      { key: "double_chance", outcomes: [
        { name: "Alpha FC or Draw", price: 1.3 },
        { name: "Beta FC or Draw", price: 1.5 },
        { name: "Alpha FC or Beta FC", price: 1.25 },
      ] },
    ])
  );
  const dc = plan.markets.get("double_chance");
  assert.ok(dc);
  assert.equal(dc.marketType, "DOUBLE_CHANCE");
  assert.equal(dc.line, null);
  assert.deepEqual([...dc.selections.keys()].sort(), ["draw_or_away", "home_or_away", "home_or_draw"]);
});

test("FM-3: BTTS maps to yes/no", () => {
  const plan = planFeaturedMarkets(evt([{ key: "btts", outcomes: [{ name: "Yes", price: 1.8 }, { name: "No", price: 1.9 }] }]));
  const btts = plan.markets.get("btts");
  assert.ok(btts);
  assert.equal(btts.marketType, "BTTS");
  assert.deepEqual([...btts.selections.keys()].sort(), ["no", "yes"]);
});

test("FM-4: handicap carries its line; fractional→Asian, whole→European", () => {
  const euro = planFeaturedMarkets(evt([{ key: "spreads", outcomes: [{ name: "Alpha FC", price: 1.85, point: -1.0 }, { name: "Beta FC", price: 1.95, point: 1.0 }] }]));
  const eh = euro.markets.get("spreads:-1");
  assert.ok(eh, "home-line keyed market exists");
  assert.equal(eh.marketType, "EUROPEAN_HANDICAP");
  assert.equal(eh.line, -1);
  assert.deepEqual([...eh.selections.keys()].sort(), ["away", "home"]);

  const asian = planFeaturedMarkets(evt([{ key: "alternate_spreads", outcomes: [{ name: "Alpha FC", price: 2.0, point: -1.5 }, { name: "Beta FC", price: 1.8, point: 1.5 }] }]));
  const ah = asian.markets.get("spreads:-1.5");
  assert.ok(ah);
  assert.equal(ah.marketType, "ASIAN_HANDICAP");
  assert.equal(ah.line, -1.5);
});

test("FM-5: malformed market is REJECTED at the Zod boundary — not planned", () => {
  const plan = planFeaturedMarkets(
    evt([
      { key: "totals", outcomes: [{ name: "Over", price: 1.9, point: 2.5 }, { name: "Under", price: 1.95, point: 2.5 }] }, // valid
      { key: "alternate_spreads", outcomes: [{ name: "Alpha FC", price: 0, point: -7.0 }] }, // price 0 → invalid odds
    ])
  );
  assert.ok(plan.markets.get("totals:2.5"), "valid market still planned");
  assert.equal(plan.markets.get("spreads:-7"), undefined, "corrupt handicap NOT planned");
  assert.equal(plan.errors.length, 1, "boundary error recorded");
  assert.match(plan.errors[0]!, /decimal odds must be > 1\.0/);
});

test("FM-6: unmapped provider keys are dropped silently (no market, no error)", () => {
  const plan = planFeaturedMarkets(
    evt([
      { key: "h2h_lay", outcomes: [{ name: "Alpha FC", price: 2.2 }] },
      { key: "player_goal_scorer_anytime", outcomes: [{ name: "Some Player", price: 3.0 }] },
    ])
  );
  assert.equal(plan.markets.size, 0, "no markets from unmapped keys");
  assert.equal(plan.errors.length, 0, "unmapped keys are not errors");
});
