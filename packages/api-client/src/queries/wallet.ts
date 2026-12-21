/* ─────────────────────────────────────────────
   @repo/api-client — wallet balance
   GET /wallets/balance → the segregated buckets
   (available / reserved / bonus). Zod-parsed here.
   ───────────────────────────────────────────── */

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  walletBalanceSchema,
  ledgerEntryItemSchema,
  type WalletBalanceParsed,
  type LedgerEntryItemParsed,
  type ApiResponse,
} from "@repo/shared";
import { z } from "zod";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

/**
 * Fetch + Zod-validate the wallet balance. `silentAuth` so an expired session on
 * a public page clears state quietly instead of bouncing to login. Throws a
 * ZodError if the payload drifts (e.g. a missing bonusAmount) — fail loud at the
 * edge rather than render NaN downstream.
 */
export async function fetchWalletBalance(client: ApiClient): Promise<WalletBalanceParsed> {
  const res = await client.get<ApiResponse<unknown>>("/wallets/balance", undefined, {
    silentAuth: true,
  });
  return walletBalanceSchema.parse(res?.data);
}

export function useWalletBalance(
  client: ApiClient,
  options?: { enabled?: boolean }
): UseQueryResult<WalletBalanceParsed> {
  return useQuery({
    queryKey: queryKeys.walletBalance(),
    queryFn: () => fetchWalletBalance(client),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
    retry: false,
  });
}

const ledgerEntryListSchema = z.array(ledgerEntryItemSchema);

/**
 * Fetch + Zod-validate the read-only ledger history (GET /wallets/transactions).
 * Display only — the app renders these rows, never computes a balance from them
 * (balance is its own server-computed read, ADR-0008 §3). Empty `data` → [].
 */
export async function fetchWalletTransactions(
  client: ApiClient,
  params?: { limit?: number; offset?: number }
): Promise<LedgerEntryItemParsed[]> {
  const res = await client.get<ApiResponse<unknown>>("/wallets/transactions", {
    limit: params?.limit,
    offset: params?.offset,
  });
  return ledgerEntryListSchema.parse(res?.data ?? []);
}

export function useWalletTransactions(
  client: ApiClient,
  options?: { enabled?: boolean; limit?: number }
): UseQueryResult<LedgerEntryItemParsed[]> {
  return useQuery({
    queryKey: queryKeys.walletTransactions(),
    queryFn: () => fetchWalletTransactions(client, { limit: options?.limit }),
    enabled: options?.enabled ?? true,
    staleTime: 15_000,
    retry: false,
  });
}
