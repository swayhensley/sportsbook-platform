import { z } from "zod";

/**
 * Validates request query parameters for the games catalog list.
 */
export const GameQuerySchema = z.object({
  limit: z
    .string()
    .optional()
    .transform((val) => (val ? parseInt(val, 10) : 20)),
  offset: z
    .string()
    .optional()
    .transform((val) => (val ? parseInt(val, 10) : 0)),
  type: z.enum(["SLOT", "CRASH", "TABLE", "LIVE", "VIRTUAL"]).optional(),
  provider: z.string().trim().optional(),
  search: z.string().trim().optional(),
});

/**
 * Validates request body for launching a game session.
 */
export const GameLaunchRequestSchema = z.object({
  // Optional metadata sent by frontend (e.g. deviceType)
  deviceType: z.string().optional(),
});
