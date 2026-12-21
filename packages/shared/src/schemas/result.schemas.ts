import { z } from "zod";

export const SelectionOutcomeSchema = z.object({
  selectionId: z.string().min(1),
  outcome: z.enum(["WON", "LOST", "VOID"]),
});

export const SettleEventSchema = z.object({
  eventId: z.string().min(1),
  selections: z.array(SelectionOutcomeSchema).min(1),
});

export type SettleEventInput = z.infer<typeof SettleEventSchema>;
export type SelectionOutcomeInput = z.infer<typeof SelectionOutcomeSchema>;

/**
 * Score-based settlement input (B3a). The result is the FINAL SCORE — outcomes
 * are derived in code by the single grade() dispatch, never supplied per
 * selection. This is the one result source: it is persisted to MatchResult and
 * read back by settlement.
 */
export const SettleByResultSchema = z.object({
  eventId: z.string().min(1),
  homeScore: z.number().int().min(0),
  awayScore: z.number().int().min(0),
});

export type SettleByResultInput = z.infer<typeof SettleByResultSchema>;
