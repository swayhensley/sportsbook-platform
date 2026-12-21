import { z } from "zod";

/**
 * Validates the POST /api/v1/payments/mpesa/deposit request body.
 *
 * Separate from the legacy DepositRequestSchema (min KES 10, string amount) —
 * this schema enforces the actual Daraja per-transaction floor (KES 100) and
 * expects numeric amount for direct service use.
 *
 * Phone is normalised to 254XXXXXXXXX (no + prefix) as required by Daraja.
 */
export const InitiateDepositSchema = z.object({
  amount: z
    .number()
    .int("Amount must be a whole number")
    .min(100, "Minimum deposit is KES 100")
    .max(150_000, "Maximum deposit per transaction is KES 150,000"),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+?254|0)(7|1)\d{8}$/, "Invalid Kenyan phone number")
    .transform((val) => {
      // Daraja expects 254XXXXXXXXX — no plus sign
      let clean = val.replace(/^\+/, "");
      if (clean.startsWith("0")) clean = "254" + clean.slice(1);
      if (!clean.startsWith("254")) clean = "254" + clean;
      return clean;
    }),
});

export type InitiateDepositInput = z.input<typeof InitiateDepositSchema>;
export type InitiateDepositParsed = z.infer<typeof InitiateDepositSchema>;
