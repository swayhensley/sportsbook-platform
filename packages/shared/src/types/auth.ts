/* ─────────────────────────────────────────────
   Sportsbook Platform — Auth Types
   ───────────────────────────────────────────── */

export type RegisterRequest = {
  phone: string;
  password: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  /** Self-declared date of birth, ISO calendar date "YYYY-MM-DD". Drives the 18+ gate. */
  dateOfBirth: string;
  otpCode?: string;
};

export type LoginRequest = {
  identifier: string; // phone or email
  password: string;
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // seconds
};

export type RefreshRequest = {
  refreshToken: string;
};

export type AuthUser = {
  id: string;
  publicId: string;
  phone: string;
  email: string | null;
  role: "PLAYER" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED" | "CLOSED";
  verificationStatus: "NOT_STARTED" | "PENDING" | "VERIFIED" | "REJECTED";
  profile: UserProfileSummary | null;
  lastLoginAt: string | null;
  createdAt: string;
};

export type UserProfileSummary = {
  firstName: string | null;
  lastName: string | null;
  country: string;
  currency: string;
};

