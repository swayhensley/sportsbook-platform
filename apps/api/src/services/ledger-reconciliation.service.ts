import { prisma, Prisma, BalanceKind, ReconciliationStatus } from "@repo/db";
import { config } from "../config.js";
import { createSmsProvider, type SmsProvider } from "./sms-provider.js";

/**
 * Daily ledger-conservation reconciliation (Phase D lite) — the INDEPENDENT check
 * that the books balance, alerting on any divergence the write-time guards missed.
 *
 * READ-ONLY over money tables: it only ever SELECTs from Wallet/LedgerEntry and
 * writes to its own two report tables (LedgerReconciliationRun/Discrepancy). It
 * NEVER mutates a balance or a ledger row — the whole point is to report, not fix.
 * (grep-provable: no UPDATE/DELETE against Wallet, LedgerEntry or Account here.)
 *
 * Two double-entry conservation invariants, asserted over the WHOLE book (not a
 * time window — conservation is global; a windowed slice could split a group):
 *
 *   INV-1  per wallet: availableAmount == Σ(CASH ledger legs) AND
 *          bonusAmount == Σ(BONUS ledger legs), computed from LedgerEntry.amount
 *          alone — never trusting balanceAfter as a shortcut (an independent path
 *          to the same number). reservedAmount is intentionally excluded: it is
 *          not ledger-backed AND is structurally always zero — the "reserve" in the
 *          withdrawal flow is NOT a reservedAmount move. Initiating a withdrawal
 *          posts a WITHDRAWAL_HOLD double-entry (player −amount CASH leg / operator
 *          +amount) in one transaction, so availableAmount and Σ(CASH legs) both drop
 *          by the same amount — an in-flight withdrawal keeps INV-1 exactly balanced.
 *
 *   INV-2  per group: every transactionGroupId's legs sum to zero (and therefore
 *          the whole book of grouped legs sums to zero). Legacy single-entry rows
 *          (transactionGroupId IS NULL) predate double-entry and are not a "group",
 *          so they are excluded from the group-balance assertion — but their count is
 *          recorded in each run's metadata (metadata.ungroupedLegCount) so the blind
 *          spot is a live gauge that should only ever shrink as the backfill lands.
 *
 * Both invariants are evaluated with single-pass SQL aggregation (GROUP BY in the
 * database, returning only the rows that FAIL) — never per-row iteration in JS —
 * so this stays a fixed handful of queries whether the book has 100 or 10k wallets.
 */

export interface LedgerReconciliationServiceDeps {
  db?: typeof prisma;
  sms?: SmsProvider;
  alertPhone?: string;
}

export interface LedgerDiscrepancy {
  invariant: "INV1_WALLET" | "INV2_GROUP";
  walletId?: string;
  balanceKind?: BalanceKind;
  groupId?: string;
  /** The independently-computed number (Σ ledger legs, or 0 for a group). */
  expected: string;
  /** The stored/aggregate number (the wallet row, or the group's leg sum). */
  actual: string;
  /** actual − expected — the headline drift. */
  drift: string;
}

export interface LedgerReconciliationResult {
  runId: string;
  ok: boolean;
  walletsChecked: number;
  groupsChecked: number;
  /**
   * Count of legacy single-entry rows (transactionGroupId IS NULL) — excluded from
   * INV-2 by design (Phase C backfill deferral). Surfaced so the blind spot is a
   * number that should only ever shrink; also persisted to the run's metadata.
   */
  ungroupedLegCount: number;
  discrepancies: LedgerDiscrepancy[];
}

// Raw-query row shapes. All money numbers come back ::text so the exact
// Decimal(18,2) value is preserved end-to-end (no float rounding in JS).
interface Inv1Row {
  walletId: string;
  expectedCash: string;
  actualCash: string;
  cashDrift: string;
  expectedBonus: string;
  actualBonus: string;
  bonusDrift: string;
}

interface Inv2Row {
  groupId: string;
  groupSum: string;
}

interface CountRow {
  count: number;
}

export class LedgerReconciliationService {
  private db: typeof prisma;
  private sms: SmsProvider;
  private alertPhone: string | undefined;

  constructor(deps?: LedgerReconciliationServiceDeps) {
    this.db = deps?.db ?? prisma;
    this.sms = deps?.sms ?? createSmsProvider();
    this.alertPhone = deps?.alertPhone ?? config.reconciliationAlertPhone;
  }

  async runReconciliation(now: Date): Promise<LedgerReconciliationResult> {
    const run = await this.db.ledgerReconciliationRun.create({
      data: {
        status: ReconciliationStatus.RUNNING,
        runAt: now,
        metadata: { scope: "ledger-conservation:INV1-per-wallet,INV2-per-group" },
      },
    });

    try {
      const walletsChecked = await this.db.wallet.count();
      const groupsChecked = await this.countGroups();
      const ungroupedLegCount = await this.countUngroupedLegs();

      const discrepancies: LedgerDiscrepancy[] = [
        ...(await this.checkWalletInvariant()),
        ...(await this.checkGroupInvariant()),
      ];

      if (discrepancies.length > 0) {
        await this.persistDiscrepancies(run.id, discrepancies);
      }

      const ok = discrepancies.length === 0;
      await this.db.ledgerReconciliationRun.update({
        where: { id: run.id },
        data: {
          status: ReconciliationStatus.COMPLETED,
          ok,
          walletsChecked,
          groupsChecked,
          discrepancyCount: discrepancies.length,
          finishedAt: new Date(),
          metadata: {
            scope: "ledger-conservation:INV1-per-wallet,INV2-per-group",
            // The INV-2 blind spot as a number (Phase C backfill gauge).
            ungroupedLegCount,
          },
        },
      });

      if (!ok) {
        await this.alert(run.id, now, discrepancies);
      }

      return { runId: run.id, ok, walletsChecked, groupsChecked, ungroupedLegCount, discrepancies };
    } catch (err) {
      await this.db.ledgerReconciliationRun.update({
        where: { id: run.id },
        data: { status: ReconciliationStatus.FAILED, finishedAt: new Date() },
      });
      throw err;
    }
  }

  /**
   * INV-1 — single-pass SQL: per wallet, LEFT JOIN the per-BalanceKind ledger-leg
   * sums and return ONLY wallets whose stored bucket differs from its computed sum.
   * The comparison happens in the database (exact numeric), so JS only ever sees
   * genuine mismatches — this never iterates the ledger row-by-row.
   */
  private async checkWalletInvariant(): Promise<LedgerDiscrepancy[]> {
    const rows = await this.db.$queryRaw<Inv1Row[]>`
      SELECT w.id AS "walletId",
             COALESCE(c.total, 0)::text                         AS "expectedCash",
             w."availableAmount"::text                          AS "actualCash",
             (w."availableAmount" - COALESCE(c.total, 0))::text AS "cashDrift",
             COALESCE(b.total, 0)::text                         AS "expectedBonus",
             w."bonusAmount"::text                              AS "actualBonus",
             (w."bonusAmount" - COALESCE(b.total, 0))::text     AS "bonusDrift"
      FROM "Wallet" w
      LEFT JOIN (
        SELECT "walletId", SUM(amount) AS total
        FROM "LedgerEntry"
        WHERE "walletId" IS NOT NULL AND "balanceKind" = 'CASH'::"BalanceKind"
        GROUP BY "walletId"
      ) c ON c."walletId" = w.id
      LEFT JOIN (
        SELECT "walletId", SUM(amount) AS total
        FROM "LedgerEntry"
        WHERE "walletId" IS NOT NULL AND "balanceKind" = 'BONUS'::"BalanceKind"
        GROUP BY "walletId"
      ) b ON b."walletId" = w.id
      WHERE w."availableAmount" <> COALESCE(c.total, 0)
         OR w."bonusAmount"     <> COALESCE(b.total, 0)
    `;

    const discrepancies: LedgerDiscrepancy[] = [];
    for (const row of rows) {
      if (!new Prisma.Decimal(row.cashDrift).isZero()) {
        discrepancies.push({
          invariant: "INV1_WALLET",
          walletId: row.walletId,
          balanceKind: BalanceKind.CASH,
          expected: row.expectedCash,
          actual: row.actualCash,
          drift: row.cashDrift,
        });
      }
      if (!new Prisma.Decimal(row.bonusDrift).isZero()) {
        discrepancies.push({
          invariant: "INV1_WALLET",
          walletId: row.walletId,
          balanceKind: BalanceKind.BONUS,
          expected: row.expectedBonus,
          actual: row.actualBonus,
          drift: row.bonusDrift,
        });
      }
    }
    return discrepancies;
  }

  /**
   * INV-2 — single-pass SQL: GROUP BY transactionGroupId, return ONLY groups whose
   * signed legs fail to net to zero (HAVING SUM(amount) <> 0).
   */
  private async checkGroupInvariant(): Promise<LedgerDiscrepancy[]> {
    const rows = await this.db.$queryRaw<Inv2Row[]>`
      SELECT "transactionGroupId" AS "groupId", SUM(amount)::text AS "groupSum"
      FROM "LedgerEntry"
      WHERE "transactionGroupId" IS NOT NULL
      GROUP BY "transactionGroupId"
      HAVING SUM(amount) <> 0
    `;

    const discrepancies: LedgerDiscrepancy[] = [];
    for (const row of rows) {
      discrepancies.push({
        invariant: "INV2_GROUP",
        groupId: row.groupId,
        expected: "0",
        actual: row.groupSum,
        drift: row.groupSum,
      });
    }
    return discrepancies;
  }

  /** Count of distinct non-null transaction groups (the INV-2 denominator). */
  private async countGroups(): Promise<number> {
    const rows = await this.db.$queryRaw<CountRow[]>`
      SELECT COUNT(DISTINCT "transactionGroupId")::int AS count
      FROM "LedgerEntry"
      WHERE "transactionGroupId" IS NOT NULL
    `;
    // COUNT always yields exactly one row; reduce avoids indexed access (which is
    // T | undefined under noUncheckedIndexedAccess) without a defensive branch.
    return rows.reduce<number>((_acc, row) => row.count, 0);
  }

  /**
   * Count of legacy single-entry rows (transactionGroupId IS NULL) that INV-2
   * cannot assert on (Phase C backfill deferral). One COUNT query, recorded to the
   * run metadata as a live gauge of the blind spot — no behaviour change.
   */
  private async countUngroupedLegs(): Promise<number> {
    const rows = await this.db.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::int AS count
      FROM "LedgerEntry"
      WHERE "transactionGroupId" IS NULL
    `;
    return rows.reduce<number>((_acc, row) => row.count, 0);
  }

  private async persistDiscrepancies(
    runId: string,
    discrepancies: LedgerDiscrepancy[]
  ): Promise<void> {
    await this.db.ledgerReconciliationDiscrepancy.createMany({
      data: discrepancies.map((d) => ({
        runId,
        invariant: d.invariant,
        walletId: d.walletId ?? null,
        balanceKind: d.balanceKind ?? null,
        groupId: d.groupId ?? null,
        expected: d.expected,
        actual: d.actual,
        drift: d.drift,
      })),
    });
  }

  /**
   * A discrepancy is LOUD: an error-level log carrying the full records, plus an
   * SMS to the configured owner number (if any). Alerting must never break the run,
   * so a send failure is swallowed after logging.
   */
  private async alert(
    runId: string,
    now: Date,
    discrepancies: LedgerDiscrepancy[]
  ): Promise<void> {
    console.error(
      `[ledger-reconciliation] ✗ BOOK DOES NOT BALANCE — ${discrepancies.length} discrepancy(ies)`,
      { runId, at: now.toISOString(), discrepancies }
    );

    if (!this.alertPhone) return;

    const message =
      `Sportsbook Platform ALERT: ledger reconciliation FAILED — ${discrepancies.length} ` +
      `discrepancy(ies). runId=${runId}. Investigate the books immediately.`;
    try {
      await this.sms.send({ to: this.alertPhone, message });
    } catch (err) {
      console.error("[ledger-reconciliation] alert SMS failed to send", err);
    }
  }

  /** History for the runbook / admin surface. Newest first. */
  async getRuns(limit: number) {
    return this.db.ledgerReconciliationRun.findMany({
      orderBy: { startedAt: "desc" },
      take: limit,
      include: { _count: { select: { discrepancies: true } } },
    });
  }

  async getDiscrepancies(runId: string) {
    return this.db.ledgerReconciliationDiscrepancy.findMany({
      where: { runId },
      orderBy: { createdAt: "asc" },
    });
  }
}
