/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — Account copy (en/sw)

   Same shape as lib/deposit-copy: en is default, sw for the language toggle
   (CLAUDE.md §7). KYC is DISPLAY-ONLY (ADR-0008 §3) — the app shows
   `verificationStatus`; verification is admin/manual and there is no in-app
   submit. Each KYC state carries a `meaning` (what it means for you) and a
   `nextAction` (the next step, or that none is needed) so no card is a dead end.
   The withdrawal GATE is made visible here without any withdrawal UI: unverified
   / pending say withdrawals unlock after verification; verified says available.
   ───────────────────────────────────────────── */

import type { VerificationStatus } from "@repo/shared";
import type { Locale } from "./auth-errors";

export interface KycStateCopy {
  label: string;
  meaning: string;
  nextAction: string;
}

export interface AccountCopy {
  title: string;
  // Profile
  profileTitle: string;
  signedInAs: string;
  nameLabel: string;
  nameFallback: string;
  memberSince: string;
  accountId: string;
  // KYC
  kycTitle: string;
  kyc: Record<VerificationStatus, KycStateCopy>;
  // Session controls
  sessionTitle: string;
  walletLink: string;
  logout: string;
  loggingOut: string;
  appVersionLabel: string;
  // States
  loadError: string;
  retry: string;
}

const EN: AccountCopy = {
  title: "Account",
  profileTitle: "Profile",
  signedInAs: "Signed in as",
  nameLabel: "Name",
  nameFallback: "Not provided",
  memberSince: "Member since",
  accountId: "Account ID",
  kycTitle: "Verification",
  kyc: {
    VERIFIED: {
      label: "Verified",
      meaning: "Your identity is verified.",
      nextAction: "Withdrawals are available.",
    },
    PENDING: {
      label: "In review",
      meaning: "We're reviewing your details.",
      nextAction: "Withdrawals unlock once you're verified — nothing more is needed from you.",
    },
    NOT_STARTED: {
      label: "Not verified",
      meaning: "Your account isn't verified yet.",
      // No notification path exists (no push, no SMS on verify) — so we promise a
      // place to look, not a message that will never arrive.
      nextAction: "Withdrawals unlock after verification. Our team verifies new accounts — check back here for your status.",
    },
    REJECTED: {
      label: "Not approved",
      meaning: "We couldn't verify your details.",
      // Stays plain text: no support channel is configured anywhere in the app
      // (web's number lives in a mock chat page), and a tappable "contact support"
      // that goes nowhere is worse than none.
      nextAction: "Withdrawals stay locked until this is resolved. Contact support to continue.",
    },
  },
  sessionTitle: "Session",
  walletLink: "Wallet & deposits",
  logout: "Log out",
  loggingOut: "Logging out…",
  appVersionLabel: "App version",
  loadError: "Couldn't load your account. Pull down to retry.",
  retry: "Try again",
};

const SW: AccountCopy = {
  title: "Akaunti",
  profileTitle: "Wasifu",
  signedInAs: "Umeingia kama",
  nameLabel: "Jina",
  nameFallback: "Halijawekwa",
  memberSince: "Mwanachama tangu",
  accountId: "Kitambulisho cha akaunti",
  kycTitle: "Uthibitishaji",
  kyc: {
    VERIFIED: {
      label: "Imethibitishwa",
      meaning: "Utambulisho wako umethibitishwa.",
      nextAction: "Utoaji wa pesa unapatikana.",
    },
    PENDING: {
      label: "Inakaguliwa",
      meaning: "Tunakagua taarifa zako.",
      nextAction: "Utoaji wa pesa utafunguliwa ukishathibitishwa — huhitaji kufanya zaidi.",
    },
    NOT_STARTED: {
      label: "Haijathibitishwa",
      meaning: "Akaunti yako haijathibitishwa bado.",
      nextAction: "Utoaji wa pesa utafunguliwa baada ya uthibitishaji. Timu yetu huthibitisha akaunti mpya — angalia hapa kwa hali yako.",
    },
    REJECTED: {
      label: "Haikuidhinishwa",
      meaning: "Hatukuweza kuthibitisha taarifa zako.",
      nextAction: "Utoaji wa pesa utabaki umefungwa hadi hili litatuliwe. Wasiliana na usaidizi kuendelea.",
    },
  },
  sessionTitle: "Kipindi",
  walletLink: "Pochi na amana",
  logout: "Toka",
  loggingOut: "Inatoka…",
  appVersionLabel: "Toleo la programu",
  loadError: "Imeshindwa kupakia akaunti yako. Vuta chini kujaribu tena.",
  retry: "Jaribu tena",
};

const CATALOG: Record<Locale, AccountCopy> = { en: EN, sw: SW };

export function accountCopy(locale: Locale = "en"): AccountCopy {
  return CATALOG[locale];
}
