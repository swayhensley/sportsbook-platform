import { z } from "zod";

/**
 * A single odds selection that goes into a bet slip.
 * Extracted so it can be validated or referenced independently.
 */
export const SelectionSchema = z.object({
  selectionId: z.string().min(1, "Selection ID is required"),
  acceptedOdds: z.string().refine(
    (val) => { const n = parseFloat(val); return !isNaN(n) && n > 1.0; },
    { message: "Accepted odds must be greater than 1.0" }
  ),
});

/**
 * Full bet placement request body schema.
 *
 * Canonical schema for POST /api/v1/bets/place.
 * All validation lives here — never inline in route handlers (CLAUDE.md §9.2).
 */
export const PlaceBetSchema = z.object({
  type: z.enum(["SINGLE", "MULTI", "SYSTEM"]),
  stakeAmount: z.string().refine(
    (val) => { const n = parseFloat(val); return !isNaN(n) && n > 0; },
    { message: "Stake amount must be a positive number" }
  ),
  /** Max 20 selections per slip (CLAUDE.md §7 BetSlip rules) */
  selections: z
    .array(SelectionSchema)
    .min(1, "At least 1 selection is required")
    .max(20, "Maximum 20 selections per slip"),
  idempotencyKey: z.string().min(1).max(128),
  oddsChangeAcceptance: z
    .enum(["ACCEPT_ANY", "ACCEPT_HIGHER", "REJECT_CHANGED"])
    .optional()
    .default("REJECT_CHANGED"),
});

export type PlaceBetPayload = z.input<typeof PlaceBetSchema>;
export type PlaceBetParsed = z.infer<typeof PlaceBetSchema>;

/**
 * POST /api/v1/bets/place success body (201). The route sends a FLAT envelope —
 * `{ success: true, ...PlaceBetResponse }` (bet.service.ts builds the response,
 * place.route spreads it) — NOT a `{ data }` wrapper. Parsed at the api-client
 * boundary so the confirmation renders the server's canonical numbers.
 */
export const placeBetResponseSchema = z.object({
  betSlipId: z.string(),
  status: z.string(),
  stakeAmount: z.string(),
  totalOdds: z.string(),
  potentialPayout: z.string(),
  acceptedAt: z.string(),
});
export type PlaceBetResponseParsed = z.infer<typeof placeBetResponseSchema>;

/* ── Bet history (My Bets) ─────────────────────────────────────────────────
   Read models for GET /api/v1/bets (list) and GET /api/v1/bets/:betId (detail).
   Mirror the BetSlipItem / BetLegItem contract (types/bets.ts) EXACTLY so
   fixtures are parsed from the schema, never hand-shaped (the placeBet
   `.data`-drift lesson). Server numbers are rendered verbatim — the client
   never recomputes a payout or infers an outcome (ADR-0008 §3). */

/** Bet-slip status as the contract models it — the full BetStatus enum. */
export const betStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "REJECTED",
  "OPEN",
  "WON",
  "LOST",
  "VOID",
  "CASHED_OUT",
  "SETTLED",
]);

/** Per-leg outcome as the server states it. */
export const betLegStatusSchema = z.enum(["OPEN", "WON", "LOST", "VOID"]);

export const betLegItemSchema = z.object({
  id: z.string(),
  status: betLegStatusSchema,
  odds: z.string(),
  selectionName: z.string(),
  marketName: z.string(),
  eventName: z.string(),
  result: z.string().nullable(),
});

/* metadata is DB JSON passed through untyped (bet.service `slip.metadata as any`)
   — it may be null, absent, or missing keys. My Bets does not render it, so the
   schema stays permissive (known keys optional, non-strict) to parse real
   payloads without rejecting the whole slip on a metadata drift. */
export const betSlipMetadataSchema = z
  .object({
    exciseTax: z.string().optional(),
    effectiveStake: z.string().optional(),
    grossPayout: z.string().optional(),
    netWinnings: z.string().optional(),
    wht: z.string().optional(),
    oddsChangeAcceptance: z.string().optional(),
  })
  .nullish();

export const betSlipItemSchema = z.object({
  id: z.string(),
  type: z.enum(["SINGLE", "MULTI", "SYSTEM"]),
  status: betStatusSchema,
  stakeAmount: z.string(),
  totalOdds: z.string(),
  potentialPayout: z.string(),
  settledPayout: z.string().nullable(),
  currency: z.string(),
  legs: z.array(betLegItemSchema),
  acceptedAt: z.string().nullable(),
  settledAt: z.string().nullable(),
  createdAt: z.string(),
  metadata: betSlipMetadataSchema,
});

export type BetLegItemParsed = z.infer<typeof betLegItemSchema>;
export type BetSlipItemParsed = z.infer<typeof betSlipItemSchema>;
