/* ─────────────────────────────────────────────
   @repo/api-client — bet history (My Bets)

   GET /bets (paginated list) and GET /bets/:betId (single-slip detail). Both
   Zod-parsed at the boundary against the shared BetSlipItem contract so a shape
   drift fails loud (the placeBet `.data` lesson). Server numbers + per-leg
   outcomes are rendered verbatim — the client never recomputes a payout or
   infers an outcome (ADR-0008 §3).

   Freshness mirrors the settlement cadence: fetch-on-mount + manual refetch
   (pull-to-refresh) + refetch-on-focus via the app's focusManager bridge. NO
   refetchInterval — settlement latency is minutes, not seconds, so this screen
   reconciles on attention, not on a timer.
   ───────────────────────────────────────────── */

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { z } from "zod";
import { betSlipItemSchema, type BetSlipItem } from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

/** GET /bets envelope — `{ success, bets: BetSlipItem[] }` (bets.v1 route). */
const betsListResponseSchema = z.object({
  bets: z.array(betSlipItemSchema),
});

/** GET /bets/:betId envelope — `{ success, bet: BetSlipItem }`. */
const betDetailResponseSchema = z.object({
  bet: betSlipItemSchema,
});

export interface PlayerBetsParams {
  page: number;
  limit: number;
  /** BetStatus filter (e.g. "ACCEPTED" for open bets); omit for all. */
  status?: string;
}

/** Fetch + Zod-validate one page of the player's bet history. */
export async function fetchPlayerBets(client: ApiClient, params: PlayerBetsParams): Promise<BetSlipItem[]> {
  const res = await client.get<unknown>("/bets", {
    page: params.page,
    limit: params.limit,
    status: params.status,
  });
  return betsListResponseSchema.parse(res).bets as BetSlipItem[];
}

export function usePlayerBets(
  client: ApiClient,
  params: PlayerBetsParams,
  options?: { enabled?: boolean }
): UseQueryResult<BetSlipItem[]> {
  return useQuery({
    queryKey: queryKeys.betsHistory(params),
    queryFn: () => fetchPlayerBets(client, params),
    enabled: options?.enabled ?? true,
    // No refetchInterval — settlement is minutes-scale; the screen refreshes on
    // mount, on pull-to-refresh, and on focus (focusManager). A short staleTime
    // keeps tab/page switches cheap without masking a fresh settlement.
    staleTime: 15_000,
    retry: false,
  });
}

/** Fetch + Zod-validate a single slip's detail (per-leg outcomes). */
export async function fetchBetDetail(client: ApiClient, betId: string): Promise<BetSlipItem> {
  const res = await client.get<unknown>(`/bets/${betId}`);
  return betDetailResponseSchema.parse(res).bet as BetSlipItem;
}

export function useBetDetail(
  client: ApiClient,
  betId: string | null,
  options?: { enabled?: boolean }
): UseQueryResult<BetSlipItem> {
  return useQuery({
    queryKey: queryKeys.betDetail(betId ?? "none"),
    queryFn: () => fetchBetDetail(client, betId as string),
    enabled: (options?.enabled ?? true) && Boolean(betId),
    staleTime: 15_000,
    retry: false,
  });
}
