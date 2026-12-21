/* ─────────────────────────────────────────────
   @repo/shared — Barrel Export
   
   NOTE: .js extensions are required for NodeNext
   module resolution (used by apps/api). Next.js
   webpack handles .js→.ts resolution automatically.
   ───────────────────────────────────────────── */

// ── API Types ──
export type {
  ApiResponse,
  ApiErrorResponse,
  PaginatedResponse,
  PaginationParams,
} from "./types/api.js";

// ── Auth Types ──
export type {
  RegisterRequest,
  LoginRequest,
  AuthTokens,
  RefreshRequest,
  AuthUser,
  UserProfileSummary,
} from "./types/auth.js";

// ── User Types ──
export type {
  UserStatus,
  VerificationStatus,
  KycRecordStatus,
  UserProfileDetail,
  KycStatusResponse,
} from "./types/user.js";

// ── Wallet Types ──
export type {
  WalletBalance,
  LedgerEntryType,
  LedgerEntryStatus,
  LedgerEntryItem,
} from "./types/wallet.js";

// ── Bonus Read Models (ADR-0006) ──
export type { BonusGrantStatus, BonusGrantSummary } from "./types/bonus.js";

// ── Sports Types ──
export type {
  SportItem,
  CompetitionItem,
  EventStatus,
  SportEventItem,
  MarketStatus,
  MarketItem,
  SelectionStatus,
  SelectionItem,
} from "./types/sports.js";

// ── Odds Feed Types ──
export type {
  OddsApiSport,
  OddsApiOutcome,
  OddsApiMarket,
  OddsApiBookmaker,
  OddsApiEvent,
  OddsApiScore,
  OddsSport,
  OddsMatch,
  OddsResponse,
  OddsSportsResponse,
} from "./types/odds.js";

// ── Odds Provider Interface ──
export type {
  OddsProvider,
  ProviderEvent,
  ProviderBookmaker,
  ProviderMarket,
  ProviderOutcome,
  ProviderResult,
  ResultsProvider,
} from "./types/odds-provider.js";

// ── Match-Markets Domain Model (ADR-0002) ──
export type {
  MarketType,
  SelectionRole,
  MarketLine,
  MatchSelectionView,
  MatchMarketView,
  MatchMarketsView,
  ProviderEventMarkets,
  RichOddsProvider,
  MatchResultRecord,
  H2hSummary,
  StatsProvider,
} from "./types/match-markets.js";
export {
  MARKET_TYPE_MAP,
  marketTypeHasLine,
  SETTLEABLE_MARKET_TYPES,
  isSettleableMarketType,
} from "./types/match-markets.js";

// ── Match-Markets Boundary Contracts (ADR-0002) ──
export {
  providerOutcomeSchema,
  providerMarketSchema,
  normalisedMarketSchema,
} from "./schemas/match-markets.js";
export type {
  ValidatedProviderOutcome,
  ValidatedProviderMarket,
  NormalisedMarket,
} from "./schemas/match-markets.js";

// ── Bet Types ──
export type {
  BetType,
  BetStatus,
  BetLegStatus,
  BetSlipSelection,
  PlaceBetRequest,
  PlaceBetResponse,
  BetSlipItem,
  BetLegItem,
} from "./types/bets.js";

// ── Bet Slip UI Types ──
export type { SlipBetType, Selection } from "./types/betSlip.types.js";

// ── Bet-slip DISPLAY math (shared, so web + mobile agree) ──
export { accaOdds, potentialReturn } from "./utils/bet-math.js";
export type { OddsBearingSelection, SlipReturnMode } from "./utils/bet-math.js";

// ── Odds feed boundary schema ──
export { oddsMatchSchema } from "./schemas/odds-feed.schemas.js";
export type { OddsMatchParsed } from "./schemas/odds-feed.schemas.js";

// ── Game Types ──
export type {
  CasinoGameType,
  CasinoGameItem,
  GameCategory,
  GameProvider,
  GameLaunchResponse,
} from "./types/games.js";

// ── Payment Types ──
export type {
  PaymentType,
  PaymentStatus,
  DepositRequest,
  WithdrawRequest,
  PaymentStatusResponse,
} from "./types/payments.js";

// ── Errors ──
export {
  AppError,
  NotFoundError,
  UnauthorizedError,
  ForbiddenError,
  ValidationError,
  InsufficientFundsError,
  BetRejectedError,
  MarketSuspendedError,
  OddsChangedError,
  DuplicateBetError,
  OddsStaleError,
  RateLimitError,
  ProviderError,
  IdempotencyConflictError,
  SelfExclusionActiveError,
  AccountSuspendedError,
  ConfigurationError,
} from "./errors/index.js";

// ── Constants ──
export {
  SPORT_SLUGS,
  SPORT_ICONS,
  SPORT_DISPLAY_ORDER,
} from "./constants/sports.js";
export type { SportSlug } from "./constants/sports.js";

export {
  GAME_CATEGORIES,
  GAME_CATEGORY_MAP,
  PROVIDER_SLUGS,
} from "./constants/games.js";

export {
  ODDS_API_SPORTS,
  COVERED_SPORTS,
  PREFERRED_BOOKMAKERS,
  getOddsSportTitle,
  getOddsSportGroup,
} from "./constants/odds.js";
export type { OddsApiSportKey } from "./constants/odds.js";

export {
  BONUS_CAMPAIGN_REGISTRATION,
  USER_REGISTERED_JOB,
  KYC_VERIFIED_JOB,
  BONUS_EXPIRY_SWEEP_JOB,
} from "./constants/bonus.js";
export type { UserRegisteredJob, KycVerifiedJob } from "./constants/bonus.js";

export { LEDGER_RECONCILIATION_JOB } from "./constants/reconciliation.js";
export {
  PLATFORM_FLAG_DEPOSITS,
  PLATFORM_FLAG_WITHDRAWALS,
  PLATFORM_FLAG_KEYS,
  DEPOSITS_PAUSED_CODE,
  WITHDRAWALS_PAUSED_CODE,
  PAYMENTS_PAUSED_COPY,
} from "./constants/platform-flags.js";
export type { PlatformFlagKey } from "./constants/platform-flags.js";

// ── App-version floor (ADR-0008 M2) ──
export {
  APP_VERSION_HEADER,
  PLATFORM_CONFIG_MIN_APP_VERSION,
  APP_UPGRADE_REQUIRED_CODE,
  APP_UPGRADE_REQUIRED_MESSAGE,
} from "./constants/app-version.js";
export { parseSemver, isValidSemver, compareSemver, isBelowFloor } from "./utils/semver.js";
export type { SemVer } from "./utils/semver.js";
export { SetMinAppVersionSchema } from "./schemas/app-version.schemas.js";
export type { SetMinAppVersionInput } from "./schemas/app-version.schemas.js";

export {
  SetPlatformFlagSchema,
} from "./schemas/platform-flags.schemas.js";
export type {
  SetPlatformFlagInput,
  SetPlatformFlagParsed,
} from "./schemas/platform-flags.schemas.js";

// ── Legacy (keep for backward compat with health check) ──
export type HealthResponse = {
  status: "ok";
  service: "api";
  dependencies?: {
    database: "configured";
    redis: "configured" | "not_configured";
  };
  timestamp: string;
};

// ── Odds Engine Types & Schemas ──
export type {
  EventTier,
  MarginConfig,
  MarginConfigTable,
  OddsSource,
  CompiledOdds,
  CompiledMarket,
  CompiledEvent,
  OddsIngestionResult,
  CachedSelectionOdds,
} from "./types/odds-engine.js";

export {
  EventTierSchema,
  MarginConfigSchema,
  MarginConfigTableSchema,
  CompileOddsRequestSchema,
  GetOddsRequestSchema,
} from "./schemas/odds-engine.js";

// ── Risk Engine Types & Schemas ──
export type {
  RiskFactor,
  RiskDecision,
  RiskAssessment,
  RiskThresholds,
  RiskWeights,
  BettorRiskProfile,
  EventExposure,
  SelectionExposure,
  StakeLimit,
  RiskCheckRequest,
  RiskCheckResponse,
} from "./types/risk.js";

export {
  RiskThresholdsSchema,
  RiskWeightsSchema,
  RiskCheckRequestSchema,
  ExposureRequestSchema,
  BettorProfileRequestSchema,
} from "./schemas/risk.js";

// ── Auth Schemas ──
export {
  RegisterRequestSchema,
  LoginRequestSchema,
  RefreshRequestSchema,
  ForgotPasswordRequestSchema,
  ResetPasswordRequestSchema,
  verificationStatusSchema,
  userProfileSummarySchema,
  authUserSchema,
} from "./schemas/auth.js";
export type { AuthUserParsed } from "./schemas/auth.js";


// ── Bet Schemas ──
export { PlaceBetRequestSchema } from "./schemas/bets.js";
export type { PlaceBetRequestZod, PlaceBetRequestInput } from "./schemas/bets.js";
export { PlaceBetSchema, SelectionSchema, placeBetResponseSchema } from "./schemas/bet.schemas.js";
export type { PlaceBetPayload, PlaceBetParsed, PlaceBetResponseParsed } from "./schemas/bet.schemas.js";
export {
  betStatusSchema,
  betLegStatusSchema,
  betLegItemSchema,
  betSlipMetadataSchema,
  betSlipItemSchema,
} from "./schemas/bet.schemas.js";
export type { BetLegItemParsed, BetSlipItemParsed } from "./schemas/bet.schemas.js";

// ── Payment Schemas ──
export {
  DepositRequestSchema,
  WithdrawRequestSchema,
} from "./schemas/payments.js";

export { InitiateDepositSchema } from "./schemas/payment.schemas.js";
export type { InitiateDepositInput, InitiateDepositParsed } from "./schemas/payment.schemas.js";

export { RequestWithdrawalSchema } from "./schemas/withdrawal.schemas.js";
export type { RequestWithdrawalInput, RequestWithdrawalParsed } from "./schemas/withdrawal.schemas.js";
export {
  withdrawalRequestResponseSchema,
  withdrawalStatusSchema,
  withdrawalStatusResponseSchema,
} from "./schemas/withdrawal.schemas.js";
export type {
  WithdrawalRequestParsed,
  WithdrawalStatus,
  WithdrawalStatusParsed,
} from "./schemas/withdrawal.schemas.js";
export { KYC_REQUIRED_CODE, OTP_REQUIRED_CODE } from "./constants/withdrawal.js";

// ── Game Schemas ──
export {
  GameQuerySchema,
  GameLaunchRequestSchema,
} from "./schemas/games.js";

// ── Result / Settlement Schemas ──
export { SettleEventSchema, SelectionOutcomeSchema, SettleByResultSchema } from "./schemas/result.schemas.js";
export type { SettleEventInput, SelectionOutcomeInput, SettleByResultInput } from "./schemas/result.schemas.js";

// ── Wallet & Bonus boundary Schemas (FE→API read models) ──
export {
  walletBalanceSchema,
  bonusGrantStatusSchema,
  bonusGrantSummarySchema,
  bonusStakeExceedsDetailsSchema,
  bonusMinOddsDetailsSchema,
  insufficientFundsDetailsSchema,
  mpesaInitiateResponseSchema,
  depositStatusSchema,
  mpesaDepositStatusSchema,
  ledgerEntryItemSchema,
  appUpgradeRequiredDetailsSchema,
} from "./schemas/wallet.schemas.js";
export type {
  WalletBalanceParsed,
  BonusGrantSummaryParsed,
  MpesaInitiateParsed,
  DepositStatus,
  MpesaDepositStatusParsed,
  LedgerEntryItemParsed,
  AppUpgradeRequiredDetailsParsed,
} from "./schemas/wallet.schemas.js";



