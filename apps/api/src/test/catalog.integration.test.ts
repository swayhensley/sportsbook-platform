/**
 * Public catalog routes — B-08 (real Postgres).
 *
 * Verifies the §3.4 spec paths are registered at the canonical /api/v1 prefix and
 * return real data:
 *   CT-1 GET /api/v1/sports                  → sport with active event count
 *   CT-2 GET /api/v1/sports/:sportId/events  → paginated events (+ cursor)
 *   CT-3 GET /api/v1/events/:eventId         → event with markets + selections
 *   CT-4 GET /api/v1/events/:eventId         → 404 for unknown event
 *   CT-5 GET /api/v1/events/:eventId/odds    → compiled odds
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import {
  prisma,
  EventStatus,
  MarketStatus,
  SelectionStatus,
} from "@repo/db";
import { catalogRoutes } from "../routes/catalog.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";

test("Catalog routes integration (real Postgres)", async (t) => {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  let sportId = "";
  let eventId = "";

  const app = Fastify({ logger: false });
  await app.register(catalogRoutes, { prefix: "/api/v1" });
  await app.ready();

  t.after(async () => {
    try {
      if (eventId) {
        await prisma.oddsSnapshot.deleteMany({ where: { selection: { market: { eventId } } } });
        await prisma.selection.deleteMany({ where: { market: { eventId } } });
        await prisma.market.deleteMany({ where: { eventId } });
        await prisma.sportEvent.deleteMany({ where: { id: eventId } });
      }
      if (sportId) await prisma.sport.deleteMany({ where: { id: sportId } });
    } catch (err) {
      console.error("[catalog cleanup]", err);
    }
    await app.close();
  });

  // Seed sport → event → market → selection (+ odds snapshot for compile)
  const sport = await prisma.sport.create({
    data: { externalId: `cat_sport_${rand}`, name: "Catalog Soccer", slug: `cat-soccer-${rand}` },
  });
  sportId = sport.id;
  const event = await prisma.sportEvent.create({
    data: {
      sportId: sport.id,
      externalId: `cat_event_${rand}`,
      name: "Cat FC vs Log FC",
      homeName: "Cat FC",
      awayName: "Log FC",
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: EventStatus.SCHEDULED,
    },
  });
  eventId = event.id;
  const market = await prisma.market.create({
    data: { eventId: event.id, providerMarketId: "h2h", name: "Match Winner", status: MarketStatus.OPEN },
  });
  const selection = await prisma.selection.create({
    data: { marketId: market.id, providerSelectionId: "home", name: "Cat FC", status: SelectionStatus.ACTIVE, currentOdds: 1.8 },
  });
  await prisma.oddsSnapshot.createMany({ data: [{ selectionId: selection.id, odds: 1.8, source: "pinnacle" }] });
  await new OddsCompilerService().compileEventOdds(eventId);

  await t.test("CT-1 — GET /api/v1/sports lists the sport with an active event count", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/sports" });
    assert.equal(res.statusCode, 200);
    const body = res.json<{ success: boolean; sports: Array<{ id: string; slug: string; activeEventCount: number }> }>();
    const mine = body.sports.find((s) => s.id === sportId);
    assert.ok(mine, "seeded sport must be listed");
    assert.ok(mine.activeEventCount >= 1, "active event count includes the seeded SCHEDULED event");
  });

  await t.test("CT-2 — GET /api/v1/sports/:sportId/events returns paginated events", async () => {
    const res = await app.inject({ method: "GET", url: `/api/v1/sports/${sportId}/events?limit=10` });
    assert.equal(res.statusCode, 200);
    const body = res.json<{ success: boolean; items: Array<{ id: string }>; nextCursor: string | null }>();
    assert.ok(body.items.some((e) => e.id === eventId), "seeded event must be in the list");
    assert.ok("nextCursor" in body, "response is cursor-paginated");
  });

  await t.test("CT-3 — GET /api/v1/events/:eventId returns markets + selections", async () => {
    const res = await app.inject({ method: "GET", url: `/api/v1/events/${eventId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json<{ event: { id: string; markets: Array<{ selections: unknown[] }> } }>();
    assert.equal(body.event.id, eventId);
    assert.ok(body.event.markets.length >= 1, "event has markets");
    assert.ok(body.event.markets[0]!.selections.length >= 1, "market has selections");
  });

  await t.test("CT-4 — GET /api/v1/events/:eventId returns 404 for unknown event", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/events/does-not-exist" });
    assert.equal(res.statusCode, 404);
  });

  await t.test("CT-5 — GET /api/v1/events/:eventId/odds returns compiled odds", async () => {
    const res = await app.inject({ method: "GET", url: `/api/v1/events/${eventId}/odds` });
    assert.equal(res.statusCode, 200);
    const body = res.json<{ success: boolean; odds: { eventId: string } }>();
    assert.equal(body.odds.eventId, eventId);
  });
});
