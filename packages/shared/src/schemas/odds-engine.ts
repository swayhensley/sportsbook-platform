/* ─────────────────────────────────────────────
   Sportsbook Platform — Odds Engine Zod Schemas
   
   Validation schemas for odds compilation
   configuration and API inputs.
   ───────────────────────────────────────────── */

import { z } from "zod";

/** Valid event tiers */
export const EventTierSchema = z.enum([
  "TIER_1",
  "TIER_2",
  "TIER_3",
  "LIVE",
  "SPECIALS",
]);

/** Margin config for a single tier */
export const MarginConfigSchema = z.object({
  tier: EventTierSchema,
  overround: z
    .number()
    .min(1.0, "Overround must be ≥ 1.0 (100%)")
    .max(1.30, "Overround must be ≤ 1.30 (130%)"),
  label: z.string(),
});

/** Full margin config table */
export const MarginConfigTableSchema = z.object({
  TIER_1: z.number().min(1.0).max(1.30),
  TIER_2: z.number().min(1.0).max(1.30),
  TIER_3: z.number().min(1.0).max(1.30),
  LIVE: z.number().min(1.0).max(1.30),
  SPECIALS: z.number().min(1.0).max(1.30),
});

/** Request to compile odds for an event */
export const CompileOddsRequestSchema = z.object({
  eventId: z.string().cuid(),
  tier: EventTierSchema.optional(),
  forceRefresh: z.boolean().optional().default(false),
});

/** Request to get compiled odds for a sport */
export const GetOddsRequestSchema = z.object({
  sportKey: z.string().min(1),
  limit: z.number().int().min(1).max(100).optional().default(50),
  liveOnly: z.boolean().optional().default(false),
});
