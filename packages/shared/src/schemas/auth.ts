import { z } from "zod";

/**
 * Validates registration payloads.
 * Normalizes phone numbers to '+254XXXXXXXXX' format (Kenya).
 */
export const RegisterRequestSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+254|0)?(7|1)\d{8}$/, "Invalid Kenyan phone number format")
    .transform((val) => {
      // Remove any leading +
      let clean = val.replace(/^\+/, "");
      // If starts with 0, replace with 254
      if (clean.startsWith("0")) {
        clean = "254" + clean.substring(1);
      }
      // If doesn't start with 254, prepend it
      if (!clean.startsWith("254")) {
        clean = "254" + clean;
      }
      return "+" + clean;
    }),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long")
    .max(100, "Password is too long"),
  email: z.string().trim().email("Invalid email format").optional(),
  firstName: z.string().trim().min(1, "First name is required").optional(),
  lastName: z.string().trim().min(1, "Last name is required").optional(),
  // Self-declared date of birth, ISO calendar date (YYYY-MM-DD). Required for the
  // 18+ eligibility gate — the actual age (>= REGISTRATION_MIN_AGE_YEARS) is
  // computed and enforced SERVER-SIDE at registration; this only guarantees a
  // well-formed, real, non-future date reaches the service. ID-confirmed DOB is a
  // second layer at KYC (manual review now, Smile Identity later).
  dateOfBirth: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must be in YYYY-MM-DD format")
    .refine(
      (val) => {
        const parsed = new Date(`${val}T00:00:00.000Z`);
        // Reject invalid calendar dates (e.g. 2001-02-30 rolls over) and future dates.
        return (
          !Number.isNaN(parsed.getTime()) &&
          val === parsed.toISOString().slice(0, 10) &&
          parsed.getTime() <= Date.now()
        );
      },
      { message: "Enter a valid date of birth" }
    ),
  otpCode: z.string().regex(/^\d{6}$/, "Invalid verification code"),
});

/**
 * Validates login credentials.
 */
export const LoginRequestSchema = z.object({
  identifier: z.string().trim().min(1, "Username/Phone/Email is required"),
  password: z.string().min(1, "Password is required"),
});

/**
 * Validates session refresh rotation calls.
 */
export const RefreshRequestSchema = z.object({
  refreshToken: z.string().min(1, "Refresh token is required"),
});

export const ForgotPasswordRequestSchema = z.object({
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
});

export const ResetPasswordRequestSchema = z.object({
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
  otpCode: z.string().regex(/^\d{6}$/, "Invalid verification code"),
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters long")
    .max(100, "Password is too long"),
});

/* ── Session user (GET /auth/me) ───────────────────────────────────────────
   Read model for the authenticated user. Mirrors the AuthUser contract
   (types/auth.ts) EXACTLY so fixtures parse from the schema rather than being
   hand-shaped (the placeBet `.data` lesson). KYC is display-only: the app reads
   `verificationStatus` and shows it — verification is admin/manual (see the
   dateOfBirth note above), there is no in-app document-submit step. */

/** KYC verification state as the contract models it (Prisma VerificationStatus). */
export const verificationStatusSchema = z.enum(["NOT_STARTED", "PENDING", "VERIFIED", "REJECTED"]);

export const userProfileSummarySchema = z.object({
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  country: z.string(),
  currency: z.string(),
});

export const authUserSchema = z.object({
  id: z.string(),
  publicId: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  role: z.enum(["PLAYER", "ADMIN"]),
  status: z.enum(["ACTIVE", "SUSPENDED", "CLOSED"]),
  verificationStatus: verificationStatusSchema,
  profile: userProfileSummarySchema.nullable(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
});

export type AuthUserParsed = z.infer<typeof authUserSchema>;


