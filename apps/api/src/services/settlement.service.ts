import { createHash } from "node:crypto";
import { Redis } from "ioredis";
import { Queue } from "bullmq";
import { WalletService } from "./wallet.service.js";
import { calculateKenyaTax } from "./bet.service.js";
import { prisma, EventStatus, BetStatus, BetLegStatus, LedgerEntryType, AccountType, BalanceKind, BonusStatus, Prisma } from "@repo/db";
import type { SettleEventInput } from "@repo/shared";
import { NotFoundError, ValidationError } from "@repo/shared";
import { redis as redisSingleton } from "../redis.js";
import { platformQueue } from "../queues.js";
import { grade, UngradeableError, type MatchScore } from "./settlement/grade.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export type BetOutcome = "WON" | "LOST" | "VOID" | "PARTIAL" | "SKIPPED";

export interface SettlementBetResult {
  betSlipId: string;
  userId: string;
  outcome: BetOutcome;
  payout?: number;
}

export interface SettlementResult {
  eventId: string;
  resultHash: string;
  settledAt: string;
  betsProcessed: number;
  results: SettlementBetResult[];
}

// ── DI interface ──────────────────────────────────────────────────────────────

export interface SettlementServiceDeps {
  walletService?: WalletService;
  redis?: Redis | null;
  queue?: Queue | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db?: any;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function computeResultHash(
  eventId: string,
  selections: Array<{ selectionId: string; outcome: string }>
): string {
  const canonical = JSON.stringify({
    eventId,
    selections: [...selections].sort((a, b) =>
      a.selectionId.localeCompare(b.selectionId)
    ),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

// ── Service ───────────────────────────────────────────────────────────────────

export class SettlementService {
  private walletService: WalletService;
  private redis: Redis | null;
  private queue: Queue | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private db: any;

  constructor(deps?: SettlementServiceDeps) {
    this.walletService = deps?.walletService ?? new WalletService();
    this.redis = deps?.redis !== undefined ? deps.redis : redisSingleton;
    this.queue = deps?.queue !== undefined ? deps.queue : platformQueue;
    this.db = deps?.db ?? prisma;
  }

  /**
   * Grade every affected leg for an event result, then trigger per-bet settlement.
   *
   * Leg grading and bet finalisation are intentionally decoupled:
   *  - gradeLegsForEvent() updates only the legs belonging to this event (one tx per bet)
   *  - settleBet() evaluates the FULL bet once all its legs are resolved (sync when
   *    queue is absent, enqueued for the worker otherwise)
   *
   * Idempotent at the event level via Redis. Per-bet credits are idempotent via the
   * LedgerEntry.idempotencyKey unique constraint in walletService.
   */
  async settleEvent(input: SettleEventInput): Promise<SettlementResult> {
    if (!input.eventId) {
      throw new ValidationError("eventId is required for settlement");
    }
    const resultHash = computeResultHash(input.eventId, input.selections);
    const redisKey = `settle:processed:${input.eventId}:${resultHash}`;

    // 1. Redis idempotency — same result hash → no-op
    if (this.redis) {
      const cached = await this.redis.get(redisKey);
      if (cached) {
        return JSON.parse(cached) as SettlementResult;
      }
    }

    // 2. Build outcome map: selectionId → "WON" | "LOST" | "VOID"
    const outcomeMap = new Map<string, "WON" | "LOST" | "VOID">(
      input.selections.map((s) => [s.selectionId, s.outcome])
    );

    // 3. Load every open BetSlip with at least one leg in this event
    const betSlips = await this.db.betSlip.findMany({
      where: {
        status: { in: [BetStatus.ACCEPTED, BetStatus.PENDING] },
        legs: {
          some: {
            selection: { market: { eventId: input.eventId } },
          },
        },
      },
      include: {
        legs: {
          include: { selection: { include: { market: true } } },
        },
      },
    });

    const results: SettlementBetResult[] = [];

    // 4. For each bet: grade its legs for this event, then evaluate final outcome
    for (const slip of betSlips) {
      await this.gradeLegsForEvent(slip.id, outcomeMap, input.eventId);

      let result: SettlementBetResult;
      if (this.queue) {
        // Async path: worker evaluates the bet once the job is dequeued.
        // jobId is scoped to (bet, event) so the same event result never
        // double-enqueues, while different events each produce their own job.
        await this.queue.add(
          "SETTLE_BET",
          { betId: slip.id },
          {
            jobId: `settle-bet-${slip.id}-${input.eventId}`,
            attempts: 3,
            backoff: { type: "exponential", delay: 1000 },
          }
        );
        result = { betSlipId: slip.id, userId: slip.userId, outcome: "PARTIAL" };
      } else {
        // Synchronous path (no queue — dev / tests): settle inline so callers
        // get the final outcome immediately.
        result = await this.settleBet(slip.id);
      }
      results.push(result);
    }

    // 5. Mark event result as processed — 7-day TTL
    const summary: SettlementResult = {
      eventId: input.eventId,
      resultHash,
      settledAt: new Date().toISOString(),
      betsProcessed: betSlips.length,
      results,
    };
    if (this.redis) {
      await this.redis.setex(redisKey, 604800, JSON.stringify(summary));
    }

    return summary;
  }

  /**
   * Persist the final score for an event to MatchResult — the single result
   * source. Keyed by the provider identity (sport slug + event externalId) so it
   * matches what the /scores feed writes.
   */
  async recordMatchResult(eventId: string, score: MatchScore): Promise<void> {
    const event = await this.db.sportEvent.findUnique({
      where: { id: eventId },
      include: { sport: true },
    });
    if (!event) throw new NotFoundError(`Event not found: ${eventId}`);

    const externalId = event.externalId ?? eventId;
    const playedAt = new Date();

    // Close the event first, so nobody can bet on a result that is already known.
    await this.db.sportEvent.update({
      where: { id: eventId },
      data: { status: EventStatus.SETTLED },
    });
    await this.db.matchResult.upsert({
      where: { sportKey_externalId: { sportKey: event.sport.slug, externalId } },
      update: { homeScore: score.homeScore, awayScore: score.awayScore, playedAt },
      create: {
        sportKey: event.sport.slug,
        externalId,
        homeName: event.homeName ?? "",
        awayName: event.awayName ?? "",
        homeScore: score.homeScore,
        awayScore: score.awayScore,
        playedAt,
      },
    });
  }

  /**
   * Settle an event from its recorded MatchResult. Reads the final score from
   * MatchResult, derives every leg's outcome through the single grade() dispatch
   * (1X2 / DC / O/U / BTTS), then delegates to settleEvent — the proven
   * finalisation engine. This is the ONE grading path: outcomes are never
   * supplied per selection here.
   */
  async settleEventByResult(eventId: string): Promise<SettlementResult> {
    const event = await this.db.sportEvent.findUnique({
      where: { id: eventId },
      include: { sport: true },
    });
    if (!event) throw new NotFoundError(`Event not found: ${eventId}`);

    const externalId = event.externalId ?? eventId;
    const matchResult = await this.db.matchResult.findUnique({
      where: { sportKey_externalId: { sportKey: event.sport.slug, externalId } },
    });
    if (!matchResult) {
      throw new NotFoundError(`No MatchResult recorded for event: ${eventId}`);
    }
    const score: MatchScore = {
      homeScore: matchResult.homeScore,
      awayScore: matchResult.awayScore,
    };

    // Only grade selections that actually back a bet leg in this event.
    const selections = await this.db.selection.findMany({
      where: { market: { eventId }, betLegs: { some: {} } },
      include: { market: true },
    });

    const graded: Array<{ selectionId: string; outcome: "WON" | "LOST" | "VOID" }> = [];
    for (const sel of selections) {
      const marketType = sel.market.marketType;
      const line = sel.market.line !== null ? Number(sel.market.line) : null;
      let outcome: "WON" | "LOST" | "VOID";
      try {
        if (!marketType) throw new UngradeableError("market has no marketType");
        outcome = grade(marketType, line, sel.providerSelectionId ?? "", score);
      } catch (err) {
        // Money-path safety: an ungradeable leg is VOID/refunded, never crashes
        // settlement. Unreachable under the allowlist (only gradeable types OPEN).
        outcome = "VOID";
        console.warn(
          `[settlement] VOID ungradeable selection ${sel.id}: ${(err as Error).message}`
        );
      }
      graded.push({ selectionId: sel.id, outcome });
    }

    if (graded.length === 0) {
      return {
        eventId,
        resultHash: computeResultHash(eventId, []),
        settledAt: new Date().toISOString(),
        betsProcessed: 0,
        results: [],
      };
    }

    return this.settleEvent({ eventId, selections: graded });
  }

  /**
   * Record the score and settle in one step — the ingress used by the result
   * routes and the /scores ingest worker.
   */
  async recordResultAndSettle(eventId: string, score: MatchScore): Promise<SettlementResult> {
    await this.recordMatchResult(eventId, score);
    return this.settleEventByResult(eventId);
  }

  /**
   * Grade all OPEN legs in a specific event for one bet slip.
   * Runs in its own transaction — safe to call concurrently across bets.
   * Re-checks the slip status inside the tx to guard against concurrent settlement.
   */
  private async gradeLegsForEvent(
    betSlipId: string,
    outcomeMap: Map<string, "WON" | "LOST" | "VOID">,
    eventId: string
  ): Promise<void> {
    const now = new Date();
    await this.db.$transaction(async (tx: Prisma.TransactionClient) => {
      const current = await tx.betSlip.findUnique({
        where: { id: betSlipId },
        include: {
          legs: { include: { selection: { include: { market: true } } } },
        },
      });

      if (!current || !["ACCEPTED", "PENDING"].includes(current.status)) return;

      for (const leg of current.legs) {
        if (leg.selection.market.eventId !== eventId) continue;
        if (leg.status !== BetLegStatus.OPEN) continue;

        const outcome = outcomeMap.get(leg.selectionId);
        if (!outcome) continue;

        await tx.betLeg.update({
          where: { id: leg.id },
          data: {
            status:
              outcome === "WON"
                ? BetLegStatus.WON
                : outcome === "LOST"
                  ? BetLegStatus.LOST
                  : BetLegStatus.VOID,
            settledAt: now,
          },
        });
      }
    });
  }

  /**
   * Evaluate a bet's final outcome once all its legs have been graded.
   *
   * Called by the SETTLE_BET worker after each event result, and inline by
   * settleEvent() when no queue is configured.
   *
   * Returns PARTIAL if any leg is still OPEN (another event hasn't settled yet).
   * Returns SKIPPED if the bet is already settled (idempotency guard).
   * Otherwise settles in a $transaction and credits/refunds the wallet.
   */
  public async settleBet(betId: string): Promise<SettlementBetResult> {
    // Load the current state outside the transaction for a quick short-circuit.
    const slip = await this.db.betSlip.findUnique({
      where: { id: betId },
      include: { legs: true },
    });

    if (!slip) {
      return { betSlipId: betId, userId: "unknown", outcome: "SKIPPED" };
    }

    if (!["ACCEPTED", "PENDING"].includes(slip.status)) {
      return { betSlipId: betId, userId: slip.userId, outcome: "SKIPPED" };
    }

    // A LOST leg ends the acca immediately — no need to wait for remaining events.
    // Check LOST before OPEN so multi-event bets are settled as LOST as soon as
    // any leg fails, regardless of how many legs are still pending.
    const hasAnyLost = slip.legs.some((l: any) => l.status === BetLegStatus.LOST);
    if (!hasAnyLost) {
      const hasOpen = slip.legs.some((l: any) => l.status === BetLegStatus.OPEN);
      if (hasOpen) {
        return { betSlipId: betId, userId: slip.userId, outcome: "PARTIAL" };
      }
    }

    // Either a LOST leg was found (settle LOST regardless of other open legs),
    // or all legs are graded — finalise inside a transaction.
    return this.db.$transaction(
      async (tx: Prisma.TransactionClient) => {
        // Re-read inside tx to guard against a concurrent SETTLE_BET job
        // that committed between the outer findUnique and this tx start.
        const current = await tx.betSlip.findUnique({
          where: { id: betId },
          include: { legs: true },
        });

        if (!current || !["ACCEPTED", "PENDING"].includes(current.status)) {
          return {
            betSlipId: betId,
            userId: slip.userId,
            outcome: "SKIPPED" as BetOutcome,
          };
        }

        const allLegs = current.legs;
        const now = new Date();

        const hasLost = allLegs.some((l: any) => l.status === BetLegStatus.LOST);
        const allVoid = allLegs.every((l: any) => l.status === BetLegStatus.VOID);

        // Any leg lost → whole acca LOST, no payout
        if (hasLost) {
          await tx.betSlip.update({
            where: { id: betId },
            data: { status: BetStatus.LOST, settledAt: now },
          });
          // ADR-0006 B-impl-5: a LOST bonus-funded bet still risked its stake, so it
          // accrues toward wagering (same tx as the status flip).
          await this.accrueWagering(tx, current, now);
          await this.enqueueNotification(betId, slip.userId, "LOST", 0);
          return {
            betSlipId: betId,
            userId: slip.userId,
            outcome: "LOST" as BetOutcome,
          };
        }

        // Every leg voided → full-stake refund
        if (allVoid) {
          const stakeAmount = Number(slip.stakeAmount);

          // Link the refund group back to the original placement (stake) group so the
          // reversal is traceable — mirrors the withdrawal-reversal linkage. The
          // placement player entry (type BET_DEBIT, wallet-side) carries the group id.
          const placementPlayer = await tx.ledgerEntry.findFirst({
            where: {
              betSlipId: betId,
              type: LedgerEntryType.BET_DEBIT,
              walletId: { not: null },
            },
          });

          // ADR-0003 Phase B (void): the stake refund is the exact reversal of the
          // placement pair — player +stake / operator(OPERATOR_PNL) −stake, one
          // transactionGroupId, summing to zero. Posted with the settlement txClient so
          // the VOID status update and the refund pair commit (or roll back) atomically.
          // Idempotent on `settle:void:${betId}` — a re-settle / DLQ-retry refunds the
          // stake ONCE (a double refund creates money).
          //
          // ADR-0006 B-impl-5/6 (D3): the refund must land in the SAME bucket the stake
          // was drawn from — but ONLY while the grant is still live. Status-aware, the
          // same rule as the win credit (§5.3): a bonus-funded void returns to the BONUS
          // bucket (tagged) while the grant is ACTIVE/WAGERING, never leaking into cash.
          // If the grant has since gone TERMINAL (e.g. another bet CLEARED it before this
          // one voided) the refund goes to CASH instead — refunding to a terminal grant's
          // BONUS bucket would STRAND the money (it can't fund new bets, can't convert,
          // and the expiry sweep skips terminal grants). Rule: terminal → CASH (holds for
          // CLEARED now, and EXPIRED/FORFEITED once B-impl-7 adds them). A cash-funded
          // void stays CASH exactly as before. No wagering progress accrues on a VOID
          // (nothing was risked); accrueWagering is intentionally NOT called on this branch.
          let refundKind: BalanceKind = BalanceKind.CASH;
          let refundGrantId: string | undefined;
          if (current.bonusGrantId) {
            const grant = await tx.bonusGrant.findUniqueOrThrow({
              where: { id: current.bonusGrantId },
              select: { status: true },
            });
            const terminal: BonusStatus[] = [
              BonusStatus.CLEARED,
              BonusStatus.EXPIRED,
              BonusStatus.FORFEITED,
            ];
            if (!terminal.includes(grant.status)) {
              refundKind = BalanceKind.BONUS;
              refundGrantId = current.bonusGrantId;
            }
          }
          await this.walletService.postDoubleEntry(
            {
              userId: slip.userId,
              amount: stakeAmount,
              type: LedgerEntryType.BET_REFUND,
              operatorAccountType: AccountType.OPERATOR_PNL,
              idempotencyKey: `settle:void:${betId}`,
              direction: "CREDIT",
              reference: `Bet void refund: ${betId}`,
              betSlipId: betId,
              balanceKind: refundKind,
              bonusGrantId: refundGrantId,
              metadata: { reversalOf: placementPlayer?.transactionGroupId ?? null },
            },
            tx
          );
          await tx.betSlip.update({
            where: { id: betId },
            data: {
              status: BetStatus.VOID,
              settledAt: now,
              settledPayout: stakeAmount,
            },
          });
          await this.enqueueNotification(betId, slip.userId, "VOID", stakeAmount);
          return {
            betSlipId: betId,
            userId: slip.userId,
            outcome: "VOID" as BetOutcome,
            payout: stakeAmount,
          };
        }

        // WON — void legs contribute 1.0 to the odds product.
        // Payout is always recomputed from legs; slip.potentialPayout is ignored.
        const recalcOdds = allLegs.reduce(
          (product: number, leg: any) =>
            leg.status === BetLegStatus.VOID
              ? product // × 1.0
              : product * Number(leg.odds),
          1.0
        );

        const stakeAmount = Number(slip.stakeAmount);
        const { grossPayout, wht, netPayout } = calculateKenyaTax(stakeAmount, recalcOdds);

        // ADR-0006 §5.3 (B-impl-6): route a bonus-funded bet's winnings into the BONUS
        // bucket so they inherit the non-withdrawable restriction and clear together
        // with the grant. "Until cleared" is enforced on the grant's LIVE status: while
        // it is ACTIVE/WAGERING the net credits BONUS; once it is already CLEARED (a
        // late in-flight straggler settling after another bet cleared the grant) the
        // bonus phase is over, so the winnings go to CASH — never stranded in a dead
        // bonus bucket. Cash bets (no grant) always credit CASH, exactly as before.
        let winKind: BalanceKind = BalanceKind.CASH;
        let winGrantId: string | undefined;
        if (current.bonusGrantId) {
          const grant = await tx.bonusGrant.findUniqueOrThrow({
            where: { id: current.bonusGrantId },
            select: { status: true },
          });
          const live: BonusStatus[] = [BonusStatus.ACTIVE, BonusStatus.WAGERING];
          if (live.includes(grant.status)) {
            winKind = BalanceKind.BONUS;
            winGrantId = current.bonusGrantId;
          }
        }

        // Issue #62 (tax → OPERATOR_TAX): the winning payout is a balanced 3-entry
        // group, summing to zero, so the withheld tax lands in OPERATOR_TAX instead
        // of being absorbed in OPERATOR_PNL:
        //   player +net (wallet) / OPERATOR_PNL −gross / OPERATOR_TAX +wht
        // The player still receives EXACTLY net (= gross − wht) — no economic change;
        // only WHERE the already-computed tax is ledgered changes. calculateKenyaTax
        // is unchanged. Posted with the settlement txClient so the WON status update
        // and the group commit (or roll back) atomically. Idempotent on the anchor
        // key `settle:win:${betId}` — a re-settle / DLQ-retry posts the group ONCE.
        const winKey = `settle:win:${betId}`;
        await this.walletService.postLedgerGroup(
          {
            userId: slip.userId,
            entries: [
              {
                target: { kind: "WALLET" },
                amount: netPayout,
                type: LedgerEntryType.BET_WIN_CREDIT,
                idempotencyKey: winKey,
                reference: `Bet won: ${betId}`,
                betSlipId: betId,
                // The player net lands in BONUS for a live bonus-funded win, CASH otherwise.
                balanceKind: winKind,
                bonusGrantId: winGrantId,
              },
              {
                target: { kind: "ACCOUNT", accountType: AccountType.OPERATOR_PNL },
                amount: -grossPayout,
                type: LedgerEntryType.BET_WIN_CREDIT,
                idempotencyKey: `${winKey}:pnl`,
                reference: `Bet won (operator gross): ${betId}`,
                betSlipId: betId,
                balanceKind: winKind,
                bonusGrantId: winGrantId,
              },
              {
                target: { kind: "ACCOUNT", accountType: AccountType.OPERATOR_TAX },
                amount: wht,
                type: LedgerEntryType.BET_WIN_CREDIT,
                idempotencyKey: `${winKey}:tax`,
                reference: `Bet won (WHT to KRA): ${betId}`,
                betSlipId: betId,
                balanceKind: winKind,
                bonusGrantId: winGrantId,
              },
            ],
          },
          tx
        );
        await tx.betSlip.update({
          where: { id: betId },
          data: {
            status: BetStatus.WON,
            settledAt: now,
            settledPayout: netPayout,
          },
        });
        // ADR-0006 B-impl-5/6: a WON bonus-funded bet risked its stake, so it accrues
        // toward wagering (same tx as the status flip + payout group). Its winnings
        // were just routed above (BONUS while the grant is live, per §5.3). If this
        // accrual crosses the requirement, accrueWagering clears the grant and converts
        // the whole bonus bucket (grant remainder + these winnings) to cash — same tx.
        await this.accrueWagering(tx, current, now);
        await this.enqueueNotification(betId, slip.userId, "WON", netPayout);
        return {
          betSlipId: betId,
          userId: slip.userId,
          outcome: "WON" as BetOutcome,
          payout: netPayout,
        };
      },
      { maxWait: 15000, timeout: 15000 }
    );
  }

  /**
   * Accrue wagering progress for a just-settled bet (ADR-0006 B-impl-5/6). Called
   * INSIDE the settlement transaction on WON/LOST only (a VOID risked nothing, so
   * it never calls this). A cash-funded bet (no bonusGrantId) is a clean no-op —
   * cash never touches the wagering requirement (D2).
   *
   * Because the min-odds floor is enforced at PLACEMENT, every settled bonus-funded
   * bet qualifies in full: `counted = bonusFundedStake`. The accrual is recorded as
   * an auditable BonusWageringContribution row (D8) AND increments the grant's
   * snapshotted `wageringProgress`, then flips ACTIVE → WAGERING on the first accrual
   * (D6). A late in-flight bet whose grant is ALREADY CLEARED still records its
   * contribution (audit-faithful — it did risk bonus and settle) and increments the
   * counter harmlessly; the clearing CAS below simply no-ops.
   *
   * B-impl-6 — CLEARING: once `wageringProgress ≥ wageringRequired`, the grant clears
   * WAGERING → CLEARED and its whole bonus bucket converts to cash IN THIS SAME tx
   * (see clearGrantIfRequirementMet). Over-accrual clears exactly once.
   *
   * Idempotency: settleBet SKIPs a terminal bet before reaching this, so a
   * re-delivered / DLQ-retried settlement never double-accrues; the
   * @@unique([bonusGrantId, betSlipId]) on the contribution is the durable DB
   * backstop for a true concurrent double-settle (the loser's tx rolls back).
   */
  private async accrueWagering(
    tx: Prisma.TransactionClient,
    slip: { id: string; bonusGrantId: string | null; bonusFundedStake: Prisma.Decimal; totalOdds: Prisma.Decimal },
    settledAt: Date
  ): Promise<void> {
    const grantId = slip.bonusGrantId;
    if (!grantId) return; // cash-funded bet — never accrues (D2)

    const counted = Number(slip.bonusFundedStake); // whole stake qualifies (odds gated at placement)

    await tx.bonusWageringContribution.create({
      data: {
        bonusGrantId: grantId,
        betSlipId: slip.id,
        bonusFundedStake: slip.bonusFundedStake,
        counted,
        oddsBasis: slip.totalOdds,
        settledAt,
      },
    });

    // Increment progress; the returned row carries the POST-increment progress +
    // the snapshotted requirement, which the clearing check reads.
    const grant = await tx.bonusGrant.update({
      where: { id: grantId },
      data: { wageringProgress: { increment: counted } },
    });

    // ACTIVE → WAGERING on first accrual (D6). Compare-and-set: a grant already
    // WAGERING is a no-op, a terminal grant is never revived.
    await tx.bonusGrant.updateMany({
      where: { id: grantId, status: BonusStatus.ACTIVE },
      data: { status: BonusStatus.WAGERING },
    });

    await this.clearGrantIfRequirementMet(tx, grant, settledAt);
  }

  /**
   * CLEARED conversion (ADR-0006 §5.3, D9, B-impl-6). When accrued progress reaches
   * the snapshotted requirement, flip WAGERING → CLEARED and convert the ENTIRE
   * current bonus bucket (grant remainder + bonus-funded winnings) into withdrawable
   * cash — all inside the settlement tx that crossed the line.
   *
   * The WAGERING → CLEARED flip is a compare-and-set (updateMany) that locks the grant
   * row, so two concurrent settlements that both cross the requirement serialise: the
   * first flips + converts, the loser matches ZERO rows and converts nothing
   * (exactly-once). A late bet whose grant is already CLEARED matches zero rows too.
   */
  private async clearGrantIfRequirementMet(
    tx: Prisma.TransactionClient,
    grant: { id: string; userId: string; wageringProgress: Prisma.Decimal; wageringRequired: Prisma.Decimal },
    clearedAt: Date
  ): Promise<void> {
    if (Number(grant.wageringProgress) < Number(grant.wageringRequired)) return; // not met yet

    const cas = await tx.bonusGrant.updateMany({
      where: { id: grant.id, status: BonusStatus.WAGERING },
      data: { status: BonusStatus.CLEARED, clearedAt },
    });
    if (cas.count === 0) return; // lost race / already CLEARED — never double-convert

    // Convert the whole bonus bucket to cash as a PLAYER-INTERNAL balanced pair
    // (player −B BONUS / player +B CASH), one transactionGroupId, Σ=0 (D9: 2-leg,
    // the OPERATOR_PROMO expense stays put). Read the live bucket inside the tx — it
    // already reflects this bet's stake debit (at placement) and any winnings just
    // routed to BONUS. Nothing to convert (player wagered the whole bonus away and
    // lost) → the grant still CLEARS, we just skip the vacuous zero-value posting.
    //
    // SINGLE-GRANT ASSUMPTION (v1): the ENTIRE Wallet.bonusAmount is treated as this
    // grant's — valid because v1 grants exactly one bonus per user (@@unique([userId,
    // campaignKey]); getFundingGrant returns at most one non-terminal grant), so the
    // bucket can only ever hold one grant's money. The expiry-sweep forfeit
    // (BonusService.expireGrant) makes the same assumption. If multiple concurrent
    // grants per user are ever allowed, both must switch to per-grant bucket accounting.
    const wallet = await tx.wallet.findUniqueOrThrow({
      where: { userId: grant.userId },
      select: { bonusAmount: true },
    });
    const bucket = Number(wallet.bonusAmount);
    if (bucket <= 0) return;

    await this.walletService.postLedgerGroup(
      {
        userId: grant.userId,
        entries: [
          {
            target: { kind: "WALLET" },
            amount: -bucket,
            type: LedgerEntryType.BONUS_DEBIT,
            idempotencyKey: `bonusgrant:clear:${grant.id}`,
            reference: `Bonus cleared → cash: ${grant.id}`,
            balanceKind: BalanceKind.BONUS,
            bonusGrantId: grant.id,
          },
          {
            target: { kind: "WALLET" },
            amount: bucket,
            type: LedgerEntryType.ADJUSTMENT_CREDIT,
            idempotencyKey: `bonusgrant:clear:${grant.id}:cash`,
            reference: `Bonus cleared → cash: ${grant.id}`,
            balanceKind: BalanceKind.CASH,
            bonusGrantId: grant.id,
          },
        ],
      },
      tx
    );
  }

  private async enqueueNotification(
    betSlipId: string,
    userId: string,
    outcome: string,
    payout: number
  ): Promise<void> {
    if (!this.queue) return;
    try {
      await this.queue.add(
        "BET_SETTLED",
        { betSlipId, userId, outcome, payout },
        {
          jobId: `bet-settled-${betSlipId}`,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        }
      );
    } catch (error) {
      // Non-blocking — settlement already committed, notification is best-effort
      console.warn("Notification queue push failed:", error);
    }
  }
}
