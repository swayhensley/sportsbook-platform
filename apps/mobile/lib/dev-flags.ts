/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — dev flags

   Screen Zero is static/mock by default (ADR-0008 §3).
   LIVE_API_PROOF gates the ONE real end-to-end API
   call in the scaffold (the sports-catalog probe): it
   is OFF unless EXPO_PUBLIC_LIVE_API_PROOF="1", so the
   shipped APK and CI render stay static.
   ───────────────────────────────────────────── */

export const LIVE_API_PROOF = process.env.EXPO_PUBLIC_LIVE_API_PROOF === "1";
