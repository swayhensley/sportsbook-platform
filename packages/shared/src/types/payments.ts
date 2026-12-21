/* ─────────────────────────────────────────────
   Sportsbook Platform — Payment Types
   ───────────────────────────────────────────── */

export type PaymentType = "DEPOSIT" | "WITHDRAWAL";

export type PaymentStatus =
  | "PENDING"
  | "PROCESSING"
  | "SUCCEEDED"
  | "FAILED"
  | "CANCELLED"
  | "REVERSED";

export type DepositRequest = {
  amount: string; // Decimal string
  phone: string; // M-Pesa phone number
  idempotencyKey: string;
};

export type WithdrawRequest = {
  amount: string;
  phone: string;
  idempotencyKey: string;
};

export type PaymentStatusResponse = {
  id: string;
  type: PaymentType;
  status: PaymentStatus;
  amount: string;
  currency: string;
  providerReference: string | null;
  requestedAt: string;
  completedAt: string | null;
};
