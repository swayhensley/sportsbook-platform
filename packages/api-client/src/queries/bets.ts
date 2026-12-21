/* ─────────────────────────────────────────────
   @repo/api-client — bet placement
   POST /bets/place. Maps the transport's
   ApiClientError to a placement-typed error and
   turns typed rejections (bonus/insufficient) into
   authoritative user copy. Values come from the
   at-rejection error.details; client state is a
   fallback only when details are absent.
   ───────────────────────────────────────────── */

import { useMutation, type UseMutationResult } from "@tanstack/react-query";
import {
  bonusStakeExceedsDetailsSchema,
  bonusMinOddsDetailsSchema,
  insufficientFundsDetailsSchema,
  placeBetResponseSchema,
  type PlaceBetRequest,
  type PlaceBetResponse,
} from "@repo/shared";
import type { ApiClient } from "../transport/config.js";
import { ApiClientError } from "../transport/errors.js";

/** A placement failure carrying the API's typed code + at-rejection details. */
export class PlacementError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(code: string, statusCode: number, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "PlacementError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Place a bet. Throws a PlacementError (never a raw ApiClientError) on failure.
 * /bets/place returns a FLAT success envelope ({ success, ...PlaceBetResponse }),
 * NOT a { data } wrapper — Zod-parsed here so a shape drift fails loud.
 */
export async function placeBet(client: ApiClient, payload: PlaceBetRequest): Promise<PlaceBetResponse> {
  try {
    const raw = await client.post<unknown>("/bets/place", payload);
    return placeBetResponseSchema.parse(raw) as PlaceBetResponse;
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw new PlacementError(error.code, error.status, error.message, error.details);
    }
    const message = error instanceof Error ? error.message : "Something went wrong";
    throw new PlacementError("UNKNOWN_ERROR", 500, message);
  }
}

/** TanStack mutation wrapper — throws PlacementError on any failure. */
export function usePlaceBet(
  client: ApiClient
): UseMutationResult<PlaceBetResponse, unknown, PlaceBetRequest> {
  return useMutation({
    mutationFn: (payload: PlaceBetRequest) => placeBet(client, payload),
  });
}

export const GENERIC_REJECTION = "Something went wrong. Your bet was NOT placed.";

export interface RejectionFallback {
  /** Client-state bonus balance (string, KES) — used only if details are missing. */
  bonusBalance?: string;
  /** Client-state min-odds floor — used only if details are missing. */
  minOdds?: string;
  /** Client-computed slip total odds — used only if details are missing. */
  totalOdds?: string;
}

/**
 * Map a placement rejection (code + details) to bet-slip copy. Values come from
 * the AUTHORITATIVE at-rejection details; `fallback` supplies client-state
 * values used only when a value is absent from details. Unmapped codes get a
 * safe generic — never silent.
 */
export function mapPlacementRejection(
  code: string,
  details: unknown,
  fallback: RejectionFallback = {}
): string {
  switch (code) {
    case "BONUS_STAKE_EXCEEDS": {
      const parsed = bonusStakeExceedsDetailsSchema.safeParse(details);
      const stake = parsed.success ? parsed.data.stake : undefined;
      const bonusBalance = parsed.success ? parsed.data.bonusBalance : fallback.bonusBalance;
      return (
        `Your stake of KES ${stake ?? "—"} exceeds your bonus balance of ` +
        `KES ${bonusBalance ?? "—"}. Stake within your bonus — it's used before cash.`
      );
    }
    case "BONUS_MIN_ODDS": {
      const parsed = bonusMinOddsDetailsSchema.safeParse(details);
      const minOdds = parsed.success ? parsed.data.minOdds : fallback.minOdds;
      const totalOdds = parsed.success ? parsed.data.totalOdds : fallback.totalOdds;
      return (
        `Bonus bets need total odds of at least ${minOdds ?? "—"} — your slip is ` +
        `at ${totalOdds ?? "—"}. Add selections or pick higher odds.`
      );
    }
    case "INSUFFICIENT_FUNDS": {
      const parsed = insufficientFundsDetailsSchema.safeParse(details);
      const available = parsed.success ? parsed.data.available : undefined;
      return available
        ? `Insufficient balance — you have KES ${available}. Lower your stake or deposit to continue.`
        : "Insufficient balance. Lower your stake or deposit to continue.";
    }
    default:
      return GENERIC_REJECTION;
  }
}
