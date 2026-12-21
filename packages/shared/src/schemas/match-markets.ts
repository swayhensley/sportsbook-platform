/* ─────────────────────────────────────────────
   Sportsbook Platform — Match-Markets Boundary Contracts

   ADR-0002. Zod validation for provider market payloads. This is the
   silent-failure guard (the OddsPapi lesson): every field the bet engine relies
   on is validated at the provider boundary, so malformed/undefined fields are
   rejected and logged — never written as corrupt markets.
   ───────────────────────────────────────────── */

import { z } from "zod";

/**
 * A single outcome. `price` must be a finite decimal > 1.0 (valid decimal odds).
 * `point` (handicap/total line) is optional and may be negative or zero.
 * `description` (team/player subject) is optional. STRICT: unknown fields are
 * rejected so provider shape drift is caught, not silently absorbed.
 */
export const providerOutcomeSchema = z
  .object({
    name: z.string().min(1),
    price: z.number().finite().gt(1, "decimal odds must be > 1.0"),
    point: z.number().finite().optional(),
    description: z.string().min(1).optional(),
  })
  .strict();

/** A provider market: a non-empty key plus at least one outcome. */
export const providerMarketSchema = z
  .object({
    key: z.string().min(1),
    outcomes: z.array(providerOutcomeSchema).min(1, "market has no outcomes"),
  })
  .strict();

export type ValidatedProviderOutcome = z.infer<typeof providerOutcomeSchema>;
export type ValidatedProviderMarket = z.infer<typeof providerMarketSchema>;

/**
 * Market-family invariant enforced AFTER taxonomy mapping (defence in depth):
 * line-bearing markets must carry a numeric line; lineless markets must not.
 */
export const normalisedMarketSchema = z
  .object({
    marketType: z.enum([
      "ONE_X_TWO",
      "DOUBLE_CHANCE",
      "DRAW_NO_BET",
      "OVER_UNDER",
      "TEAM_TOTAL",
      "BTTS",
      "ASIAN_HANDICAP",
      "EUROPEAN_HANDICAP",
      "CORRECT_SCORE",
      "HALF_TIME_FULL_TIME",
      "PLAYER_PROP",
      "OUTRIGHT",
    ]),
    line: z.number().finite().nullable(),
    selections: z
      .array(
        z.object({
          role: z.string().min(1),
          name: z.string().min(1),
          odds: z.number().finite().gt(1),
        })
      )
      .min(1),
  })
  .superRefine((m, ctx) => {
    const lineBearing =
      m.marketType === "OVER_UNDER" ||
      m.marketType === "TEAM_TOTAL" ||
      m.marketType === "ASIAN_HANDICAP" ||
      m.marketType === "EUROPEAN_HANDICAP";
    if (lineBearing && m.line === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${m.marketType} requires a line` });
    }
    if (!lineBearing && m.line !== null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${m.marketType} must not carry a line` });
    }
  });

export type NormalisedMarket = z.infer<typeof normalisedMarketSchema>;
