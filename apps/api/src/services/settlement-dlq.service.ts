import { prisma, Prisma, SettlementDlqEntry } from "@repo/db";
import { NotFoundError } from "@repo/shared";
import { SettlementService, type SettlementBetResult } from "./settlement.service.js";

/**
 * Settlement Dead-Letter Queue service.
 *
 * Mirrors the webhook-retry DLQ pattern (workers/webhook-retry.worker.ts +
 * WebhookDlqEntry) for the settlement pipeline: when a SETTLE_BET job exhausts
 * its retries, the bet would otherwise stay ACCEPTED forever with no record.
 * recordFailure() captures enough to retry (betSlipId, job payload, attempts,
 * error); retry() re-runs settlement and clears the entry on success.
 */
export interface RecordSettlementFailureInput {
  betSlipId: string;
  jobId?: string;
  payload: unknown;
  failureReason: string;
  attemptsMade: number;
}

export interface SettlementDlqServiceDeps {
  settlementService?: SettlementService;
}

export interface SettlementRetryResult {
  entryId: string;
  resolved: boolean;
  outcome: SettlementBetResult["outcome"];
}

export class SettlementDlqService {
  private settlementService: SettlementService;

  constructor(deps?: SettlementDlqServiceDeps) {
    this.settlementService =
      deps?.settlementService ?? new SettlementService({ redis: null, queue: null });
  }

  /**
   * Persist a final settlement failure so it is visible and retryable.
   */
  async recordFailure(input: RecordSettlementFailureInput): Promise<SettlementDlqEntry> {
    return prisma.settlementDlqEntry.create({
      data: {
        betSlipId: input.betSlipId,
        jobId: input.jobId,
        payload: (input.payload ?? {}) as Prisma.InputJsonValue,
        failureReason: input.failureReason,
        attemptsMade: input.attemptsMade,
      },
    });
  }

  /**
   * Unresolved settlement DLQ entries for the admin screen (newest first).
   */
  async listUnresolved(limit = 100): Promise<SettlementDlqEntry[]> {
    return prisma.settlementDlqEntry.findMany({
      where: { resolvedAt: null },
      orderBy: { exhaustedAt: "desc" },
      take: limit,
    });
  }

  /**
   * Re-process a DLQ'd settlement. settleBet() is idempotent and transactional,
   * so this safely drives the bet out of ACCEPTED. The entry is marked resolved
   * unless the bet is still PARTIAL (other events not yet settled).
   */
  async retry(entryId: string): Promise<SettlementRetryResult> {
    const entry = await prisma.settlementDlqEntry.findUnique({ where: { id: entryId } });
    if (!entry) {
      throw new NotFoundError(`Settlement DLQ entry not found: ${entryId}`);
    }

    const result = await this.settlementService.settleBet(entry.betSlipId);

    // PARTIAL = legs from other events still open; leave the entry for a later retry.
    const resolved = result.outcome !== "PARTIAL";
    if (resolved && !entry.resolvedAt) {
      await prisma.settlementDlqEntry.update({
        where: { id: entryId },
        data: { resolvedAt: new Date() },
      });
    }

    return { entryId, resolved, outcome: result.outcome };
  }
}
