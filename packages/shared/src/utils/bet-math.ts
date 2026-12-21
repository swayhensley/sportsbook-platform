/* ─────────────────────────────────────────────
   Sportsbook Platform — bet-slip DISPLAY math (shared)

   Pure display helpers for the pre-placement slip, extracted so BOTH clients
   render the same figures without re-implementing betting math per app
   (CLAUDE.md §6 keeps real money math server-side — these are display-only
   previews; the server's placement response is always canonical).

   Verbatim mirror of the web slip store's selectors
   (apps/web/store/betSlip.store.ts) so web and mobile agree to the shilling.
   ───────────────────────────────────────────── */

/** Minimal shape these helpers need — just the decimal odds of each selection. */
export interface OddsBearingSelection {
  odds: number;
}

/** UI slip mode. Mirrors the shared SlipBetType ("single" is one bet). */
export type SlipReturnMode = "single" | "multi";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Accumulator odds = product of every selection's decimal odds. */
export function accaOdds(selections: readonly OddsBearingSelection[]): number {
  return selections.reduce((acc, s) => acc * s.odds, 1);
}

/**
 * Potential return preview. `single` uses the first selection's odds; `multi`
 * uses the accumulator odds. Returns 0 for an empty slip or no stake — never a
 * money commitment, just a display figure.
 */
export function potentialReturn(
  selections: readonly OddsBearingSelection[],
  stake: number | null,
  mode: SlipReturnMode
): number {
  if (stake === null || selections.length === 0) return 0;
  if (mode === "single") return round2(stake * (selections[0]?.odds ?? 1));
  return round2(stake * accaOdds(selections));
}
