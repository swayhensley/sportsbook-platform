/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — wallet + deposit copy (en/sw)

   Same shape as lib/auth-errors: en is default, sw is maintained for the
   language toggle that lands later (CLAUDE.md §7). The PAUSED and UPGRADE
   messages reuse the SHARED constants (@repo/shared) so the mobile banner reads
   verbatim what the server/web use — one source of truth, no drift. The sw
   paused string mirrors apps/web's deposit page for parity.
   ───────────────────────────────────────────── */

import { PAYMENTS_PAUSED_COPY, PLATFORM_FLAG_DEPOSITS, APP_UPGRADE_REQUIRED_MESSAGE } from "@repo/shared";
import type { Locale } from "./auth-errors";

export { DEFAULT_LOCALE } from "./auth-errors";
export type { Locale } from "./auth-errors";

// The reassuring "your funds are safe" copy — canonical en text is the SHARED
// constant (identical to the web banner); sw mirrors apps/web's translation.
const PAUSED_EN = PAYMENTS_PAUSED_COPY[PLATFORM_FLAG_DEPOSITS].message;
const PAUSED_SW = "Amana hazipatikani kwa muda. Pesa zako ziko salama — tafadhali jaribu tena hivi punde.";

export interface DepositCopy {
  // Wallet screen
  walletTitle: string;
  availableLabel: string;
  bonusLabel: string;
  transactionsTitle: string;
  transactionsEmpty: string;
  depositCta: string;
  // Deposit screen — form
  depositTitle: string;
  depositSubtitle: string;
  selectAmount: string;
  customAmount: string;
  amountPlaceholder: string;
  phoneLabel: string;
  phoneHint: string;
  submit: string;
  submitting: string;
  amountError: string;
  phoneError: string;
  genericError: string;
  // Deposit screen — lifecycle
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
  // Kill switch + forced upgrade
  pausedTitle: string;
  pausedBody: string;
  upgradeTitle: string;
  upgradeBody: string;
  upgradeCta: string;
}

const EN: DepositCopy = {
  walletTitle: "Wallet",
  availableLabel: "Available",
  bonusLabel: "Bonus",
  transactionsTitle: "Recent activity",
  transactionsEmpty: "No transactions yet.",
  depositCta: "Deposit",
  depositTitle: "Deposit",
  depositSubtitle: "Secure M-Pesa STK Push",
  selectAmount: "Select amount (KES)",
  customAmount: "Or enter an amount",
  amountPlaceholder: "Min 100 — Max 150,000",
  phoneLabel: "M-Pesa number",
  phoneHint: "07XXXXXXXX, 01XXXXXXXX or +2547XXXXXXXX",
  submit: "Deposit now",
  submitting: "Initiating STK Push…",
  amountError: "Amount must be between KES 100 and KES 150,000.",
  phoneError: "Enter a valid Kenyan M-Pesa number.",
  genericError: "Something went wrong. Please try again.",
  pendingTitle: "Check your phone",
  pendingBody: "Enter your M-Pesa PIN on the prompt sent to your phone to complete the deposit.",
  countdownLabel: "Waiting for confirmation",
  completedTitle: "Deposit confirmed",
  completedBody: (amount) => `${amount} was added to your wallet.`,
  failedTitle: "Deposit unsuccessful",
  failedBody: "The deposit failed or was cancelled. No money left your M-Pesa. Please try again.",
  timeoutTitle: "Still confirming",
  timeoutBody:
    "Still confirming your payment — if you completed the M-Pesa prompt, check your wallet or tap below.",
  checkStatus: "Check status",
  done: "Done",
  tryAgain: "Try again",
  pausedTitle: "Deposits temporarily paused",
  pausedBody: PAUSED_EN,
  upgradeTitle: "Update required",
  upgradeBody: APP_UPGRADE_REQUIRED_MESSAGE,
  upgradeCta: "Download the latest version",
};

const SW: DepositCopy = {
  walletTitle: "Pochi",
  availableLabel: "Inayopatikana",
  bonusLabel: "Bonasi",
  transactionsTitle: "Shughuli za hivi karibuni",
  transactionsEmpty: "Hakuna miamala bado.",
  depositCta: "Weka Pesa",
  depositTitle: "Weka Pesa",
  depositSubtitle: "M-Pesa STK Push salama",
  selectAmount: "Chagua kiasi (KES)",
  customAmount: "Au weka kiasi",
  amountPlaceholder: "Chini 100 — Juu 150,000",
  phoneLabel: "Nambari ya M-Pesa",
  phoneHint: "07XXXXXXXX, 01XXXXXXXX au +2547XXXXXXXX",
  submit: "Weka sasa",
  submitting: "Kuanzisha STK Push…",
  amountError: "Kiasi lazima kiwe kati ya KES 100 na KES 150,000.",
  phoneError: "Weka nambari halali ya M-Pesa.",
  genericError: "Hitilafu imetokea. Tafadhali jaribu tena.",
  pendingTitle: "Angalia simu yako",
  pendingBody: "Weka PIN yako ya M-Pesa kwenye ombi lililotumwa kwa simu yako ili kukamilisha.",
  countdownLabel: "Inasubiri uthibitisho",
  completedTitle: "Amana imethibitishwa",
  completedBody: (amount) => `${amount} imewekwa kwenye pochi yako.`,
  failedTitle: "Amana haikufanikiwa",
  failedBody: "Amana imeshindwa au ilighairiwa. Hakuna pesa iliyotoka M-Pesa. Tafadhali jaribu tena.",
  timeoutTitle: "Bado tunathibitisha",
  timeoutBody:
    "Bado tunathibitisha malipo yako — kama ulikamilisha ombi la M-Pesa, angalia pochi yako au gusa hapa chini.",
  checkStatus: "Angalia hali",
  done: "Kamilisha",
  tryAgain: "Jaribu tena",
  pausedTitle: "Amana zimesimamishwa kwa muda",
  pausedBody: PAUSED_SW,
  upgradeTitle: "Sasisho linahitajika",
  upgradeBody: APP_UPGRADE_REQUIRED_MESSAGE,
  upgradeCta: "Pakua toleo jipya",
};

const CATALOG: Record<Locale, DepositCopy> = { en: EN, sw: SW };

export function depositCopy(locale: Locale = "en"): DepositCopy {
  return CATALOG[locale];
}
