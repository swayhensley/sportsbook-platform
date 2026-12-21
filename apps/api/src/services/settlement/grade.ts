/* ─────────────────────────────────────────────
   Sportsbook Platform — Settlement grading dispatch (B3a)

   THE single grading authority. Given a market type, its line, a selection's
   normalised role token, and the final score, decide the leg outcome
   (WON / LOSE / VOID). Pure — no I/O. Settlement reads the score from
   MatchResult and routes EVERY market type (1X2 included) through grade();
   there is no second grading path.
   ───────────────────────────────────────────── */

import type { MarketType, SelectionRole } from "@repo/shared";

export type GradeOutcome = "WON" | "LOST" | "VOID";

/** The final score a market is graded against. */
export interface MatchScore {
  homeScore: number;
  awayScore: number;
}

/** Thrown when a leg cannot be graded (unsupported type/role). Caller VOIDs. */
export class UngradeableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UngradeableError";
  }
}

function win(condition: boolean): GradeOutcome {
  return condition ? "WON" : "LOST";
}

// ── 1X2 (Match Winner) ────────────────────────────────────────────────────────
function gradeOneXTwo(role: string, s: MatchScore): GradeOutcome {
  switch (role) {
    case "home": return win(s.homeScore > s.awayScore);
    case "away": return win(s.awayScore > s.homeScore);
    case "draw": return win(s.homeScore === s.awayScore);
    default: throw new UngradeableError(`ONE_X_TWO: unknown role "${role}"`);
  }
}

// ── Double Chance ───────────────────────────────────────────────────────────────
function gradeDoubleChance(role: string, s: MatchScore): GradeOutcome {
  switch (role) {
    case "home_or_draw": return win(s.homeScore >= s.awayScore);
    case "draw_or_away": return win(s.awayScore >= s.homeScore);
    case "home_or_away": return win(s.homeScore !== s.awayScore);
    default: throw new UngradeableError(`DOUBLE_CHANCE: unknown role "${role}"`);
  }
}

// ── Over / Under ──────────────────────────────────────────────────────────────
// .5 lines → strict win/lose; an integer line landing exactly on the total is a
// push → VOID/refund.
function gradeOverUnder(role: string, line: number | null, s: MatchScore): GradeOutcome {
  if (line === null) throw new UngradeableError("OVER_UNDER: missing line");
  const total = s.homeScore + s.awayScore;
  if (total === line) return "VOID"; // push (only reachable on integer lines)
  switch (role) {
    case "over": return win(total > line);
    case "under": return win(total < line);
    default: throw new UngradeableError(`OVER_UNDER: unknown role "${role}"`);
  }
}

// ── Both Teams To Score ─────────────────────────────────────────────────────────
function gradeBtts(role: string, s: MatchScore): GradeOutcome {
  const bothScored = s.homeScore > 0 && s.awayScore > 0;
  switch (role) {
    case "yes": return win(bothScored);
    case "no": return win(!bothScored);
    default: throw new UngradeableError(`BTTS: unknown role "${role}"`);
  }
}

/**
 * Grade one selection. The ONLY place outcomes are derived from a result —
 * 1X2 is folded in here alongside DC / O/U / BTTS.
 */
export function grade(
  marketType: MarketType,
  line: number | null,
  role: SelectionRole | string,
  score: MatchScore
): GradeOutcome {
  switch (marketType) {
    case "ONE_X_TWO": return gradeOneXTwo(role, score);
    case "DOUBLE_CHANCE": return gradeDoubleChance(role, score);
    case "OVER_UNDER": return gradeOverUnder(role, line, score);
    case "BTTS": return gradeBtts(role, score);
    default:
      throw new UngradeableError(`market type "${marketType}" is not gradeable`);
  }
}
