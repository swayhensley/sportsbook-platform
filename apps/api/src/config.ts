import crypto from "node:crypto";
import { ConfigurationError } from "@repo/shared";

export type PaymentProvider = "playmoney" | "mpesa";

type AppConfig = {
  databaseUrl: string;
  redisUrl?: string;
  port: number;
  host: string;
  corsAllowedOrigins: string[];
  nodeEnv: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  // Auth cookies (httpOnly session cookies — see lib/cookies.ts)
  cookieSecure: boolean;
  cookieSameSite: "lax" | "strict" | "none";
  cookieDomain?: string;
  // Odds Engine
  marginTier1: number;
  marginTier2: number;
  marginTier3: number;
  marginLive: number;
  marginSpecials: number;
  sharpSource: string;
  // Risk Engine
  maxStakeDefault: number;
  maxStakeNewUser: number;
  maxEventExposure: number;
  riskThresholdAutoAccept: number;
  riskThresholdReduce: number;
  riskThresholdFlag: number;
  riskThresholdReject: number;
  // Payments: "playmoney" (default, no real money, no provider account) or "mpesa"
  paymentProvider: PaymentProvider;
  // M-Pesa / Daraja STK (deposit)
  darajaBaseUrl: string;
  mpesaCallbackUrl: string;
  // M-Pesa / Daraja B2C (withdrawal)
  mpesaB2cResultUrl: string;
  mpesaB2cTimeoutUrl: string;
  // Withdrawal re-auth: OTP step-up required above this amount (CLAUDE.md §5)
  withdrawalReauthThreshold: number;
  // Registration eligibility: minimum age (years) required to open an account.
  // Kenya's legal gambling age is 18 (BCLB); configurable, never hardcoded.
  registrationMinAgeYears: number;
  // Cashout is disabled for launch (single-entry ledger + placeholder pricing).
  // Flip CASHOUT_ENABLED=true only once the pricing + double-entry build lands.
  cashoutEnabled: boolean;
  // Webhook shared secrets (required in every runtime — fail-closed)
  darajaWebhookSecret: string;
  darajaB2cWebhookSecret: string;
  resultWebhookSecret: string;

  withdrawalOtpThreshold: number;
  bypassRegistrationOtp: boolean;
  bypassWithdrawalOtp: boolean;
  // Rate limiting (per-route, Redis-backed — CLAUDE.md §5)
  rateLimitLoginMax: number;
  rateLimitLoginWindowSecs: number;
  rateLimitRegisterMax: number;
  rateLimitRegisterWindowSecs: number;
  rateLimitOtpMax: number;
  rateLimitOtpWindowSecs: number;
  rateLimitPaymentMax: number;
  rateLimitPaymentWindowSecs: number;
  // Security headers (@fastify/helmet — CLAUDE.md §5)
  helmetHstsMaxAgeSecs: number;
  // Registration bonus (ADR-0006). Amount + wagering policy are config, never
  // hardcoded; the policy is SNAPSHOTTED onto each grant at creation so tuning
  // these later never mutates a live grant.
  registrationBonusAmount: number;
  bonusWageringMultiplier: number;
  bonusMinOdds: number;
  bonusExpiryDays: number;
  bonusExpirySweepIntervalMs: number;
  // Daily ledger-conservation reconciliation (Phase D lite).
  reconciliationIntervalMs: number;
  reconciliationAlertPhone: string | undefined;
  // Payment kill switches — boot defaults; the live value comes from PlatformFlag.
  depositsEnabledDefault: boolean;
  withdrawalsEnabledDefault: boolean;
  // Where a below-floor mobile client is told to get the current APK (ADR-0008 M2).
  appDownloadUrl: string;
};

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new ConfigurationError(name);
  }
  return value;
}

function optionalUrl(name: string): string | undefined {
  const value = process.env[name];

  if (!value) {
    return undefined;
  }

  try {
    new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }

  return value;
}

function requiredUrl(name: string): string {
  const value = requireEnv(name);

  try {
    new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }

  return value;
}

function parsePort(value: string | undefined, name: string): number {
  const port = Number(value);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535`);
  }

  return port;
}

function getPort(): number {
  if (process.env.API_PORT) {
    return parsePort(process.env.API_PORT, "API_PORT");
  }

  if (process.env.PORT) {
    return parsePort(process.env.PORT, "PORT");
  }

  return 4000;
}

const nodeEnv = process.env.NODE_ENV ?? "development";

function parsePaymentProvider(value: string | undefined): PaymentProvider {
  const v = (value ?? "playmoney").trim().toLowerCase();
  if (v === "playmoney" || v === "mpesa") return v;
  throw new Error('PAYMENT_PROVIDER must be "playmoney" or "mpesa"');
}
const paymentProvider = parsePaymentProvider(process.env.PAYMENT_PROVIDER);
const usesMpesa = paymentProvider === "mpesa";

// In play-money mode the M-Pesa webhooks are never called by a real provider.
// If no secret is set, use a random one so those routes reject every caller.
function webhookSecret(name: string): string {
  if (usesMpesa) return requireEnv(name);
  return process.env[name] || crypto.randomBytes(32).toString("hex");
}
const redisUrl = optionalUrl("REDIS_URL");
const mpesaCallbackUrl = optionalUrl("MPESA_CALLBACK_URL");
const mpesaB2cResultUrl = optionalUrl("MPESA_B2C_RESULT_URL");
const mpesaB2cTimeoutUrl = optionalUrl("MPESA_B2C_TIMEOUT_URL");

if (nodeEnv === "production" && !redisUrl) {
  throw new Error("REDIS_URL is required in production");
}
if (nodeEnv === "production" && usesMpesa && !mpesaCallbackUrl) {
  throw new Error("MPESA_CALLBACK_URL is required in production");
}
if (nodeEnv === "production" && usesMpesa && !mpesaB2cResultUrl) {
  throw new Error("MPESA_B2C_RESULT_URL is required in production");
}
if (nodeEnv === "production" && usesMpesa && !mpesaB2cTimeoutUrl) {
  throw new Error("MPESA_B2C_TIMEOUT_URL is required in production");
}
export const config: AppConfig = {
  databaseUrl: requiredUrl("DATABASE_URL"),
  redisUrl,
  port: getPort(),
  host: process.env.API_HOST ?? "0.0.0.0",
  corsAllowedOrigins: (
    process.env.CORS_ALLOWED_ORIGINS ?? process.env.CORS_ORIGIN ?? "http://localhost:3000"
  )
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  nodeEnv,
  // Odds Engine
  marginTier1: Number(process.env.ODDS_MARGIN_TIER1 ?? "1.06"),
  marginTier2: Number(process.env.ODDS_MARGIN_TIER2 ?? "1.08"),
  marginTier3: Number(process.env.ODDS_MARGIN_TIER3 ?? "1.10"),
  marginLive: Number(process.env.ODDS_MARGIN_LIVE ?? "1.12"),
  marginSpecials: Number(process.env.ODDS_MARGIN_SPECIALS ?? "1.15"),
  sharpSource: process.env.ODDS_SHARP_SOURCE ?? "pinnacle",
  // Risk Engine
  maxStakeDefault: Number(process.env.RISK_MAX_STAKE_DEFAULT ?? "50000"),
  maxStakeNewUser: Number(process.env.RISK_MAX_STAKE_NEW_USER ?? "5000"),
  maxEventExposure: Number(process.env.RISK_MAX_EVENT_EXPOSURE ?? "500000"),
  riskThresholdAutoAccept: Number(process.env.RISK_AUTO_ACCEPT_THRESHOLD ?? "30"),
  riskThresholdReduce: Number(process.env.RISK_REDUCE_THRESHOLD ?? "60"),
  riskThresholdFlag: Number(process.env.RISK_FLAG_THRESHOLD ?? "80"),
  riskThresholdReject: Number(process.env.RISK_REJECT_THRESHOLD ?? "90"),
  // JWT
  jwtAccessSecret: requireEnv("JWT_ACCESS_SECRET"),
  jwtRefreshSecret: requireEnv("JWT_REFRESH_SECRET"),
  // Auth cookies. Defaults suit same-site dev (localhost) and same-registrable-domain
  // prod (e.g. app.sportsbook.example ↔ api.sportsbook.example). For a CROSS-site prod split set
  // COOKIE_SAMESITE=none (requires COOKIE_SECURE=true), and optionally COOKIE_DOMAIN.
  cookieSecure: (process.env.COOKIE_SECURE ?? (nodeEnv === "production" ? "true" : "false")) === "true",
  cookieSameSite: ((process.env.COOKIE_SAMESITE ?? "lax").toLowerCase() as "lax" | "strict" | "none"),
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  paymentProvider,
  // M-Pesa / Daraja STK (deposit)
  darajaBaseUrl: process.env.DARAJA_BASE_URL ?? "https://sandbox.safaricom.co.ke",
  mpesaCallbackUrl: mpesaCallbackUrl ?? "http://localhost:4000/api/v1/webhooks/mpesa",
  // M-Pesa / Daraja B2C (withdrawal)
  mpesaB2cResultUrl: mpesaB2cResultUrl ?? "http://localhost:4000/api/v1/webhooks/mpesa-b2c",
  mpesaB2cTimeoutUrl: mpesaB2cTimeoutUrl ?? "http://localhost:4000/api/v1/webhooks/mpesa-b2c",
  withdrawalReauthThreshold: Number(process.env.WITHDRAWAL_REAUTH_THRESHOLD ?? "5000"),
  // Legal gambling age (Kenya/BCLB = 18). Enforced server-side at registration.
  registrationMinAgeYears: Number(process.env.REGISTRATION_MIN_AGE_YEARS ?? "18"),
  // Cashout off by default — opt-in only.
  cashoutEnabled: process.env.CASHOUT_ENABLED === "true",
  // Webhook shared secrets
  darajaWebhookSecret: webhookSecret("DARAJA_WEBHOOK_SECRET"),
  darajaB2cWebhookSecret: webhookSecret("DARAJA_B2C_WEBHOOK_SECRET"),
  resultWebhookSecret: requireEnv("RESULT_WEBHOOK_SECRET"),

  withdrawalOtpThreshold: Number(process.env.WITHDRAWAL_OTP_THRESHOLD ?? "5000"),
  bypassRegistrationOtp: process.env.BYPASS_REGISTRATION_OTP === "true",
  bypassWithdrawalOtp: process.env.BYPASS_WITHDRAWAL_OTP === "true",
  // Rate limiting
  rateLimitLoginMax: Number(process.env.RATE_LIMIT_LOGIN_MAX ?? "5"),
  rateLimitLoginWindowSecs: Number(process.env.RATE_LIMIT_LOGIN_WINDOW_SECS ?? "60"),
  rateLimitRegisterMax: Number(process.env.RATE_LIMIT_REGISTER_MAX ?? "3"),
  rateLimitRegisterWindowSecs: Number(process.env.RATE_LIMIT_REGISTER_WINDOW_SECS ?? "60"),
  rateLimitOtpMax: Number(process.env.RATE_LIMIT_OTP_MAX ?? "3"),
  rateLimitOtpWindowSecs: Number(process.env.RATE_LIMIT_OTP_WINDOW_SECS ?? "60"),
  rateLimitPaymentMax: Number(process.env.RATE_LIMIT_PAYMENT_MAX ?? "3"),
  rateLimitPaymentWindowSecs: Number(process.env.RATE_LIMIT_PAYMENT_WINDOW_SECS ?? "60"),
  // Security headers
  helmetHstsMaxAgeSecs: Number(process.env.HELMET_HSTS_MAX_AGE_SECS ?? "31536000"),
  // Registration bonus (ADR-0006) — defaults 300 KES / 5× / 1.50 / 30d (signed off).
  registrationBonusAmount: Number(process.env.REGISTRATION_BONUS_AMOUNT ?? "300"),
  bonusWageringMultiplier: Number(process.env.BONUS_WAGERING_MULTIPLIER ?? "5"),
  bonusMinOdds: Number(process.env.BONUS_MIN_ODDS ?? "1.50"),
  bonusExpiryDays: Number(process.env.BONUS_EXPIRY_DAYS ?? "30"),
  // Expiry-sweep cadence — how often the repeatable job scans for overdue grants.
  // Default 10 min: the sweep is eventually-consistent (placement has its own
  // real-time expiresAt guard), so a few minutes' lag caps liability fine.
  bonusExpirySweepIntervalMs: Number(process.env.BONUS_EXPIRY_SWEEP_INTERVAL_MS ?? "600000"),
  // Ledger reconciliation cadence — default daily (86_400_000 ms). Off-peak by
  // deploy timing; a fixed-hour cron is a trivial swap if a wall-clock slot is
  // ever required. The optional owner phone receives an SMS on ok:false only.
  reconciliationIntervalMs: Number(process.env.RECONCILIATION_INTERVAL_MS ?? "86400000"),
  reconciliationAlertPhone: process.env.RECONCILIATION_ALERT_PHONE || undefined,
  // Payment kill switches — default ENABLED (absent env = normal operation). Only
  // the literal "false" disables at boot; a PlatformFlag row overrides live.
  depositsEnabledDefault: process.env.DEPOSITS_ENABLED !== "false",
  withdrawalsEnabledDefault: process.env.WITHDRAWALS_ENABLED !== "false",
  appDownloadUrl: process.env.APP_DOWNLOAD_URL ?? "https://sportsbook.example/app",
};
