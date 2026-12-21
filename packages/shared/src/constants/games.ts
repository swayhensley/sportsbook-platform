/* ─────────────────────────────────────────────
   Sportsbook Platform — Game Category Constants
   ───────────────────────────────────────────── */

import type { CasinoGameType } from "../types/games.js";

export const GAME_CATEGORIES: Array<{
  type: CasinoGameType;
  label: string;
  icon: string;
  slug: string;
}> = [
  { type: "CRASH", label: "Crash Games", icon: "💥", slug: "crash" },
  { type: "SLOT", label: "Slots", icon: "🎰", slug: "slots" },
  { type: "LIVE", label: "Live Casino", icon: "🎲", slug: "live-casino" },
  { type: "TABLE", label: "Table Games", icon: "🃏", slug: "table-games" },
  { type: "VIRTUAL", label: "Virtuals", icon: "🏇", slug: "virtuals" },
];

export const GAME_CATEGORY_MAP: Record<CasinoGameType, string> = {
  CRASH: "Crash Games",
  SLOT: "Slots",
  LIVE: "Live Casino",
  TABLE: "Table Games",
  VIRTUAL: "Virtuals",
};

/** Known provider slugs for filtering */
export const PROVIDER_SLUGS = {
  SPRIBE: "spribe",
  PRAGMATIC: "pragmatic-play",
  EVOLUTION: "evolution",
  GOLDEN_RACE: "golden-race",
  KIRON: "kiron",
  SMARTSOFT: "smartsoft",
} as const;
