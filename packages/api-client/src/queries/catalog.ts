/* ─────────────────────────────────────────────
   @repo/api-client — sports catalog
   GET /sports → the public sport list. Used as the
   mobile app's first real end-to-end API proof.
   Note: this endpoint returns { success, sports }
   (not the { data } envelope), so we read `sports`.
   ───────────────────────────────────────────── */

import { z } from "zod";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { SportItem } from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

const sportItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  displayOrder: z.number(),
  isActive: z.boolean(),
  eventCount: z.number().optional(),
  icon: z.string().optional(),
});

const sportsCatalogResponseSchema = z.object({
  sports: z.array(sportItemSchema),
});

/** Fetch + Zod-validate the public sports catalog. */
export async function fetchSportsCatalog(client: ApiClient): Promise<SportItem[]> {
  const res = await client.get<unknown>("/sports");
  return sportsCatalogResponseSchema.parse(res).sports;
}

export function useSportsCatalog(
  client: ApiClient,
  options?: { enabled?: boolean }
): UseQueryResult<SportItem[]> {
  return useQuery({
    queryKey: queryKeys.sportsCatalog(),
    queryFn: () => fetchSportsCatalog(client),
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
    retry: false,
  });
}
