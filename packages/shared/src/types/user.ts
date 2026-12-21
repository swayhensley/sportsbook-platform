/* ─────────────────────────────────────────────
   Sportsbook Platform — User Profile Types
   ───────────────────────────────────────────── */

export type UserStatus = "ACTIVE" | "SUSPENDED" | "CLOSED";

export type VerificationStatus =
  | "NOT_STARTED"
  | "PENDING"
  | "VERIFIED"
  | "REJECTED";

export type KycRecordStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

export type UserProfileDetail = {
  id: string;
  publicId: string;
  phone: string;
  email: string | null;
  status: UserStatus;
  verificationStatus: VerificationStatus;
  profile: {
    firstName: string | null;
    lastName: string | null;
    dateOfBirth: string | null;
    country: string;
    currency: string;
  } | null;
  lastLoginAt: string | null;
  createdAt: string;
};

export type KycStatusResponse = {
  verificationStatus: VerificationStatus;
  latestRecord: {
    id: string;
    status: KycRecordStatus;
    submittedAt: string;
    reviewedAt: string | null;
    rejectionReason: string | null;
  } | null;
};
