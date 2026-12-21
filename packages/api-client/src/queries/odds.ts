/* ─────────────────────────────────────────────
   @repo/api-client — odds feed

   GET /odds/:sportKey → { matches: OddsMatch[] } (public, no auth). This is the
   SAME endpoint apps/web's lobby consumes (hooks/use-odds.ts). Zod-parsed at the
   boundary. Like web, it does NOT auto-poll — the odds feed is quota-limited, so
   the lobby fetches on mount + manual refetch (web's cadence), never a spinner
   loop. Server odds are canonical; the client only renders them.
   ───────────────────────────────────────────── */

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { z } from "zod";
import { oddsMatchSchema, type OddsMatchParsed } from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

const sportOddsResponseSchema = z.object({
  matches: z.array(oddsMatchSchema),
});

/** Fetch + Zod-validate the H2H odds for a sport key. Empty/absent → []. */
export async function fetchSportOdds(client: ApiClient, sportKey: string): Promise<OddsMatchParsed[]> {
  const res = await client.get<unknown>(`/odds/${sportKey}`);
  return sportOddsResponseSchema.parse(res).matches;
}

export function useSportOdds(
  client: ApiClient,
  sportKey: string | null,
  options?: { enabled?: boolean }
): UseQueryResult<OddsMatchParsed[]> {
  return useQuery({
    queryKey: queryKeys.sportOdds(sportKey ?? "none"),
    queryFn: () => fetchSportOdds(client, sportKey as string),
    enabled: (options?.enabled ?? true) && Boolean(sportKey),
    // Mirror web: no refetchInterval — the odds feed is quota-limited, refresh is
    // manual (pull-to-refresh / refresh button). staleTime keeps tab-switches cheap.
    staleTime: 30_000,
    retry: false,
  });
}
