/* ─────────────────────────────────────────────
   Sportsbook Platform — Odds feed boundary schema (FE→API)

   Zod validation for GET /api/v1/odds/:sportKey → { matches: OddsMatch[] }.
   Mirrors the OddsMatch type; the api-client Zod-parses every match at the
   boundary so a shape drift fails loud instead of rendering a broken odds row.
   Decimal odds are strings on the wire.
   ───────────────────────────────────────────── */

import { z } from "zod";

export const oddsMatchSchema = z.object({
  id: z.string(),
  sportKey: z.string(),
  sportTitle: z.string(),
  homeTeam: z.string(),
  awayTeam: z.string(),
  commenceTime: z.string(),
  isLive: z.boolean(),
  odds: z.object({
    home: z.string(),
    homeSelectionId: z.string().optional(),
    draw: z.string().nullable(),
    drawSelectionId: z.string().optional(),
    away: z.string(),
    awaySelectionId: z.string().optional(),
  }),
  bookmakerCount: z.number(),
  homeScore: z.string().nullable(),
  awayScore: z.string().nullable(),
});
export type OddsMatchParsed = z.infer<typeof oddsMatchSchema>;
