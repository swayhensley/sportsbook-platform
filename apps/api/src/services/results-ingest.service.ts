/* ─────────────────────────────────────────────
   Sportsbook Platform — Results ingest (B3a)

   Wires a provider /scores feed into settlement: for each finished match, match
   it to a SportEvent (by provider externalId), persist the score to MatchResult
   (the single result source), and settle via the grade() dispatch. No outcomes
   are ever supplied by hand — settlement derives them from the score.
   ───────────────────────────────────────────── */

import { prisma } from "@repo/db";
import type { ResultsProvider } from "@repo/shared";
import { SettlementService } from "./settlement.service.js";

export interface ResultsIngestResult {
  sportKey: string;
  finished: number;
  settled: number;
  unmatched: number;
  errors: string[];
}

export class ResultsIngestService {
  private provider: ResultsProvider;
  private settlement: SettlementService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private db: any;

  constructor(
    provider: ResultsProvider,
    settlement?: SettlementService,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    db?: any
  ) {
    this.provider = provider;
    this.settlement = settlement ?? new SettlementService();
    this.db = db ?? prisma;
  }

  /**
   * Pull finished results for a sport, populate MatchResult, and settle each
   * matched event. Idempotent: re-running re-records the same score and
   * settlement is a no-op for already-settled bets (Redis + ledger guards).
   */
  async ingestResults(sportKey: string): Promise<ResultsIngestResult> {
    const out: ResultsIngestResult = {
      sportKey,
      finished: 0,
      settled: 0,
      unmatched: 0,
      errors: [],
    };

    const results = await this.provider.getScores(sportKey);
    for (const r of results) {
      if (!r.completed) continue;
      out.finished++;

      const event = await this.db.sportEvent.findFirst({ where: { externalId: r.id } });
      if (!event) {
        out.unmatched++;
        continue;
      }

      try {
        await this.settlement.recordResultAndSettle(event.id, {
          homeScore: r.home_score,
          awayScore: r.away_score,
        });
        out.settled++;
      } catch (err) {
        out.errors.push(`event ${event.id}: ${(err as Error).message}`);
      }
    }

    return out;
  }
}
