/* ─────────────────────────────────────────────
   Sportsbook Platform — Bet Types
   ───────────────────────────────────────────── */

export type BetType = "SINGLE" | "MULTI" | "SYSTEM";

export type BetStatus =
  | "PENDING"
  | "ACCEPTED"
  | "REJECTED"
  | "OPEN"
  | "WON"
  | "LOST"
  | "VOID"
  | "CASHED_OUT"
  | "SETTLED";

export type BetLegStatus = "OPEN" | "WON" | "LOST" | "VOID";

/** Frontend bet slip selection (before placement) */
export type BetSlipSelection = {
  selectionId: string;
  selectionName: string;
  marketName: string;
  eventName: string;
  eventId: string;
  odds: string;
  sportSlug: string;
};

/** Bet placement request to API */
export type PlaceBetRequest = {
  type: BetType;
  stakeAmount: string; // Decimal string
  selections: Array<{
    selectionId: string;
    acceptedOdds: string;
  }>;
  idempotencyKey: string;
};

/** Bet placement response from API */
export type PlaceBetResponse = {
  betSlipId: string;
  status: BetStatus;
  stakeAmount: string;
  totalOdds: string;
  potentialPayout: string;
  acceptedAt: string;
};

/** Bet slip from history */
export type BetSlipItem = {
  id: string;
  type: BetType;
  status: BetStatus;
  stakeAmount: string;
  totalOdds: string;
  potentialPayout: string;
  settledPayout: string | null;
  currency: string;
  legs: BetLegItem[];
  acceptedAt: string | null;
  settledAt: string | null;
  createdAt: string;
  metadata?: {
    exciseTax: string;
    effectiveStake: string;
    grossPayout: string;
    netWinnings: string;
    wht: string;
    oddsChangeAcceptance?: string;
  };
};

export type BetLegItem = {
  id: string;
  status: BetLegStatus;
  odds: string;
  selectionName: string;
  marketName: string;
  eventName: string;
  result: string | null;
};
