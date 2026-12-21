/* ─────────────────────────────────────────────
   @repo/api-client — account profile + KYC status

   GET /auth/me → the authenticated user (profile + KYC `verificationStatus`).
   Zod-parsed at the boundary against the shared AuthUser contract so a shape
   drift fails loud (the placeBet `.data` lesson). This is the SAME endpoint the
   session bootstrap uses; a distinct query key ("auth","profile") lets the
   Account screen refresh profile + KYC on focus/pull without churning the
   session cache.

   KYC is display-only: the app renders `verificationStatus`; verification is
   admin/manual and there is NO in-app document-submit endpoint (ADR-0008 §3 —
   the app shows state, never grants it).
   ───────────────────────────────────────────── */

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { authUserSchema, type AuthUser, type ApiResponse } from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

/** Fetch + Zod-validate the current user (profile + KYC status). */
export async function fetchProfile(client: ApiClient): Promise<AuthUser> {
  const res = await client.get<ApiResponse<unknown>>("/auth/me");
  return authUserSchema.parse(res?.data) as AuthUser;
}

export function useProfile(
  client: ApiClient,
  options?: { enabled?: boolean }
): UseQueryResult<AuthUser> {
  return useQuery({
    queryKey: queryKeys.profile(),
    queryFn: () => fetchProfile(client),
    enabled: options?.enabled ?? true,
    // Freshness comes from mount + pull-to-refresh + focus (A6 idiom), not a
    // timer — KYC changes are minutes/hours-scale and admin-driven.
    staleTime: 15_000,
    retry: false,
  });
}
