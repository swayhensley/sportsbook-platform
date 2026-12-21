/* ─────────────────────────────────────────────
   Sportsbook Platform — Casino & Game Types
   ───────────────────────────────────────────── */

export type CasinoGameType =
  | "SLOT"
  | "CRASH"
  | "TABLE"
  | "LIVE"
  | "VIRTUAL";

export type CasinoGameItem = {
  id: string;
  name: string;
  slug: string;
  type: CasinoGameType;
  isActive: boolean;
  thumbnailUrl: string | null;
  providerName: string;
  providerSlug: string;
};

export type GameCategory = {
  type: CasinoGameType;
  label: string;
  icon: string;
  count: number;
};

export type GameProvider = {
  id: string;
  name: string;
  slug: string;
  gameCount: number;
};

export type GameLaunchResponse = {
  launchUrl: string;
  sessionId: string;
};
