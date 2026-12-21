/* ─────────────────────────────────────────────
   Sportsbook Platform — Bonus FE boundary schemas (re-export)

   These boundary schemas now live in @repo/shared
   (CLAUDE.md §4: all Zod schemas live in the shared
   package) and are consumed by @repo/api-client at the
   fetch boundary. This module re-exports them so the
   existing web imports ("@/lib/schemas/bonus") keep
   working unchanged.
   ───────────────────────────────────────────── */

export {
  walletBalanceSchema,
  bonusGrantStatusSchema,
  bonusGrantSummarySchema,
  bonusStakeExceedsDetailsSchema,
  bonusMinOddsDetailsSchema,
  insufficientFundsDetailsSchema,
} from "@repo/shared";
export type { WalletBalanceParsed, BonusGrantSummaryParsed } from "@repo/shared";
