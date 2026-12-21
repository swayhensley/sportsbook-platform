import { z } from "zod";

export const PlaceBetRequestSchema = z.object({
  type: z.enum(["SINGLE", "MULTI", "SYSTEM"]),
  stakeAmount: z.string().refine((val) => {
    const num = parseFloat(val);
    return !isNaN(num) && num > 0;
  }, { message: "Stake amount must be a positive number" }),
  selections: z.array(
    z.object({
      selectionId: z.string().min(1),
      acceptedOdds: z.string().refine((val) => {
        const num = parseFloat(val);
        return !isNaN(num) && num > 1.0;
      }, { message: "Accepted odds must be greater than 1.0" }),
    })
  ).min(1),
  idempotencyKey: z.string().min(1),
  oddsChangeAcceptance: z.enum(["ACCEPT_ANY", "ACCEPT_HIGHER", "REJECT_CHANGED"]).optional().default("REJECT_CHANGED"),
});

/** Output type (defaults applied) — use when you've already .parse()'d the schema */
export type PlaceBetRequestZod = z.infer<typeof PlaceBetRequestSchema>;
/** Input type (fields with defaults are optional) — use for the service layer signature */
export type PlaceBetRequestInput = z.input<typeof PlaceBetRequestSchema>;
