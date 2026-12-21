import { z } from "zod";
import { PLATFORM_FLAG_KEYS } from "../constants/platform-flags.js";

/**
 * Body for POST /api/v1/admin/payments/switches — flip one payment kill switch.
 * `flag` is constrained to the known keys; `enabled` is the new value.
 */
export const SetPlatformFlagSchema = z.object({
  flag: z.enum(PLATFORM_FLAG_KEYS),
  enabled: z.boolean(),
});

export type SetPlatformFlagInput = z.input<typeof SetPlatformFlagSchema>;
export type SetPlatformFlagParsed = z.infer<typeof SetPlatformFlagSchema>;
