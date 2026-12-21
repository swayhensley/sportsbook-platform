/* ─────────────────────────────────────────────
   Sportsbook Platform — Sports Catalog Types
   ───────────────────────────────────────────── */

export type SportItem = {
  id: string;
  name: string;
  slug: string;
  displayOrder: number;
  isActive: boolean;
  eventCount?: number;
  icon?: string;
};

export type CompetitionItem = {
  id: string;
  name: string;
  countryCode: string | null;
  sportId: string;
  eventCount?: number;
};

export type EventStatus =
  | "SCHEDULED"
  | "LIVE"
  | "SUSPENDED"
  | "SETTLED"
  | "CANCELLED";

export type SportEventItem = {
  id: string;
  name: string;
  homeName: string | null;
  awayName: string | null;
  startsAt: string;
  status: EventStatus;
  sport: { id: string; name: string; slug: string };
  competition: { id: string; name: string; countryCode: string | null } | null;
  marketCount?: number;
  /** Primary market (Match Winner) odds for quick display */
  primaryMarket?: MarketItem | null;
};

export type MarketStatus = "OPEN" | "SUSPENDED" | "SETTLED" | "VOID";

export type MarketItem = {
  id: string;
  name: string;
  status: MarketStatus;
  isLive: boolean;
  selections: SelectionItem[];
};

export type SelectionStatus =
  | "ACTIVE"
  | "SUSPENDED"
  | "WON"
  | "LOST"
  | "VOID";

export type SelectionItem = {
  id: string;
  name: string;
  status: SelectionStatus;
  currentOdds: string | null; // Decimal string
};
