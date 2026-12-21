import { WalletService } from "./wallet.service.js";
import {
  LedgerEntryType,
  AccountType,
  BalanceKind,
  BonusStatus,
  Prisma,
  prisma as defaultPrisma,
  type PrismaClient,
  type BonusGrant,
} from "@repo/db";
import { ValidationError, BONUS_CAMPAIGN_REGISTRATION } from "@repo/shared";
import { config } from "../config.js";

// Time unit for the expiry-clock arithmetic. Not a business limit — the tunable
// window is the per-grant snapshotted `expiryDays`; this only converts it to ms.
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface BonusServiceDeps {
  walletService?: WalletService;
  db?: PrismaClient;
}

/**
 * Promotions-context bonus grants (ADR-0005 Phase A — foundation only).
 *
 * A bonus grant is a balanced ledger pair — player wallet +amount / OPERATOR_PROMO
 * −amount — that sums to zero. This service owns the bonus *semantics*; the actual
 * money movement is delegated to the existing `WalletService.postDoubleEntry`
 * primitive (PAM). No new posting logic is introduced here, and Wallet.balance is
 * never written directly.
 *
 * Phase A is deliberately un-wired: this primitive is callable and tested but is
 * NOT invoked from `register` or any other flow. Withdrawal/wagering rules and
 * auto-credit are Phase B, pending the open product decisions in ADR-0005.
 */
export class BonusService {
  private walletService: WalletService;
  private db: PrismaClient;

  constructor(deps?: BonusServiceDeps) {
    this.walletService = deps?.walletService ?? new WalletService();
    this.db = deps?.db ?? defaultPrisma;
  }

  /**
   * The user's bonus-funding grant, if any — the grant that owns the segregated
   * Wallet.bonusAmount bucket (ADR-0006 B-impl-4/5 placement draw). Placement uses
   * this to tag a bonus-funded bet (BetSlip.bonusGrantId) so wagering accrual
   * (B-impl-5) can attribute it. Read-only — NO money moves here.
   *
   * Matches BOTH ACTIVE and WAGERING: the first settled bonus-funded bet flips the
   * grant ACTIVE → WAGERING (D6), but the bonus bucket is still funded and further
   * bets must keep drawing from it. Filtering on ACTIVE alone would silently drop a
   * WAGERING grant, so subsequent bets would fall back to CASH while bonusAmount is
   * non-zero — breaking bonus-first (§5.2) mid-wagering. Terminal grants (CLEARED /
   * EXPIRED / FORFEITED) are excluded — their bucket has been converted or reversed.
   *
   * v1 grants one registration bonus per user, so at most one is non-terminal;
   * `orderBy activatedAt asc` deterministically spends the oldest first if that ever
   * changes. Returns null when the user has no fundable grant (cash-only).
   *
   * LAG-WINDOW GUARD (B-impl-7): the filter also requires `expiresAt > now`. The expiry
   * sweep is eventually-consistent (it runs on a cadence), but placement is real-time —
   * so a grant that is past its `expiresAt` but not yet swept must NOT fund a bet. The
   * status filter alone is insufficient during that lag window; the time filter closes
   * it. (A grant with the requirement met has already CLEARED and is excluded by status.)
   */
  async getFundingGrant(userId: string): Promise<BonusGrant | null> {
    return this.db.bonusGrant.findFirst({
      where: {
        userId,
        status: { in: [BonusStatus.ACTIVE, BonusStatus.WAGERING] },
        expiresAt: { gt: new Date() },
      },
      orderBy: { activatedAt: "asc" },
    });
  }

  /**
   * Expiry sweep (ADR-0006 B-impl-7 — the final state-machine transition). Batch-scans
   * every grant past its `expiresAt` that is still non-terminal (ACTIVE/WAGERING) and
   * expires each one, forfeiting the remaining bonus bucket. Driven by the repeatable
   * BONUS_EXPIRY_SWEEP job on the SINGLE platform bonus worker (no second consumer).
   *
   * Crash-safe + idempotent: each grant is expired in its OWN transaction (CAS + forfeit
   * atomic), so a crash mid-sweep resumes cleanly next tick — already-EXPIRED grants are
   * excluded by the status filter and never double-forfeited. A concurrent settlement
   * that CLEARS the same grant races cleanly per-grant: whichever CAS lands first wins,
   * the loser matches zero rows and no-ops (money moves exactly once — converted OR
   * forfeited, never both). `now` is injectable so the logic is testable without waiting
   * on real timers.
   */
  async sweepExpiredGrants(now: Date = new Date()): Promise<{ swept: number }> {
    // Uses @@index([status, expiresAt]) — no full scan. Only ids/userIds are loaded;
    // each grant's terminal decision (and its bucket) is re-read under the row lock.
    const overdue = await this.db.bonusGrant.findMany({
      where: {
        status: { in: [BonusStatus.ACTIVE, BonusStatus.WAGERING] },
        expiresAt: { lte: now },
      },
      select: { id: true, userId: true },
    });

    let swept = 0;
    for (const grant of overdue) {
      swept += await this.expireGrant(grant.id, grant.userId, now);
    }
    return { swept };
  }

  /**
   * Expire ONE grant atomically. CAS ACTIVE/WAGERING (and still past `expiresAt`) →
   * EXPIRED + `expiredAt`, then forfeit the whole remaining bonus bucket via a balanced
   * Σ=0 pair — player BONUS debit / OPERATOR_PROMO credit, the exact mirror of
   * activation's `creditBonus` (D10: reverse the whole remainder, no pro-rating). An
   * empty bucket forfeits nothing (no vacuous zero-value posting — the CL-7 pattern).
   * Idempotent on `bonusgrant:expire:{id}`. Returns 1 if this call expired the grant, 0
   * if the CAS lost (already terminal / raced a clearing settlement).
   */
  private async expireGrant(grantId: string, userId: string, now: Date): Promise<number> {
    return this.db.$transaction(async (tx) => {
      const cas = await tx.bonusGrant.updateMany({
        where: {
          id: grantId,
          status: { in: [BonusStatus.ACTIVE, BonusStatus.WAGERING] },
          expiresAt: { lte: now },
        },
        data: { status: BonusStatus.EXPIRED, expiredAt: now },
      });
      if (cas.count === 0) return 0; // lost the race / already terminal — no-op

      const wallet = await tx.wallet.findUniqueOrThrow({
        where: { userId },
        select: { bonusAmount: true },
      });
      const bucket = Number(wallet.bonusAmount);
      if (bucket > 0) {
        await this.walletService.postDoubleEntry(
          {
            userId,
            amount: bucket,
            type: LedgerEntryType.BONUS_DEBIT,
            operatorAccountType: AccountType.OPERATOR_PROMO,
            idempotencyKey: `bonusgrant:expire:${grantId}`,
            direction: "DEBIT",
            reference: `Bonus expired → forfeited: ${grantId}`,
            balanceKind: BalanceKind.BONUS,
            bonusGrantId: grantId,
            metadata: { grantId, reason: "EXPIRED" },
          },
          tx
        );
      }
      return 1;
    });
  }

  /**
   * Create the PENDING registration bonus grant for a user (ADR-0006 B-impl-2).
   *
   * Called by the bonus worker on a USER_REGISTERED job — NEVER inside
   * `register()`. Creates a BonusGrant only: **no ledger posting, no wallet or
   * bonus-balance change, no `expiresAt`** (the expiry clock starts at ACTIVATION,
   * D5). The amount and wagering policy come from config and are SNAPSHOTTED onto
   * the grant so later config changes never mutate a live grant.
   *
   * Idempotent per (userId, campaignKey): a redelivered USER_REGISTERED yields
   * exactly ONE grant. An existing grant is returned untouched (fast path); the
   * @@unique([userId, campaignKey]) constraint is the race backstop (P2002 → no-op).
   */
  async createRegistrationGrant(params: {
    userId: string;
  }): Promise<{ grant: BonusGrant; created: boolean }> {
    const campaignKey = BONUS_CAMPAIGN_REGISTRATION;
    const where = { userId_campaignKey: { userId: params.userId, campaignKey } };

    const existing = await this.db.bonusGrant.findUnique({ where });
    if (existing) return { grant: existing, created: false };

    const amount = config.registrationBonusAmount;
    const wageringMultiplier = config.bonusWageringMultiplier;

    try {
      const grant = await this.db.bonusGrant.create({
        data: {
          userId: params.userId,
          campaignKey,
          // status defaults PENDING; no expiresAt yet (clock starts at ACTIVATION).
          amount,
          wageringMultiplier,
          minOdds: config.bonusMinOdds,
          expiryDays: config.bonusExpiryDays,
          wageringRequired: amount * wageringMultiplier,
        },
      });
      return { grant, created: true };
    } catch (err) {
      // Race backstop: a concurrent redelivery won the unique constraint first.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const grant = await this.db.bonusGrant.findUniqueOrThrow({ where });
        return { grant, created: false };
      }
      throw err;
    }
  }

  /**
   * Credit a promotional/registration bonus as a balanced double-entry pair
   * (player +amount BONUS_CREDIT / OPERATOR_PROMO −amount), Σ=0. Idempotent on
   * `bonusKey`: a re-invocation with the same key returns the existing pair and
   * credits exactly once — the hook a future "one bonus per player" rule builds on.
   *
   * `balanceKind` selects the segregated bucket (ADR-0006 §3): defaults CASH
   * (Phase-A behaviour, unchanged) but B-impl-3 activation passes BONUS so the
   * credit lands in the non-withdrawable Wallet.bonusAmount. `bonusGrantId` tags
   * both legs to the grant for reconciliation (§8). No new posting logic — this
   * still delegates to the existing postDoubleEntry primitive.
   */
  async creditBonus(
    params: {
      userId: string;
      amount: number;
      bonusKey: string;
      reference?: string;
      metadata?: Prisma.InputJsonValue;
      balanceKind?: BalanceKind;
      bonusGrantId?: string;
    },
    txClient?: Prisma.TransactionClient
  ) {
    if (params.amount <= 0) {
      throw new ValidationError("Bonus amount must be greater than zero");
    }

    return this.walletService.postDoubleEntry(
      {
        userId: params.userId,
        amount: params.amount,
        type: LedgerEntryType.BONUS_CREDIT,
        operatorAccountType: AccountType.OPERATOR_PROMO,
        idempotencyKey: params.bonusKey,
        direction: "CREDIT",
        reference: params.reference,
        metadata: params.metadata,
        balanceKind: params.balanceKind,
        bonusGrantId: params.bonusGrantId,
      },
      txClient
    );
  }

  /**
   * Activate a user's PENDING registration bonus grant on KYC_VERIFIED (ADR-0006
   * B-impl-3). Called by the platform bonus worker — NEVER inside the admin VERIFY
   * action, which emits the event out-of-band so a bonus failure can't break the
   * KYC transition.
   *
   * Flips the grant PENDING → ACTIVE and credits `grant.amount` into the segregated
   * BONUS bucket (player +bonus in Wallet.bonusAmount / OPERATOR_PROMO −bonus, Σ=0),
   * then starts the expiry clock: `expiresAt = activatedAt + grant.expiryDays` (the
   * SNAPSHOTTED policy value, D5 — the clock starts at ACTIVATION, not registration).
   *
   * Idempotent so a redelivered KYC_VERIFIED credits ONCE and activates ONCE: an
   * absent grant is a clean no-op, and an in-transaction compare-and-set on
   * status = PENDING gates the flip + credit — a redelivery (grant already ACTIVE)
   * or a lost race matches zero rows and rolls back, and the credit is additionally
   * keyed on `bonusgrant:activate:{id}`. Does NOT start wagering accrual, touch
   * placement/withdrawal, or convert to cash.
   */
  async activateRegistrationGrant(params: {
    userId: string;
  }): Promise<{ activated: boolean; grantId?: string }> {
    const campaignKey = BONUS_CAMPAIGN_REGISTRATION;
    const where = { userId_campaignKey: { userId: params.userId, campaignKey } };

    // No grant for this user → clean no-op (never registered a grant, or a
    // different campaign). Not an error; there is simply nothing to activate.
    const grant = await this.db.bonusGrant.findUnique({ where });
    if (!grant) return { activated: false };

    const activatedAt = new Date();
    const expiresAt = new Date(activatedAt.getTime() + grant.expiryDays * MS_PER_DAY);

    return this.db.$transaction(async (tx) => {
      // Compare-and-set: only a PENDING grant flips to ACTIVE. A redelivery (grant
      // already ACTIVE/…) or a lost concurrent race matches zero rows here → clean
      // no-op, so PENDING → ACTIVE and the credit happen exactly once.
      const cas = await tx.bonusGrant.updateMany({
        where: { id: grant.id, status: BonusStatus.PENDING },
        data: { status: BonusStatus.ACTIVE, activatedAt, expiresAt },
      });
      if (cas.count === 0) {
        return { activated: false, grantId: grant.id };
      }

      // Credit the snapshotted amount into the non-withdrawable BONUS bucket,
      // balanced against OPERATOR_PROMO, tagged with the grant. Same transaction as
      // the CAS → the grant is ACTIVE iff the credit committed (no partial state).
      await this.creditBonus(
        {
          userId: params.userId,
          amount: Number(grant.amount),
          bonusKey: `bonusgrant:activate:${grant.id}`,
          balanceKind: BalanceKind.BONUS,
          bonusGrantId: grant.id,
          reference: "Registration bonus activation",
          metadata: { campaignKey, grantId: grant.id },
        },
        tx
      );

      return { activated: true, grantId: grant.id };
    });
  }
}
