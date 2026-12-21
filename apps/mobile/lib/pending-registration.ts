/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — pending registration draft

   Holds the register form values in memory between the
   register screen and the OTP verify screen. Kept OUT
   of router params so the password never lands in
   navigation state / logs. Cleared on completion.
   ───────────────────────────────────────────── */

export interface RegistrationDraft {
  phone: string; // already normalized to +254XXXXXXXXX
  password: string;
  dateOfBirth: string; // YYYY-MM-DD
  email?: string;
  firstName?: string;
  lastName?: string;
}

let draft: RegistrationDraft | null = null;

export function setRegistrationDraft(next: RegistrationDraft): void {
  draft = next;
}

export function getRegistrationDraft(): RegistrationDraft | null {
  return draft;
}

export function clearRegistrationDraft(): void {
  draft = null;
}
