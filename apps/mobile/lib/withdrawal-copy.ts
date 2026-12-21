/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — withdrawal copy (en/sw)

   Same shape as lib/deposit-copy. The PAUSED and UPGRADE messages reuse the
   SHARED constants (@repo/shared) so the mobile banner reads verbatim what the
   server and web use — one source of truth, no drift.

   Tone note (RUNBOOK §3): withdrawals stay paused while deposits go live, so
   `pausedBody` is the FIRST money-state many cohort users will meet. It has to
   read as deliberate policy with their money safe — never as breakage.
   ───────────────────────────────────────────── */

import {
  PAYMENTS_PAUSED_COPY,
  PLATFORM_FLAG_WITHDRAWALS,
  APP_UPGRADE_REQUIRED_MESSAGE,
} from "@repo/shared";
import type { Locale } from "./auth-errors";

export { DEFAULT_LOCALE } from "./auth-errors";
export type { Locale } from "./auth-errors";

// Canonical en text is the SHARED constant (identical to the web banner); sw
// mirrors the deposit translation's phrasing for parity.
const PAUSED_EN = PAYMENTS_PAUSED_COPY[PLATFORM_FLAG_WITHDRAWALS].message;
const PAUSED_SW =
  "Uondoaji hauwezekani kwa muda. Pesa zako ziko salama — tafadhali jaribu tena hivi punde.";

export interface WithdrawalCopy {
  // Entry point (wallet screen)
  withdrawCta: string;
  // Withdrawal screen — chrome
  withdrawTitle: string;
  withdrawSubtitle: string;
  // Form
  amountLabel: string;
  amountPlaceholder: string;
  destinationLabel: string;
  destinationHint: string;
  submit: string;
  submitting: string;
  amountError: string;
  genericError: string;
  // Step-up re-auth (401 OTP_REQUIRED — the SERVER decides when)
  otpTitle: string;
  otpBody: (phone: string) => string;
  otpExpiresIn: (seconds: number) => string;
  otpSubmit: string;
  otpResend: string;
  otpError: string;
  // Lifecycle
  pendingTitle: string;
  pendingBody: string;
  countdownLabel: string;
  completedTitle: string;
  completedBody: (amount: string) => string;
  failedTitle: string;
  failedBody: string;
  timeoutTitle: string;
  timeoutBody: string;
  checkStatus: string;
  done: string;
  tryAgain: string;
  // Designed gates
  pausedTitle: string;
  pausedBody: string;
  kycGateTitle: string;
  upgradeTitle: string;
  upgradeBody: string;
  upgradeCta: string;
}

const EN: WithdrawalCopy = {
  withdrawCta: "Withdraw",
  withdrawTitle: "Withdraw",
  withdrawSubtitle: "Sent to your M-Pesa",
  amountLabel: "Amount (KES)",
  amountPlaceholder: "Min 100 — Max 150,000",
  destinationLabel: "Payout number",
  destinationHint: "Withdrawals go to your registered M-Pesa number.",
  submit: "Withdraw now",
  submitting: "Sending request…",
  amountError: "Amount must be between KES 100 and KES 150,000.",
  genericError: "Something went wrong. Please try again.",
  otpTitle: "Confirm it's you",
  otpBody: (phone) => `Enter the 6-digit code we sent to ${phone} to approve this withdrawal.`,
  otpExpiresIn: (seconds) => `Code expires in ${seconds}s`,
  otpSubmit: "Approve withdrawal",
  otpResend: "Send a new code",
  otpError: "That code wasn't accepted. Check it and try again.",
  // No PIN prompt: B2C pushes the money out — the user does nothing but wait.
  pendingTitle: "Sending your money",
  pendingBody: "Your withdrawal is on its way to M-Pesa. There's no PIN prompt — you don't need to do anything.",
  countdownLabel: "Waiting for M-Pesa",
  completedTitle: "Withdrawal sent",
  completedBody: (amount) => `${amount} is on its way to your M-Pesa.`,
  failedTitle: "Withdrawal unsuccessful",
  failedBody: "The withdrawal didn't go through and the amount has been returned to your wallet.",
  timeoutTitle: "Still confirming",
  timeoutBody:
    "Still confirming with M-Pesa — check your wallet balance or tap below for the latest status.",
  checkStatus: "Check status",
  done: "Done",
  tryAgain: "Try again",
  pausedTitle: "Withdrawals temporarily paused",
  pausedBody: PAUSED_EN,
  kycGateTitle: "Verification required",
  upgradeTitle: "Update required",
  upgradeBody: APP_UPGRADE_REQUIRED_MESSAGE,
  upgradeCta: "Download the latest version",
};

const SW: WithdrawalCopy = {
  withdrawCta: "Toa Pesa",
  withdrawTitle: "Toa Pesa",
  withdrawSubtitle: "Inatumwa kwa M-Pesa yako",
  amountLabel: "Kiasi (KES)",
  amountPlaceholder: "Chini 100 — Juu 150,000",
  destinationLabel: "Nambari ya malipo",
  destinationHint: "Pesa hutumwa kwa nambari yako ya M-Pesa iliyosajiliwa.",
  submit: "Toa sasa",
  submitting: "Inatuma ombi…",
  amountError: "Kiasi lazima kiwe kati ya KES 100 na KES 150,000.",
  genericError: "Hitilafu imetokea. Tafadhali jaribu tena.",
  otpTitle: "Thibitisha ni wewe",
  otpBody: (phone) => `Weka msimbo wa tarakimu 6 tuliotuma kwa ${phone} ili kuidhinisha uondoaji huu.`,
  otpExpiresIn: (seconds) => `Msimbo utaisha baada ya ${seconds}s`,
  otpSubmit: "Idhinisha uondoaji",
  otpResend: "Tuma msimbo mpya",
  otpError: "Msimbo haukukubaliwa. Uangalie na ujaribu tena.",
  pendingTitle: "Tunatuma pesa zako",
  pendingBody: "Uondoaji wako unaelekea M-Pesa. Hakuna ombi la PIN — huhitaji kufanya chochote.",
  countdownLabel: "Inasubiri M-Pesa",
  completedTitle: "Uondoaji umetumwa",
  completedBody: (amount) => `${amount} inaelekea kwa M-Pesa yako.`,
  failedTitle: "Uondoaji haukufanikiwa",
  failedBody: "Uondoaji haukufanikiwa na kiasi kimerudishwa kwenye pochi yako.",
  timeoutTitle: "Bado tunathibitisha",
  timeoutBody:
    "Bado tunathibitisha na M-Pesa — angalia salio la pochi yako au gusa hapa chini kwa hali ya hivi punde.",
  checkStatus: "Angalia hali",
  done: "Kamilisha",
  tryAgain: "Jaribu tena",
  pausedTitle: "Uondoaji umesimamishwa kwa muda",
  pausedBody: PAUSED_SW,
  kycGateTitle: "Uthibitishaji unahitajika",
  upgradeTitle: "Sasisho linahitajika",
  upgradeBody: APP_UPGRADE_REQUIRED_MESSAGE,
  upgradeCta: "Pakua toleo jipya",
};

const CATALOG: Record<Locale, WithdrawalCopy> = { en: EN, sw: SW };

export function withdrawalCopy(locale: Locale = "en"): WithdrawalCopy {
  return CATALOG[locale];
}
