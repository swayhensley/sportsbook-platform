/* ─────────────────────────────────────────────
   Sportsbook Platform — Bonus read models (ADR-0006)

   Wire shapes for surfacing the bonus state machine
   to the client. Read-only projections — the engine
   owns all transitions. Decimal fields are strings
   (the wire convention, mirrors WalletBalance).
   ───────────────────────────────────────────── */

/** Lifecycle of a BonusGrant (mirrors the DB enum). */
export type BonusGrantStatus =
  | "PENDING"
  | "ACTIVE"
  | "WAGERING"
  | "CLEARED"
  | "EXPIRED"
  | "FORFEITED";

/**
 * The player's live bonus funding grant, as returned by GET /wallets/bonus.
 * Serialized from BonusService.getFundingGrant — which only ever yields a
 * non-terminal, unexpired grant, so `status` is ACTIVE or WAGERING in practice
 * and `expiresAt` is a future timestamp. `null` from the endpoint means the
 * player has no live grant (cash-only).
 */
export type BonusGrantSummary = {
  status: BonusGrantStatus;
  amount: string; // original bonus credit
  wageringProgress: string; // stake wagered so far toward the requirement
  wageringRequired: string; // = amount × multiplier (snapshotted)
  minOdds: string; // snapshotted min-odds floor for bonus bets
  expiresAt: string | null; // ISO 8601; the bonus window end
};
