/* ─────────────────────────────────────────────
   App-version floor — admin request schema (ADR-0008 M2)
   ───────────────────────────────────────────── */

import { z } from "zod";
import { isValidSemver } from "../utils/semver.js";

/** Body for setting the money-endpoint version floor (admin). Clearing is a DELETE. */
export const SetMinAppVersionSchema = z.object({
  minVersion: z
    .string()
    .trim()
    .refine(isValidSemver, "minVersion must be valid semver (MAJOR.MINOR.PATCH)"),
});

export type SetMinAppVersionInput = z.infer<typeof SetMinAppVersionSchema>;
