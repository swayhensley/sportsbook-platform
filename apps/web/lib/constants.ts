/* ─────────────────────────────────────────────
   Sportsbook Platform — Route Constants & App Config
   ───────────────────────────────────────────── */

/**
 * Cashout is disabled for launch (single-entry ledger + placeholder pricing on
 * the API). Keep the UI gated off until the pricing + double-entry PR lands.
 * Mirrors the server CASHOUT_ENABLED flag, which also returns CASHOUT_DISABLED.
 */
export const CASHOUT_ENABLED = false;

/** Player-facing routes */
export const ROUTES = {
  HOME: "/",
  SPORTS: "/sports",
  SPORT_DETAIL: (slug: string) => `/sports?sport=${slug}`,
  CASINO: "/casino",
  GAME: (slug: string) => `/casino/${slug}`,
  VIRTUALS: "/virtuals",
  LIVE: "/live",
  PROMOTIONS: "/promotions",
  LOGIN: "/auth/login",
  REGISTER: "/auth/register",
  REGISTER_CONFIRMED: "/auth/register/confirmed",
  FORGOT_PASSWORD: "/auth/forgot-password",

  ACCOUNT: "/account",
  WALLET: "/account/wallet",
  BET_HISTORY: "/account/bets",
  SETTINGS: "/account/settings",
  GIFTS: "/account/gifts",
  SOCIAL: "/account/social",
  SUPPORT: "/account/support",
  NOTIFICATIONS: "/account/notifications",
  RATE: "/account/rate",
  HOW_TO_PLAY: "/account/how-to-play",
  REPORT_BUG: "/account/report-bug",
} as const;

/** Admin routes */
export const ADMIN_ROUTES = {
  LOGIN: "/admin/login",
  DASHBOARD: "/admin",
  USERS: "/admin/users",
  USER_DETAIL: (id: string) => `/admin/users/${id}`,
  WALLETS: "/admin/wallets",
  LEDGER: "/admin/ledger",
  DEPOSITS: "/admin/deposits",
  WITHDRAWALS: "/admin/withdrawals",
  BETS: "/admin/bets",
  GAMES: "/admin/games",
  PROVIDERS: "/admin/providers",
  WEBHOOKS: "/admin/webhooks",
  DLQ: "/admin/dlq",
  SETTLEMENT: "/admin/settlement",
  RECONCILIATION: "/admin/reconciliation",
  RISK: "/admin/risk",
  KYC: "/admin/kyc",
  RESPONSIBLE: "/admin/responsible",
  AUDIT: "/admin/audit",
  REPORTS: "/admin/reports",
  SETTINGS: "/admin/settings",
} as const;

/** API route prefixes */
export const API_ROUTES = {
  AUTH: "/auth",
  USERS: "/users",
  WALLETS: "/wallets",
  PAYMENTS: "/payments",
  SPORTS: "/sports",
  EVENTS: "/events",
  BETS: "/bets",
  GAMES: "/games",
  ADMIN: "/admin",
  WEBHOOKS: "/webhooks",
} as const;

/** Sidebar navigation items */
export const SIDEBAR_NAV = {
  casino: [
    { label: "Popular", icon: "🔥", href: ROUTES.CASINO },
    { label: "Crash Games", icon: "💥", href: `${ROUTES.CASINO}?type=CRASH` },
    { label: "Live Casino", icon: "🎲", href: `${ROUTES.CASINO}?type=LIVE` },
    { label: "Game Shows", icon: "🎭", href: `${ROUTES.CASINO}?type=LIVE` },
    { label: "Slots", icon: "🎰", href: `${ROUTES.CASINO}?type=SLOT` },
    { label: "Providers", icon: "⭐", href: `${ROUTES.CASINO}?view=providers` },
  ],
  virtuals: [
    { label: "Virtual Soccer", icon: "⚽", href: `${ROUTES.VIRTUALS}?type=soccer` },
    { label: "Virtual Horses", icon: "🏇", href: `${ROUTES.VIRTUALS}?type=horses` },
  ],
  footer: [
    { label: "Live Support", icon: "📞", href: "#support" },
    { label: "Refer & Earn", icon: "🔗", href: "/refer" },
    { label: "Terms & Conditions", icon: "📋", href: "/terms" },
    { label: "Responsible Gaming", icon: "🛡️", href: "/responsible-gaming" },
    { label: "Privacy Policy", icon: "🔒", href: "/privacy" },
  ],
} as const;
