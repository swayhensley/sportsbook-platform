/* ─────────────────────────────────────────────
   @repo/api-client — M-Pesa STK deposit

   The server owns EVERY shilling of this flow (ADR-0008 §3): the client submits
   an intent and polls server truth. Two calls:
     • initiate → POST /payments/mpesa/initiate → { checkoutRequestId, message }
       (202). Floor-checked (426 APP_UPGRADE_REQUIRED) + kill-switched
       (503 DEPOSITS_PAUSED) server-side; both surface as typed ApiClientError.
     • status  → GET  /payments/mpesa/:checkoutRequestId → { status, amount }.
       Reads the server's Redis cache only; PENDING | COMPLETED | FAILED.

   Zod-parsed at the boundary; no money math client-side.
   ───────────────────────────────────────────── */

import {
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  InitiateDepositSchema,
  mpesaInitiateResponseSchema,
  mpesaDepositStatusSchema,
  type InitiateDepositInput,
  type MpesaInitiateParsed,
  type MpesaDepositStatusParsed,
} from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

/**
 * Submit an STK-push deposit intent. Validates against the SHARED
 * InitiateDepositSchema first (same amount floor + phone normalisation the server
 * enforces) so the app never invents its own money rules — a bad amount/phone
 * throws a ZodError before any network call. Response Zod-parsed.
 */
export async function initiateDeposit(
  client: ApiClient,
  input: InitiateDepositInput
): Promise<MpesaInitiateParsed> {
  const payload = InitiateDepositSchema.parse(input);
  const res = await client.post<unknown>("/payments/mpesa/initiate", payload);
  return mpesaInitiateResponseSchema.parse(res);
}

export function useInitiateDeposit(
  client: ApiClient
): UseMutationResult<MpesaInitiateParsed, unknown, InitiateDepositInput> {
  return useMutation({
    mutationFn: (input: InitiateDepositInput) => initiateDeposit(client, input),
  });
}

/** Poll a deposit's status. Server-canonical; the client never derives it. */
export async function fetchDepositStatus(
  client: ApiClient,
  checkoutRequestId: string
): Promise<MpesaDepositStatusParsed> {
  const res = await client.get<unknown>(`/payments/mpesa/${checkoutRequestId}`);
  return mpesaDepositStatusSchema.parse(res);
}

export interface DepositStatusOptions {
  /** Poll only while a deposit is in flight — off on any terminal/idle state. */
  enabled: boolean;
  /** Poll cadence (ms). Screen owns the 2–3s value + the hard timeout horizon. */
  refetchInterval: number;
}

/**
 * Status-poll query. `enabled` is the ONLY stop condition inside the hook — the
 * screen flips it false on a terminal state (or its timeout horizon), which
 * clears the interval (no zombie polling). refetchIntervalInBackground stays
 * false (default) so a backgrounded app pauses and resumes on focus.
 */
export function useDepositStatus(
  client: ApiClient,
  checkoutRequestId: string | null,
  options: DepositStatusOptions
): UseQueryResult<MpesaDepositStatusParsed> {
  return useQuery({
    queryKey: queryKeys.depositStatus(checkoutRequestId ?? "none"),
    queryFn: () => fetchDepositStatus(client, checkoutRequestId as string),
    enabled: options.enabled && Boolean(checkoutRequestId),
    refetchInterval: options.refetchInterval,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}
