/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — guest-mode copy (en + sw)

   Copy for the signed-out states a GUEST now legitimately reaches: the bet-slip
   auth prompt, the My Bets / Account tabs, and the wallet money screens.

   Tone rule: these are invitations, not failures. A guest browsing the lobby has
   done nothing wrong, so no line here apologises, warns, or implies an error —
   it says what signing in unlocks. (Mirrors the deposit/bet/account catalogs.)
   ───────────────────────────────────────────── */

import { DEFAULT_LOCALE, type Locale } from "./auth-errors";

interface GuestCopy {
  slipTitle: string;
  slipBody: string;
  myBetsMessage: string;
  accountMessage: string;
  walletMessage: string;
}

const EN: GuestCopy = {
  slipTitle: "Almost there",
  slipBody: "Log in or create an account to place this bet — your selections are saved.",
  myBetsMessage: "Log in to follow your bets and see how they settled.",
  accountMessage: "Log in to manage your profile, verification, and wallet.",
  walletMessage: "Log in to deposit, withdraw, and see your balance.",
};

const SW: GuestCopy = {
  slipTitle: "Umekaribia",
  slipBody: "Ingia au fungua akaunti ili kuweka dau hili — chaguo zako zimehifadhiwa.",
  myBetsMessage: "Ingia ili kufuatilia dau zako na kuona matokeo yake.",
  accountMessage: "Ingia ili kudhibiti wasifu wako, uthibitishaji, na pochi yako.",
  walletMessage: "Ingia ili kuweka pesa, kutoa pesa, na kuona salio lako.",
};

export function guestCopy(locale: Locale = DEFAULT_LOCALE): GuestCopy {
  return locale === "sw" ? SW : EN;
}
