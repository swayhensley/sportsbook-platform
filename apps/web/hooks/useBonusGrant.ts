"use client";

import { useBonusGrant as useBonusGrantQuery, BONUS_GRANT_QUERY_KEY } from "@repo/api-client";
import { api } from "@/lib/api";
import type { BonusGrantSummaryParsed } from "@/lib/schemas/bonus";

export { BONUS_GRANT_QUERY_KEY };
export type { BonusGrantSummaryParsed };

/**
 * Fetch the player's live bonus funding grant (ACTIVE/WAGERING) or null.
 * Thin binding of the shared @repo/api-client hook to the web (cookie-mode)
 * client. Zod-validated at the boundary; `silentAuth` keeps public pages quiet.
 */
export function useBonusGrant(options?: { enabled?: boolean }) {
  return useBonusGrantQuery(api, options);
}
