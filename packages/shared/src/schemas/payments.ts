import { z } from "zod";

const PHONE_REGEX = /^\+254(7|1)\d{8}$/;

/**
 * Validates M-Pesa deposits.
 * Minimum limit is KES 10, maximum Safaricom limit is KES 150,000 per transaction.
 */
export const DepositRequestSchema = z.object({
  amount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Amount must be a valid currency number")
    .refine((val) => {
      const num = parseFloat(val);
      return num >= 10 && num <= 150000;
    }, { message: "Deposit amount must be between KES 10 and KES 150,000" }),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+254|0)?(7|1)\d{8}$/, "Invalid Kenyan phone number format")
    .transform((val) => {
      let clean = val.replace(/^\+/, "");
      if (clean.startsWith("0")) {
        clean = "254" + clean.substring(1);
      }
      if (!clean.startsWith("254")) {
        clean = "254" + clean;
      }
      return "+" + clean;
    }),
  idempotencyKey: z.string().trim().min(8, "Idempotency key must be at least 8 characters long"),
});

/**
 * Validates withdrawals.
 * Minimum limit is KES 50, maximum Safaricom limit is KES 150,000 per transaction.
 */
export const WithdrawRequestSchema = z.object({
  amount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Amount must be a valid currency number")
    .refine((val) => {
      const num = parseFloat(val);
      return num >= 50 && num <= 150000;
    }, { message: "Withdrawal amount must be between KES 50 and KES 150,000" }),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+254|0)?(7|1)\d{8}$/, "Invalid Kenyan phone number format")
    .transform((val) => {
      let clean = val.replace(/^\+/, "");
      if (clean.startsWith("0")) {
        clean = "254" + clean.substring(1);
      }
      if (!clean.startsWith("254")) {
        clean = "254" + clean;
      }
      return "+" + clean;
    }),
  idempotencyKey: z.string().trim().min(8, "Idempotency key must be at least 8 characters long"),
});
