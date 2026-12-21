/* ─────────────────────────────────────────────
   @repo/api-client — TanStack query keys

   Central, stable key factory shared by web + mobile.
   `bonusGrant` preserves the EXACT key the web app
   already used (["wallet","bonus-grant"]) so the
   migration does not bust any live cache. The rest
   are new (their data was previously fetched
   imperatively, so there is no prior key to preserve).
   ───────────────────────────────────────────── */

export const queryKeys = {
  walletBalance: () => ["wallet", "balance"] as const,
  walletTransactions: () => ["wallet", "transactions"] as const,
  // Unchanged from apps/web/hooks/useBonusGrant.ts — do not alter (cache parity).
  bonusGrant: () => ["wallet", "bonus-grant"] as const,
  // Deposit status poll — keyed by checkoutRequestId so concurrent/retried
  // deposits never share a cache entry.
  depositStatus: (checkoutRequestId: string) => ["payments", "deposit-status", checkoutRequestId] as const,
  withdrawalStatus: (withdrawalId: string) => ["payments", "withdrawal-status", withdrawalId] as const,
  session: () => ["auth", "session"] as const,
  // Account profile + KYC status — a live view of GET /auth/me, kept separate
  // from `session` (auth-gate bootstrap) so the Account screen can refresh it on
  // focus/pull without disturbing the session cache.
  profile: () => ["auth", "profile"] as const,
  sportsCatalog: () => ["catalog", "sports"] as const,
  // Odds feed per sport key (mirrors web's /odds/:sportKey source).
  sportOdds: (sportKey: string) => ["odds", "sport", sportKey] as const,
  // Bet history (My Bets). Keyed by the same page/limit/status the list query
  // sends so each page + filter is a distinct cache entry (mirrors web's
  // ["bets-history", tab, page] shape).
  betsHistory: (params: { page: number; limit: number; status?: string }) =>
    ["bets", "history", params.status ?? "all", params.page, params.limit] as const,
  betDetail: (betId: string) => ["bets", "detail", betId] as const,
} as const;

/** Back-compat alias for the web hook's exported constant. */
export const BONUS_GRANT_QUERY_KEY = queryKeys.bonusGrant();
