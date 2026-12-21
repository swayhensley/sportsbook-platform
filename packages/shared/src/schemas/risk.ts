/* ─────────────────────────────────────────────
   Sportsbook Platform — Risk Engine Zod Schemas
   
   Validation schemas for risk engine
   configuration and API inputs.
   ───────────────────────────────────────────── */

import { z } from "zod";

/** Risk threshold configuration */
export const RiskThresholdsSchema = z.object({
  autoAcceptMax: z.number().int().min(0).max(100),
  reduceMax: z.number().int().min(0).max(100),
  flagMax: z.number().int().min(0).max(100),
}).refine(
  (data) => data.autoAcceptMax < data.reduceMax && data.reduceMax < data.flagMax,
  { message: "Thresholds must be in ascending order: autoAccept < reduce < flag" }
);

/** Risk weight configuration */
export const RiskWeightsSchema = z.object({
  stakeVsLimit: z.number().min(0).max(100),
  eventExposure: z.number().min(0).max(100),
  selectionExposure: z.number().min(0).max(100),
  oddsMovementVelocity: z.number().min(0).max(100),
  bettorProfile: z.number().min(0).max(100),
}).refine(
  (data) => {
    const sum = data.stakeVsLimit + data.eventExposure + data.selectionExposure +
                data.oddsMovementVelocity + data.bettorProfile;
    return Math.abs(sum - 100) < 0.01;
  },
  { message: "Risk weights must sum to 100" }
);

/** Risk check request — validates bet slip before placement */
export const RiskCheckRequestSchema = z.object({
  userId: z.string().cuid(),
  selections: z.array(z.object({
    selectionId: z.string().cuid(),
    odds: z.string().regex(/^\d+\.\d{2,4}$/, "Odds must be a decimal string"),
  })).min(1).max(20),
  stakeAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Stake must be a valid amount"),
  betType: z.enum(["SINGLE", "ACCUMULATOR"]),
});

/** Request to get exposure for an event */
export const ExposureRequestSchema = z.object({
  eventId: z.string().cuid(),
});

/** Request to get bettor risk profile */
export const BettorProfileRequestSchema = z.object({
  userId: z.string().cuid(),
});
