/* ─────────────────────────────────────────────
   @repo/api-client — M-Pesa B2C withdrawal

   The mirror image of the deposit module, and just as server-owned (ADR-0008 §3):
   the client submits an intent and renders server truth. Two calls:

     • request → POST /payments/withdrawal → { withdrawalId, message } (202).
       The wallet is debited synchronously; Daraja B2C pushes the money afterwards.
       Guarded server-side by, in order: the app-version floor (426
       APP_UPGRADE_REQUIRED), the kill switch (503 WITHDRAWALS_PAUSED), the KYC
       gate (403 KYC_REQUIRED) and the step-up threshold (401 OTP_REQUIRED) — all
       surfaced as typed ApiClientError, all rendered as designed states.
     • status  → GET /payments/withdrawal/:withdrawalId → { status, amount }.
       Reads the DB row only, never Daraja. PENDING | COMPLETED | FAILED.

   Unlike STK there is NO PIN prompt: B2C pushes to the user's M-Pesa with no
   action from them, so the wait is pure settlement latency.

   Zod-parsed at the boundary; no money math client-side.
   ───────────────────────────────────────────── */

import {
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  RequestWithdrawalSchema,
  withdrawalRequestResponseSchema,
  withdrawalStatusResponseSchema,
  type RequestWithdrawalInput,
  type WithdrawalRequestParsed,
  type WithdrawalStatusParsed,
} from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { queryKeys } from "./keys.js";

/**
 * Submit a withdrawal intent. Validated against the SHARED RequestWithdrawalSchema
 * — the same KES 100 floor, KES 150,000 ceiling and phone normalisation the server
 * enforces — so the app never invents its own money rules.
 *
 * `otpCode` is passed through only when the SERVER has already challenged for it.
 * The client never decides that a code is needed: the threshold is server config
 * and is not published, so the flow is always submit → maybe 401 → re-submit.
 */
export async function requestWithdrawal(
  client: ApiClient,
  input: RequestWithdrawalInput
): Promise<WithdrawalRequestParsed> {
  const payload = RequestWithdrawalSchema.parse(input);
  const res = await client.post<unknown>("/payments/withdrawal", payload);
  return withdrawalRequestResponseSchema.parse(res);
}

export function useRequestWithdrawal(
  client: ApiClient
): UseMutationResult<WithdrawalRequestParsed, unknown, RequestWithdrawalInput> {
  return useMutation({
    mutationFn: (input: RequestWithdrawalInput) => requestWithdrawal(client, input),
  });
}

/** Poll a withdrawal's status. Server-canonical; the client never derives it. */
export async function fetchWithdrawalStatus(
  client: ApiClient,
  withdrawalId: string
): Promise<WithdrawalStatusParsed> {
  const res = await client.get<unknown>(`/payments/withdrawal/${withdrawalId}`);
  return withdrawalStatusResponseSchema.parse(res);
}

export interface WithdrawalStatusOptions {
  /** Poll only while a payout is in flight — off on any terminal/idle state. */
  enabled: boolean;
  /** Poll cadence (ms). The screen owns the value + the hard timeout horizon. */
  refetchInterval: number;
}

/**
 * Status-poll query. `enabled` is the ONLY stop condition inside the hook — the
 * screen flips it false on a terminal state (or its timeout horizon), which clears
 * the interval (no zombie polling). refetchIntervalInBackground stays false
 * (default) so a backgrounded app pauses and resumes on focus.
 */
export function useWithdrawalStatus(
  client: ApiClient,
  withdrawalId: string | null,
  options: WithdrawalStatusOptions
): UseQueryResult<WithdrawalStatusParsed> {
  return useQuery({
    queryKey: queryKeys.withdrawalStatus(withdrawalId ?? "none"),
    queryFn: () => fetchWithdrawalStatus(client, withdrawalId as string),
    enabled: options.enabled && Boolean(withdrawalId),
    refetchInterval: options.refetchInterval,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}
