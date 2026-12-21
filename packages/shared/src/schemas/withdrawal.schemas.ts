import { z } from "zod";

export const RequestWithdrawalSchema = z.object({
  amount: z
    .number()
    .int("Amount must be a whole number")
    .min(100, "Minimum withdrawal is KES 100")
    .max(150_000, "Maximum withdrawal per transaction is KES 150,000"),
  /**
   * The payout destination is NOT a client input — it is always the M-Pesa number
   * registered on the authenticated account (see `withdrawal.service.ts`). This
   * field is an optional ASSERTION: when present it must equal the registered
   * number (after normalisation) or the request is rejected with a 422
   * `WITHDRAWAL_PHONE_MISMATCH`. It can never redirect money.
   *
   * Optional so clients can stop sending it entirely; once web's editable field
   * is gone the field itself can be dropped from the contract.
   */
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+?254|0)(7|1)\d{8}$/, "Invalid Kenyan phone number")
    .transform((val) => {
      let clean = val.replace(/^\+/, "");
      if (clean.startsWith("0")) clean = "254" + clean.slice(1);
      if (!clean.startsWith("254")) clean = "254" + clean;
      return clean;
    })
    .optional(),
  otpCode: z.string().regex(/^\d{6}$/, "Invalid verification code").optional(),
});

export type RequestWithdrawalInput = z.input<typeof RequestWithdrawalSchema>;
export type RequestWithdrawalParsed = z.infer<typeof RequestWithdrawalSchema>;

// ── Response boundary (ADR-0008 §3: the client parses server truth) ────────────

// POST /payments/withdrawal → 202. The wallet is debited synchronously; the money
// leaves via Daraja B2C afterwards, so `withdrawalId` is the only handle the
// client gets on the flow. `success` is spread alongside by the route.
export const withdrawalRequestResponseSchema = z.object({
  withdrawalId: z.string(),
  message: z.string(),
});
export type WithdrawalRequestParsed = z.infer<typeof withdrawalRequestResponseSchema>;

// The status the API SERVES — a 3-state projection of PaymentStatus that the
// route computes (SUCCEEDED→COMPLETED; FAILED|REVERSED→FAILED; else PENDING).
// The client renders these verbatim and never infers a fourth.
export const withdrawalStatusSchema = z.enum(["PENDING", "COMPLETED", "FAILED"]);
export type WithdrawalStatus = z.infer<typeof withdrawalStatusSchema>;

// GET /payments/withdrawal/:withdrawalId — reads the DB row only, never Daraja.
export const withdrawalStatusResponseSchema = z.object({
  status: withdrawalStatusSchema,
  amount: z.number(),
});
export type WithdrawalStatusParsed = z.infer<typeof withdrawalStatusResponseSchema>;

