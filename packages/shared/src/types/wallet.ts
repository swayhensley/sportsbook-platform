/* ─────────────────────────────────────────────
   Sportsbook Platform — Wallet & Ledger Types
   ───────────────────────────────────────────── */

export type WalletBalance = {
  availableAmount: string; // Decimal as string for precision
  reservedAmount: string;
  bonusAmount: string; // segregated non-withdrawable bonus bucket (ADR-0006 §3)
  currency: string;
};

export type LedgerEntryType =
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "WITHDRAWAL_HOLD"
  | "WITHDRAWAL_REVERSAL"
  | "BET_DEBIT"
  | "BET_WIN_CREDIT"
  | "BET_REFUND"
  | "GAME_DEBIT"
  | "GAME_WIN_CREDIT"
  | "GAME_REFUND"
  | "BONUS_CREDIT"
  | "BONUS_DEBIT"
  | "ADJUSTMENT_CREDIT"
  | "ADJUSTMENT_DEBIT";

export type LedgerEntryStatus = "PENDING" | "POSTED" | "REVERSED" | "FAILED";

export type LedgerEntryItem = {
  id: string;
  type: LedgerEntryType;
  status: LedgerEntryStatus;
  amount: string;
  currency: string;
  balanceBefore: string;
  balanceAfter: string;
  reference: string | null;
  createdAt: string;
};
