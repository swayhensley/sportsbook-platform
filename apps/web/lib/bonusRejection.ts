/* ─────────────────────────────────────────────
   Sportsbook Platform — placement rejection → user copy (re-export)

   The mapping now lives in @repo/api-client (shared by
   web + mobile). Re-exported here so existing web
   imports ("@/lib/bonusRejection") keep working.
   ───────────────────────────────────────────── */

export { mapPlacementRejection, GENERIC_REJECTION } from "@repo/api-client";
export type { RejectionFallback } from "@repo/api-client";
