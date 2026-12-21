/* ─────────────────────────────────────────────
   @repo/api-client — bonus funding grant
   GET /wallets/bonus → the live ACTIVE/WAGERING grant
   or null (cash-only). Zod-parsed here.
   ───────────────────────────────────────────── */

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { bonusGrantSummarySchema, type BonusGrantSummaryParsed, type ApiResponse } from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

/**
 * Fetch the player's live bonus funding grant, or null when there is none.
 * `silentAuth` so an expired session on a public page clears state quietly.
 */
export async function fetchBonusGrant(client: ApiClient): Promise<BonusGrantSummaryParsed | null> {
  const res = await client.get<ApiResponse<unknown>>("/wallets/bonus", undefined, {
    silentAuth: true,
  });
  const data = res?.data ?? null;
  if (data === null) return null;
  return bonusGrantSummarySchema.parse(data);
}

/**
 * 30s staleness keeps it fresh without hammering the API; callers refetch on
 * slip open so the funding indicator reflects the latest bucket immediately.
 */
export function useBonusGrant(
  client: ApiClient,
  options?: { enabled?: boolean }
): UseQueryResult<BonusGrantSummaryParsed | null> {
  return useQuery({
    queryKey: queryKeys.bonusGrant(),
    queryFn: () => fetchBonusGrant(client),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
    retry: false,
  });
}
