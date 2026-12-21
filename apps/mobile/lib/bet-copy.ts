/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — My Bets copy (en/sw)

   Same shape as lib/deposit-copy: en is default, sw is maintained for the
   language toggle (CLAUDE.md §7). Status labels are localized here; the status
   TONE (colour) is a presentation concern and lives in the component (see
   statusTone), because a colour is not language.

   Every status the contract can model is labelled — the full BetStatus /
   BetLegStatus enums (@repo/shared) — so an unexpected server status renders a
   real word, never a raw enum token or a blank.
   ───────────────────────────────────────────── */

import type { BetStatus, BetLegStatus, BetType } from "@repo/shared";
import type { Locale } from "./auth-errors";

export interface BetCopy {
  title: string;
  subtitle: string;
  tabOpen: string;
  tabSettled: string;
  // Row + summary labels
  stake: string;
  odds: string;
  potentialReturn: string;
  payout: string;
  placed: string;
  settled: string;
  pick: string;
  legsCount: (n: number) => string;
  // Detail screen
  detailTitle: string;
  selections: string;
  outcome: string;
  // States
  loading: string;
  errorTitle: string;
  errorBody: string;
  retry: string;
  emptyOpenTitle: string;
  emptyOpenBody: string;
  emptySettledTitle: string;
  emptySettledBody: string;
  emptyCta: string;
  notFound: string;
  // Pagination
  prev: string;
  next: string;
  page: (n: number) => string;
  // Enumerated labels
  betType: Record<BetType, string>;
  status: Record<BetStatus, string>;
  legStatus: Record<BetLegStatus, string>;
}

const EN: BetCopy = {
  title: "My Bets",
  subtitle: "Your slips and results",
  tabOpen: "Open",
  tabSettled: "Settled",
  stake: "Stake",
  odds: "Total odds",
  potentialReturn: "Potential return",
  payout: "Payout",
  placed: "Placed",
  settled: "Settled",
  pick: "Pick",
  legsCount: (n) => (n === 1 ? "1 selection" : `${n} selections`),
  detailTitle: "Bet slip",
  selections: "Selections",
  outcome: "Outcome",
  loading: "Loading your bets…",
  errorTitle: "Unable to load your bets",
  errorBody: "Pull down to retry.",
  retry: "Try again",
  emptyOpenTitle: "No open bets",
  emptyOpenBody: "Your active bets will show here once you place one.",
  emptySettledTitle: "No settled bets",
  emptySettledBody: "Settled slips appear here after your bets are decided.",
  emptyCta: "Browse sports",
  notFound: "This bet slip could not be found.",
  prev: "Previous",
  next: "Next",
  page: (n) => `Page ${n}`,
  betType: { SINGLE: "Single", MULTI: "Multibet", SYSTEM: "System" },
  status: {
    PENDING: "Pending",
    ACCEPTED: "Open",
    REJECTED: "Rejected",
    OPEN: "Open",
    WON: "Won",
    LOST: "Lost",
    VOID: "Void",
    CASHED_OUT: "Cashed out",
    SETTLED: "Settled",
  },
  legStatus: { OPEN: "Open", WON: "Won", LOST: "Lost", VOID: "Void" },
};

const SW: BetCopy = {
  title: "Mabeti Yangu",
  subtitle: "Tiketi zako na matokeo",
  tabOpen: "Wazi",
  tabSettled: "Yaliyokamilika",
  stake: "Dau",
  odds: "Alama zote",
  potentialReturn: "Mawindo kadiri",
  payout: "Malipo",
  placed: "Iliwekwa",
  settled: "Ilikamilika",
  pick: "Chaguo",
  legsCount: (n) => (n === 1 ? "Chaguo 1" : `Machaguo ${n}`),
  detailTitle: "Tiketi ya beti",
  selections: "Machaguo",
  outcome: "Matokeo",
  loading: "Inapakia mabeti yako…",
  errorTitle: "Imeshindwa kupakia mabeti yako",
  errorBody: "Vuta chini kujaribu tena.",
  retry: "Jaribu tena",
  emptyOpenTitle: "Hakuna mabeti wazi",
  emptyOpenBody: "Mabeti yako yanayoendelea yataonekana hapa ukiweka moja.",
  emptySettledTitle: "Hakuna mabeti yaliyokamilika",
  emptySettledBody: "Tiketi zilizokamilika zitaonekana hapa baada ya mabeti kuamuliwa.",
  emptyCta: "Angalia michezo",
  notFound: "Tiketi hii ya beti haikupatikana.",
  prev: "Iliyopita",
  next: "Ifuatayo",
  page: (n) => `Ukurasa ${n}`,
  betType: { SINGLE: "Moja", MULTI: "Mchanganyiko", SYSTEM: "Mfumo" },
  status: {
    PENDING: "Inasubiri",
    ACCEPTED: "Wazi",
    REJECTED: "Imekataliwa",
    OPEN: "Wazi",
    WON: "Imeshinda",
    LOST: "Imeshindwa",
    VOID: "Batili",
    CASHED_OUT: "Imetolewa",
    SETTLED: "Imekamilika",
  },
  legStatus: { OPEN: "Wazi", WON: "Imeshinda", LOST: "Imeshindwa", VOID: "Batili" },
};

const CATALOG: Record<Locale, BetCopy> = { en: EN, sw: SW };

export function betCopy(locale: Locale = "en"): BetCopy {
  return CATALOG[locale];
}
