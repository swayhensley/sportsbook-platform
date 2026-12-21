/**
 * Settlement grading dispatch — B3a (pure, no DB).
 *
 * GR-1 1X2 (home/draw/away) folded into the single dispatch.
 * GR-2 Double Chance (home_or_draw / draw_or_away / home_or_away).
 * GR-3 Over/Under: .5 strict win/lose; integer line on the total → VOID (push).
 * GR-4 BTTS yes/no.
 * GR-5 unsupported type / role → UngradeableError (one path, fails loudly).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { grade, UngradeableError } from "../services/settlement/grade.js";

test("GR-1: ONE_X_TWO via dispatch", () => {
  const homeWin = { homeScore: 2, awayScore: 0 };
  const draw = { homeScore: 1, awayScore: 1 };
  const awayWin = { homeScore: 0, awayScore: 3 };
  assert.equal(grade("ONE_X_TWO", null, "home", homeWin), "WON");
  assert.equal(grade("ONE_X_TWO", null, "home", draw), "LOST");
  assert.equal(grade("ONE_X_TWO", null, "draw", draw), "WON");
  assert.equal(grade("ONE_X_TWO", null, "away", awayWin), "WON");
  assert.equal(grade("ONE_X_TWO", null, "away", draw), "LOST");
});

test("GR-2: DOUBLE_CHANCE", () => {
  const homeWin = { homeScore: 2, awayScore: 1 };
  const draw = { homeScore: 1, awayScore: 1 };
  const awayWin = { homeScore: 0, awayScore: 2 };
  assert.equal(grade("DOUBLE_CHANCE", null, "home_or_draw", homeWin), "WON");
  assert.equal(grade("DOUBLE_CHANCE", null, "home_or_draw", draw), "WON");
  assert.equal(grade("DOUBLE_CHANCE", null, "home_or_draw", awayWin), "LOST");
  assert.equal(grade("DOUBLE_CHANCE", null, "draw_or_away", awayWin), "WON");
  assert.equal(grade("DOUBLE_CHANCE", null, "draw_or_away", draw), "WON");
  assert.equal(grade("DOUBLE_CHANCE", null, "home_or_away", draw), "LOST");
  assert.equal(grade("DOUBLE_CHANCE", null, "home_or_away", homeWin), "WON");
});

test("GR-3: OVER_UNDER — .5 strict, integer line push → VOID", () => {
  // 2.5 line, total 3 → over wins, under loses (strict)
  assert.equal(grade("OVER_UNDER", 2.5, "over", { homeScore: 2, awayScore: 1 }), "WON");
  assert.equal(grade("OVER_UNDER", 2.5, "under", { homeScore: 2, awayScore: 1 }), "LOST");
  // 2.5 line, total 2 → under wins
  assert.equal(grade("OVER_UNDER", 2.5, "under", { homeScore: 1, awayScore: 1 }), "WON");
  // integer line 3, total exactly 3 → push/VOID for BOTH sides
  assert.equal(grade("OVER_UNDER", 3, "over", { homeScore: 2, awayScore: 1 }), "VOID");
  assert.equal(grade("OVER_UNDER", 3, "under", { homeScore: 2, awayScore: 1 }), "VOID");
  // integer line 3, total 4 → over wins
  assert.equal(grade("OVER_UNDER", 3, "over", { homeScore: 3, awayScore: 1 }), "WON");
});

test("GR-4: BTTS", () => {
  assert.equal(grade("BTTS", null, "yes", { homeScore: 1, awayScore: 2 }), "WON");
  assert.equal(grade("BTTS", null, "yes", { homeScore: 0, awayScore: 2 }), "LOST");
  assert.equal(grade("BTTS", null, "no", { homeScore: 3, awayScore: 0 }), "WON");
  assert.equal(grade("BTTS", null, "no", { homeScore: 1, awayScore: 1 }), "LOST");
});

test("GR-5: unsupported type or role throws UngradeableError (one path)", () => {
  assert.throws(() => grade("ASIAN_HANDICAP", -1, "home", { homeScore: 1, awayScore: 0 }), UngradeableError);
  assert.throws(() => grade("ONE_X_TWO", null, "nonsense", { homeScore: 1, awayScore: 0 }), UngradeableError);
  assert.throws(() => grade("OVER_UNDER", null, "over", { homeScore: 1, awayScore: 0 }), UngradeableError);
});
