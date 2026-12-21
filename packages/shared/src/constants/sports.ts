/* ─────────────────────────────────────────────
   Sportsbook Platform — Sport Constants & Icon Mapping
   ───────────────────────────────────────────── */

export const SPORT_SLUGS = {
  SOCCER: "soccer",
  BASKETBALL: "basketball",
  TENNIS: "tennis",
  CRICKET: "cricket",
  RUGBY: "rugby",
  VOLLEYBALL: "volleyball",
  ICE_HOCKEY: "ice-hockey",
  HANDBALL: "handball",
  TABLE_TENNIS: "table-tennis",
  BASEBALL: "baseball",
  BOXING: "boxing",
  MMA: "mma",
  DARTS: "darts",
  ESPORTS: "esports",
  AMERICAN_FOOTBALL: "american-football",
  FUTSAL: "futsal",
} as const;

export type SportSlug = (typeof SPORT_SLUGS)[keyof typeof SPORT_SLUGS];

/** Icon name mapping for each sport (used in sidebar + nav) */
export const SPORT_ICONS: Record<SportSlug, string> = {
  soccer: "⚽",
  basketball: "🏀",
  tennis: "🎾",
  cricket: "🏏",
  rugby: "🏉",
  volleyball: "🏐",
  "ice-hockey": "🏒",
  handball: "🤾",
  "table-tennis": "🏓",
  baseball: "⚾",
  boxing: "🥊",
  mma: "🥋",
  darts: "🎯",
  esports: "🎮",
  "american-football": "🏈",
  futsal: "⚽",
};

/** Default display order for sidebar sports list */
export const SPORT_DISPLAY_ORDER: SportSlug[] = [
  "soccer",
  "basketball",
  "tennis",
  "cricket",
  "rugby",
  "volleyball",
  "ice-hockey",
  "handball",
  "table-tennis",
  "baseball",
  "boxing",
  "mma",
  "darts",
  "esports",
  "american-football",
  "futsal",
];
