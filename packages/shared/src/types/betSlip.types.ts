/* ─────────────────────────────────────────────
   Sportsbook Platform — Bet Slip UI Types (frontend store)
   ───────────────────────────────────────────── */

/** UI-level bet type (mirrors the slip tabs; distinct from API BetType) */
export type SlipBetType = "single" | "acca" | "multiples";

/** A single selection held in the frontend bet slip store. */
export interface Selection {
  selectionId: string;   // unique outcome ID from the odds feed
  eventId: string;       // parent event — used to replace same-event selections
  odds: number;          // decimal odds as number for computation
  addedAt: number;       // Date.now() timestamp — used for 6h stale check
  // Display metadata persisted so the slip renders correctly after a page refresh
  homeTeam: string;
  awayTeam: string;
  league: string;
  market: string;        // e.g. "home" | "draw" | "away"
  marketName: string;
  isLive: boolean;
}
