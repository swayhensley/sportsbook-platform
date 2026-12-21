/* ─────────────────────────────────────────────
   @repo/api-client — auth session
   GET /auth/me → the authenticated user, or null.
   (No wire schema exists for AuthUser upstream, so
   this mirrors the web store's typed passthrough —
   no behaviour change on migration.)
   ───────────────────────────────────────────── */

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { AuthUser, ApiResponse } from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

/** Fetch the current session user. `silentAuth` so a public page never bounces. */
export async function fetchSession(client: ApiClient): Promise<AuthUser | null> {
  const res = await client.get<ApiResponse<AuthUser>>("/auth/me", undefined, {
    silentAuth: true,
  });
  return res?.data ?? null;
}

export function useSession(
  client: ApiClient,
  options?: { enabled?: boolean }
): UseQueryResult<AuthUser | null> {
  return useQuery({
    queryKey: queryKeys.session(),
    queryFn: () => fetchSession(client),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
    retry: false,
  });
}
