/* ─────────────────────────────────────────────
   @repo/api-client — barrel export

   ONE API surface for web + mobile. The transport is
   the only place FE code touches raw HTTP; the query
   layer wraps it in TanStack hooks + typed fetchers,
   Zod-parsed at the boundary with @repo/shared schemas.

   NOTE: .js extensions on relative imports are required
   for NodeNext module resolution (tsc-built to dist).
   ───────────────────────────────────────────── */

// ── Transport ──
export { createApiClient } from "./transport/client.js";
export {
  ApiClientError,
  ApiNetworkError,
  isNetworkError,
  isAbortError,
  KILL_SWITCH_CODES,
  isKillSwitchError,
  isAppUpgradeRequiredError,
  appUpgradeDetails,
  isOtpRequiredError,
  otpExpiresIn,
  isKycRequiredError,
  STEP_UP_CODES,
  parseErrorEnvelope,
} from "./transport/errors.js";
export type { KillSwitchCode } from "./transport/errors.js";
export type { ApiClient, ApiClientConfig, HttpMethod, RequestOptions } from "./transport/config.js";

// ── Query layer ──
export { queryKeys, BONUS_GRANT_QUERY_KEY } from "./queries/keys.js";
export {
  fetchWalletBalance,
  useWalletBalance,
  fetchWalletTransactions,
  useWalletTransactions,
} from "./queries/wallet.js";
export {
  initiateDeposit,
  useInitiateDeposit,
  fetchDepositStatus,
  useDepositStatus,
} from "./queries/deposit.js";
export type { DepositStatusOptions } from "./queries/deposit.js";
export {
  requestWithdrawal,
  useRequestWithdrawal,
  fetchWithdrawalStatus,
  useWithdrawalStatus,
} from "./queries/withdrawal.js";
export type { WithdrawalStatusOptions } from "./queries/withdrawal.js";
export { fetchBonusGrant, useBonusGrant } from "./queries/bonus.js";
export { fetchSession, useSession } from "./queries/session.js";
export { fetchSportsCatalog, useSportsCatalog } from "./queries/catalog.js";
export {
  placeBet,
  usePlaceBet,
  PlacementError,
  mapPlacementRejection,
  GENERIC_REJECTION,
} from "./queries/bets.js";
export type { RejectionFallback } from "./queries/bets.js";
export { fetchSportOdds, useSportOdds } from "./queries/odds.js";
export {
  fetchPlayerBets,
  usePlayerBets,
  fetchBetDetail,
  useBetDetail,
} from "./queries/bet-history.js";
export type { PlayerBetsParams } from "./queries/bet-history.js";
export { fetchProfile, useProfile } from "./queries/profile.js";
