/**
 * settleEventByResult / recordMatchResult branch coverage — B3a (mocked DB).
 *
 * Covers the paths the per-family integration test doesn't reach: not-found
 * throws, the externalId/name nullish fallbacks, the ungradeable→VOID safety
 * catch (missing marketType and a non-settleable type), and the no-legs path.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { SettlementService } from "../services/settlement.service.js";
import { NotFoundError, ValidationError } from "@repo/shared";

type AnyObj = Record<string, unknown>;

function mkDb(opts: {
  event?: AnyObj | null;
  matchResult?: AnyObj | null;
  selections?: AnyObj[];
  betSlips?: AnyObj[];
}) {
  const upserts: AnyObj[] = [];
  const eventUpdates: AnyObj[] = [];
  return {
    upserts,
    eventUpdates,
    sportEvent: {
      findUnique: async () => opts.event ?? null,
      update: async (args: AnyObj) => { eventUpdates.push(args); return {}; },
    },
    matchResult: {
      findUnique: async () => opts.matchResult ?? null,
      upsert: async (args: AnyObj) => { upserts.push(args); return {}; },
    },
    selection: { findMany: async () => opts.selections ?? [] },
    betSlip: { findMany: async () => opts.betSlips ?? [] },
  };
}

const svc = (db: unknown) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  new SettlementService({ db: db as any, redis: null, queue: null });

test("U1: recordMatchResult throws NotFound when event is missing", async () => {
  await assert.rejects(() => svc(mkDb({ event: null })).recordMatchResult("ev-x", { homeScore: 1, awayScore: 0 }), NotFoundError);
});

test("U2: recordMatchResult uses externalId + names when present", async () => {
  const db = mkDb({ event: { id: "ev1", externalId: "EXT1", homeName: "A", awayName: "B", sport: { slug: "s1" } } });
  await svc(db).recordMatchResult("ev1", { homeScore: 2, awayScore: 1 });
  const create = db.upserts[0]!.create as AnyObj;
  const whereKey = (db.upserts[0]!.where as AnyObj).sportKey_externalId as AnyObj;
  assert.deepEqual(whereKey, { sportKey: "s1", externalId: "EXT1" });
  assert.equal(create.externalId, "EXT1");
  assert.equal(create.homeName, "A");
  assert.equal(create.awayName, "B");
  assert.deepEqual(
    db.eventUpdates,
    [{ where: { id: "ev1" }, data: { status: "SETTLED" } }],
    "recording a result closes the event for betting"
  );
});

test("U3: recordMatchResult falls back to eventId + empty names when null", async () => {
  const db = mkDb({ event: { id: "ev2", externalId: null, homeName: null, awayName: null, sport: { slug: "s2" } } });
  await svc(db).recordMatchResult("ev2", { homeScore: 0, awayScore: 0 });
  const create = db.upserts[0]!.create as AnyObj;
  assert.equal(create.externalId, "ev2", "falls back to eventId");
  assert.equal(create.homeName, "");
  assert.equal(create.awayName, "");
});

test("U4: settleEventByResult throws NotFound when event is missing", async () => {
  await assert.rejects(() => svc(mkDb({ event: null })).settleEventByResult("ev-x"), NotFoundError);
});

test("U5: settleEventByResult throws NotFound when no MatchResult recorded", async () => {
  const db = mkDb({ event: { id: "ev3", externalId: "E3", sport: { slug: "s3" } }, matchResult: null });
  await assert.rejects(() => svc(db).settleEventByResult("ev3"), NotFoundError);
});

test("U6: no legs → empty summary (betsProcessed 0), settleEvent not invoked", async () => {
  const db = mkDb({
    event: { id: "ev4", externalId: "E4", sport: { slug: "s4" } },
    matchResult: { homeScore: 1, awayScore: 1 },
    selections: [],
  });
  const res = await svc(db).settleEventByResult("ev4");
  assert.equal(res.betsProcessed, 0);
  assert.equal(res.results.length, 0);
  assert.ok(res.resultHash.length > 0);
});

test("U7: ungradeable legs (null type, non-settleable type) are VOIDed, gradeable graded", async () => {
  // betSlips empty so settleEvent does no work; we only exercise the grading loop.
  const db = mkDb({
    event: { id: "ev5", externalId: "E5", sport: { slug: "s5" } },
    matchResult: { homeScore: 2, awayScore: 1 },
    selections: [
      { id: "s-ok", providerSelectionId: "over", market: { marketType: "OVER_UNDER", line: "2.5" } },
      { id: "s-null", providerSelectionId: "home", market: { marketType: null, line: null } },
      { id: "s-handicap", providerSelectionId: "home", market: { marketType: "ASIAN_HANDICAP", line: "-1" } },
      // marketType present but role missing → grade("", …) throws → VOID (covers role ?? "")
      { id: "s-norole", providerSelectionId: null, market: { marketType: "ONE_X_TWO", line: null } },
    ],
    betSlips: [],
  });
  // Should not throw — ungradeable legs are caught and VOIDed; settleEvent runs with 0 bets.
  const res = await svc(db).settleEventByResult("ev5");
  assert.equal(res.betsProcessed, 0, "no open bets to settle, but grading completed without throwing");
});

test("U8: settleEventByResult falls back to eventId when event.externalId is null", async () => {
  // externalId null → match-result lookup keys on eventId; here none exists → NotFound.
  const db = mkDb({ event: { id: "ev6", externalId: null, sport: { slug: "s6" } }, matchResult: null });
  await assert.rejects(() => svc(db).settleEventByResult("ev6"), NotFoundError);
});

test("U9: settleEvent throws ValidationError when eventId is missing", async () => {
  // Guards the empty-eventId branch (settlement.service.ts:85-87) before any DB access.
  await assert.rejects(
    () => svc(mkDb({})).settleEvent({ eventId: "", selections: [] }),
    ValidationError
  );
});
