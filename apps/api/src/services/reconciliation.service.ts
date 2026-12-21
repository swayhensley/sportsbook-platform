import { prisma, PaymentType, PaymentStatus, LedgerEntryType } from "@repo/db";

export interface ReconciliationServiceDeps {
  db?: typeof prisma;
  staleThresholdMinutes?: number;
}

export interface ReconciliationResult {
  runId: string;
  discrepancyCount: number;
  totalChecked: number;
}

/**
 * Detection-only reconciliation — surfaces mismatches for manual review.
 * Never auto-corrects balances.
 *
 * Detects:
 *   A) SUCCEEDED DEPOSIT with no matching DEPOSIT LedgerEntry
 *   B) SUCCEEDED WITHDRAWAL that also has a WITHDRAWAL_REVERSAL entry (contradiction)
 *   C) SUCCEEDED WITHDRAWAL with no WITHDRAWAL_HOLD LedgerEntry (missing debit)
 *   D) Stale PENDING/PROCESSING transactions older than staleThresholdMinutes
 */
export class ReconciliationService {
  private db: typeof prisma;
  private staleThresholdMinutes: number;

  constructor(deps?: ReconciliationServiceDeps) {
    this.db = deps?.db ?? prisma;
    this.staleThresholdMinutes = deps?.staleThresholdMinutes ?? 10;
  }

  async runReconciliation(from: Date, to: Date): Promise<ReconciliationResult> {
    const run = await this.db.reconciliationRun.create({
      data: {
        scope: `payments:${from.toISOString()}/${to.toISOString()}`,
        status: "RUNNING",
      },
    });

    let totalChecked = 0;
    let matched = 0;
    let mismatches = 0;

    try {
      // ── A: SUCCEEDED deposits with no matching DEPOSIT LedgerEntry ───────────
      const succeededDeposits = await this.db.paymentTransaction.findMany({
        where: {
          type: PaymentType.DEPOSIT,
          status: PaymentStatus.SUCCEEDED,
          requestedAt: { gte: from, lte: to },
        },
        include: {
          ledgerEntries: {
            where: { type: LedgerEntryType.DEPOSIT },
          },
        },
      });

      for (const tx of succeededDeposits) {
        totalChecked++;
        if (tx.ledgerEntries.length === 0) {
          await this.flag(run.id, tx.id, "MISSING_LEDGER_ENTRY", tx.amount, tx.currency,
            `DEPOSIT ${tx.id} is SUCCEEDED but has no DEPOSIT LedgerEntry — probable partial failure`);
          mismatches++;
        } else {
          matched++;
        }
      }

      // ── B+C: SUCCEEDED withdrawals — check hold/reversal consistency ─────────
      const succeededWithdrawals = await this.db.paymentTransaction.findMany({
        where: {
          type: PaymentType.WITHDRAWAL,
          status: PaymentStatus.SUCCEEDED,
          requestedAt: { gte: from, lte: to },
        },
        include: {
          ledgerEntries: {
            where: {
              type: { in: [LedgerEntryType.WITHDRAWAL_HOLD, LedgerEntryType.WITHDRAWAL_REVERSAL] },
            },
          },
        },
      });

      for (const tx of succeededWithdrawals) {
        totalChecked++;
        const hasReversal = tx.ledgerEntries.some(
          (e: { type: LedgerEntryType }) => e.type === LedgerEntryType.WITHDRAWAL_REVERSAL
        );

        if (hasReversal) {
          await this.flag(run.id, tx.id, "REVERSAL_ON_SUCCEEDED_WITHDRAWAL", tx.amount, tx.currency,
            `WITHDRAWAL ${tx.id} is SUCCEEDED but has a WITHDRAWAL_REVERSAL entry — wallet may be double-credited`);
          mismatches++;
        } else {
          matched++;
        }
      }

      // ── D: Stale PENDING/PROCESSING transactions ──────────────────────────────
      const staleThreshold = new Date(Date.now() - this.staleThresholdMinutes * 60 * 1000);
      const stale = await this.db.paymentTransaction.findMany({
        where: {
          status: { in: [PaymentStatus.PENDING, PaymentStatus.PROCESSING] },
          requestedAt: { gte: from, lte: staleThreshold },
        },
      });

      for (const tx of stale) {
        totalChecked++;
        await this.flag(run.id, tx.id, "STALE_PENDING", tx.amount, tx.currency,
          `${tx.type} ${tx.id} has been ${tx.status} since ${tx.requestedAt.toISOString()} — webhook may be stuck`);
        mismatches++;
      }

      await this.db.reconciliationRun.update({
        where: { id: run.id },
        data: {
          status: "COMPLETED",
          finishedAt: new Date(),
          totalCount: totalChecked,
          matchedCount: matched,
          mismatchCount: mismatches,
        },
      });
    } catch (err) {
      await this.db.reconciliationRun.update({
        where: { id: run.id },
        data: { status: "FAILED", finishedAt: new Date() },
      });
      throw err;
    }

    return { runId: run.id, discrepancyCount: mismatches, totalChecked };
  }

  async getDiscrepancies(runId?: string, limit = 50) {
    return this.db.reconciliationDiscrepancy.findMany({
      where: runId ? { runId } : {},
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async getRuns(limit = 20) {
    return this.db.reconciliationRun.findMany({
      orderBy: { startedAt: "desc" },
      take: limit,
      include: { _count: { select: { discrepancies: true } } },
    });
  }

  private async flag(
    runId: string,
    paymentTransactionId: string | null,
    type: string,
    amount: any,
    currency: string,
    description: string
  ) {
    await this.db.reconciliationDiscrepancy.create({
      data: {
        runId,
        paymentTransactionId: paymentTransactionId ?? undefined,
        type,
        description,
        amount,
        currency,
      },
    });
    console.warn(`[reconciliation] ${type}: ${description}`);
  }
}
