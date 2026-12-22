import { Redis } from "ioredis";
import { Queue } from "bullmq";
import { BetRepository } from "../repositories/bet.repository.js";
import { WalletService } from "./wallet.service.js";
import { BonusService } from "./bonus.service.js";
import { OddsQueryService } from "./odds/odds-query.service.js";
import { prisma, BetStatus, BetLegStatus, LedgerEntryType, BetType, AccountType, BalanceKind, Prisma } from "@repo/db";
import {
  ValidationError,
  NotFoundError,
  BetRejectedError,
  MarketSuspendedError,
  OddsChangedError,
  DuplicateBetError,
} from "@repo/shared";
import type { PlaceBetResponse, BetSlipItem, PlaceBetRequestInput } from "@repo/shared";
import { redis as redisSingleton } from "../redis.js";
import { platformQueue } from "../queues.js";
import { config } from "../config.js";

// ── Tax Formula ─────────────────────────────────────────────────────────────
// Lives ONLY here — never in routes, never in frontend, never in settlement
// without importing this exact function. (CLAUDE.md §6.2, Section 3.2)
export function calculateKenyaTax(stake: number, totalOdds: number) {
  const exciseTax = stake * 0.125;
  const effectiveStake = stake - exciseTax;
  const grossPayout = effectiveStake * totalOdds;
  const netWinnings = grossPayout - effectiveStake;
  const wht = netWinnings * 0.20;
  const netPayout = grossPayout - wht;
  return { exciseTax, effectiveStake, grossPayout, netWinnings, wht, netPayout };
}

// ── Dependency injection shape for unit testing ──────────────────────────────
export interface BetServiceDeps {
  betRepository?: BetRepository;
  walletService?: WalletService;
  bonusService?: BonusService;
  oddsQueryService?: OddsQueryService;
  redis?: Redis | null;
  queue?: Queue | null;
  // Accept any prisma-like object so unit tests can inject a minimal mock
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db?: any;
}

export class BetService {
  private betRepository: BetRepository;
  private walletService: WalletService;
  private bonusService: BonusService;
  private oddsQueryService: OddsQueryService;
  private redis: Redis | null;
  private queue: Queue | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private db: any;

  constructor(deps?: BetServiceDeps) {
    this.betRepository = deps?.betRepository ?? new BetRepository();
    this.walletService = deps?.walletService ?? new WalletService();
    this.bonusService = deps?.bonusService ?? new BonusService();
    this.oddsQueryService = deps?.oddsQueryService ?? new OddsQueryService();
    this.redis = deps?.redis !== undefined ? deps.redis : redisSingleton;
    this.queue = deps?.queue !== undefined ? deps.queue : platformQueue;
    this.db = deps?.db ?? prisma;
  }

  /**
   * Place a bet (single or acca).
   *
   * Flow matches Section 3.2 exactly:
   *  4. Redis idempotency check
   *  5. Odds freshness from OddsQueryService (Redis-first)
   *  6. Redis suspension check + DB status check
   *  7. Odds drift check (threshold 0.01)
   *  8. Tax calculation
   *  9. Atomic Prisma transaction: SELECT FOR UPDATE → debit → BetSlip + BetLegs
   * 10. Redis SETEX idempotency result (24h)
   * 11. BullMQ enqueue (non-blocking)
   */
  async placeBet(userId: string, payload: PlaceBetRequestInput): Promise<PlaceBetResponse> {
    const {
      type,
      stakeAmount,
      selections,
      idempotencyKey,
      oddsChangeAcceptance = "REJECT_CHANGED",
    } = payload;

    // ── 4. Redis idempotency check ──────────────────────────────────────────
    const idemCacheKey = `bet:idem:${idempotencyKey}`;
    if (this.redis) {
      try {
        const cached = await this.redis.get(idemCacheKey);
        if (cached) {
          const result = JSON.parse(cached) as PlaceBetResponse;
          throw new DuplicateBetError(result.betSlipId);
        }
      } catch (redisErr: any) {
        if (redisErr instanceof DuplicateBetError) throw redisErr;
        // Redis unavailable — DB unique constraint on idempotencyKey still guards duplicates
        console.warn(`[bet] Redis idempotency check failed: ${redisErr.message}`);
      }
    }

    const numericStake = parseFloat(stakeAmount);

    const wallet = await this.db.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new NotFoundError(`Wallet not found for user: ${userId}`);

    // ── 5 + 6 + 7. Per-leg validation ──────────────────────────────────────
    const validatedLegs: Array<{
      selectionId: string;
      odds: number;
      eventId: string;
      marketId: string;
    }> = [];
    let totalOdds = 1.0;

    for (const item of selections) {
      const selection = await this.db.selection.findUnique({
        where: { id: item.selectionId },
        include: { market: { include: { event: true } } },
      });
      if (!selection) throw new NotFoundError(`Selection not found: ${item.selectionId}`);

      if (selection.status !== "ACTIVE") {
        throw new BetRejectedError(`${selection.name} is not active`);
      }

      // ── 6. Redis suspension check (primary) ────────────────────────────────
      if (this.redis) {
        try {
          const suspendedFlag = await this.redis.get(`suspended:${selection.market.id}`);
          if (suspendedFlag) throw new MarketSuspendedError(selection.market.id);
        } catch (redisErr: any) {
          if (redisErr instanceof MarketSuspendedError) throw redisErr;
          // Redis unavailable — DB status check below provides authoritative fallback
          console.warn(`[bet] Redis suspension check failed: ${redisErr.message}`);
        }
      }

      // DB status check (secondary / authoritative fallback)
      if (selection.market.status !== "OPEN") {
        throw new MarketSuspendedError(selection.market.id);
      }
      if (selection.market.event.status === "SUSPENDED") {
        throw new MarketSuspendedError(selection.market.event.id);
      }
      if (
        selection.market.event.status === "SETTLED" ||
        selection.market.event.status === "CANCELLED"
      ) {
        throw new BetRejectedError(
          `Event ${selection.market.event.name} has already ended`
        );
      }
      // A pre-match event closes at kickoff. In-play betting stays open: the odds
      // feed moves those events to LIVE and keeps refreshing their prices.
      if (
        selection.market.event.status === "SCHEDULED" &&
        selection.market.event.startsAt <= new Date()
      ) {
        throw new BetRejectedError(
          `Event ${selection.market.event.name} has already started`
        );
      }

      // ── 5. Odds freshness ──────────────────────────────────────────────────
      const liveOdds = await this.oddsQueryService.getSelectionOdds(item.selectionId);
      if (!liveOdds) {
        throw new OddsChangedError(
          `Odds not available for selection: ${selection.name}`
        );
      }

      const currentOdds = parseFloat(liveOdds.compiledOdds);
      const acceptedOdds = parseFloat(item.acceptedOdds);

      // ── 7. Odds drift check — threshold 0.01 per Section 3.2 ──────────────
      if (Math.abs(currentOdds - acceptedOdds) > 0.01) {
        if (oddsChangeAcceptance === "REJECT_CHANGED") {
          throw new OddsChangedError(
            `Odds changed from ${acceptedOdds} to ${currentOdds} for ${selection.name}`
          );
        }
        if (oddsChangeAcceptance === "ACCEPT_HIGHER" && currentOdds < acceptedOdds) {
          throw new OddsChangedError(
            `Odds decreased from ${acceptedOdds} to ${currentOdds} for ${selection.name}`
          );
        }
      }

      validatedLegs.push({
        selectionId: selection.id,
        odds: currentOdds,
        eventId: selection.market.eventId,
        marketId: selection.market.id,
      });

      if (type === "MULTI" || type === "SYSTEM") {
        totalOdds *= currentOdds;
      } else {
        totalOdds = currentOdds;
      }
    }

    if (type === "SINGLE" && selections.length !== 1) {
      throw new ValidationError("SINGLE type bets must have exactly 1 selection");
    }
    if ((type === "MULTI" || type === "SYSTEM") && validatedLegs.length < 2) {
      throw new ValidationError("MULTI type bets must contain at least 2 selections");
    }
    if (type === "MULTI" || type === "SYSTEM") {
      const eventIds = validatedLegs.map((l) => l.eventId);
      if (new Set(eventIds).size !== eventIds.length) {
        throw new ValidationError(
          "Cannot combine selections from the same match on a standard multi bet"
        );
      }
    }

    const isNewUser =
      wallet.createdAt.getTime() > Date.now() - 30 * 24 * 60 * 60 * 1000;
    const maxStake = isNewUser ? config.maxStakeNewUser : config.maxStakeDefault;
    if (numericStake > maxStake) {
      throw new BetRejectedError(
        `Stake amount KES ${numericStake} exceeds your maximum allowable limit of KES ${maxStake}`
      );
    }

    // ── 8. Kenya tax calculation (Section 3.2 formula — exact) ──────────────
    const { exciseTax, effectiveStake, grossPayout, netWinnings, wht, netPayout } =
      calculateKenyaTax(numericStake, totalOdds);

    // ── 8b. Bonus-first placement draw (ADR-0006 D2 §5.2/5.4) ───────────────
    // A bet is entirely BONUS-funded OR entirely CASH-funded — never mixed (D2).
    // While a segregated bonus balance exists the stake draws from it (bonus-first,
    // §5.2); once it is exhausted, bets are cash-only exactly as before. The gate is
    // Wallet.bonusAmount > 0, so a cash-only user (bonusAmount 0/undefined) skips the
    // grant lookup and the draw is byte-identical to today (no regression, no extra
    // query on the hot cash path). The final atomic sufficiency guard is the
    // row-locked non-negative check inside mutateWalletBalance, so a stale read here
    // can never over-draw a bucket — it rolls the whole placement back instead.
    const bonusBalance = Number(wallet.bonusAmount ?? 0);
    let balanceKind: BalanceKind = BalanceKind.CASH;
    let bonusGrantId: string | null = null;
    let bonusFundedStake = 0;

    if (bonusBalance > 0) {
      // ACTIVE or WAGERING — a grant mid-wagering still funds the bonus bucket.
      const fundingGrant = await this.bonusService.getFundingGrant(userId);
      if (fundingGrant) {
        // MIN-ODDS GATE (ADR-0006 B-impl-5, D4): a bonus-funded bet must meet the
        // grant's SNAPSHOTTED min-odds floor, judged on the whole-slip accumulator
        // odds (BetSlip.totalOdds), not per leg. Below the floor it is REFUSED at
        // placement (typed BetRejectedError) — a bet that would burn bonus without
        // ever accruing toward the requirement is a support ticket, so refuse it
        // clearly rather than accept-and-contribute-zero. Cash bets are NEVER
        // odds-gated. (Owner decision — supersedes the ADR §5.1.3 accept-but-zero
        // wording for placement; settlement therefore always accrues the full stake.)
        const minOdds = Number(fundingGrant.minOdds);
        if (totalOdds < minOdds) {
          throw new BetRejectedError(
            `Minimum odds of ${minOdds.toFixed(2)} required for bonus bets ` +
              `(this slip is ${totalOdds.toFixed(2)}). Increase your selection odds, ` +
              `or place a cash bet once your bonus is cleared.`,
            "BONUS_MIN_ODDS",
            { totalOdds: totalOdds.toFixed(2), minOdds: minOdds.toFixed(2) }
          );
        }
        // D2 NO MIXING: the whole stake must fit within the bonus balance. An
        // over-bonus stake is refused (typed BetRejectedError) — never silently
        // split or drawn from cash while a bonus is active. The player either lowers
        // the stake to within the bonus, or exhausts the bonus with smaller bets
        // first; only once bonusAmount reaches 0 do cash bets resume.
        if (numericStake > bonusBalance) {
          throw new BetRejectedError(
            `Stake KES ${numericStake.toFixed(2)} exceeds your bonus balance of ` +
              `KES ${bonusBalance.toFixed(2)}. Lower the stake to within your bonus, ` +
              `or clear the bonus before betting with cash (no mixing).`,
            "BONUS_STAKE_EXCEEDS",
            { stake: numericStake.toFixed(2), bonusBalance: bonusBalance.toFixed(2) }
          );
        }
        balanceKind = BalanceKind.BONUS;
        bonusGrantId = fundingGrant.id;
        bonusFundedStake = numericStake;
      }
    }

    // ── 9. Atomic transaction: BetSlip first, then debit ────────────────────
    // BetSlip is inserted before the LedgerEntry so the LedgerEntry.betSlipId
    // FK references a row that already exists. PostgreSQL checks FK constraints
    // immediately at INSERT — passing betSlipId to the debit before the BetSlip
    // row exists causes a constraint violation even inside the same transaction.
    const slip = await this.db.$transaction(
      async (tx: Prisma.TransactionClient) => {
        // Re-verify idempotency inside tx to guard against races
        const innerExisting = await tx.betSlip.findUnique({ where: { idempotencyKey } });
        if (innerExisting) return innerExisting;

        // INSERT BetSlip + BetLegs first so the FK is satisfiable
        const betSlip = await tx.betSlip.create({
          data: {
            userId,
            walletId: wallet.id,
            type: type as BetType,
            status: BetStatus.ACCEPTED,
            stakeAmount: numericStake,
            potentialPayout: netPayout,
            totalOdds,
            // ADR-0006 §8 funding tag: for a bonus-funded bet the whole stake is
            // bonus (D2 no mixing); cash bets keep bonusGrantId null / stake 0.
            bonusGrantId,
            bonusFundedStake,
            acceptedAt: new Date(),
            idempotencyKey,
            metadata: {
              exciseTax: exciseTax.toFixed(2),
              effectiveStake: effectiveStake.toFixed(2),
              grossPayout: grossPayout.toFixed(2),
              netWinnings: netWinnings.toFixed(2),
              wht: wht.toFixed(2),
              oddsChangeAcceptance,
            },
            legs: {
              create: validatedLegs.map((leg) => ({
                selectionId: leg.selectionId,
                odds: leg.odds,
                status: BetLegStatus.OPEN,
              })),
            },
          },
          include: { legs: true },
        });

        // SELECT wallet FOR UPDATE + balance check + INSERT paired LedgerEntries —
        // the LedgerEntry.betSlipId FK now references a row that exists in this tx.
        // ADR-0003 Phase B (stake): the stake debit is a balanced double-entry pair —
        // player −stake / operator(OPERATOR_PNL) +stake, one transactionGroupId,
        // summing to zero. Reuses the same row-locked money path (insufficient-funds
        // refusal + idempotency on `debit:${idempotencyKey}`), posted inside this
        // placement transaction so it rolls back atomically with the bet rows.
        //
        // ADR-0006 B-impl-4: the ONLY thing funding source changes is which bucket
        // the player side debits — BONUS routes −stake to Wallet.bonusAmount (tagged
        // to the grant), CASH to availableAmount as before. The pair still sums to
        // zero and the operator side (OPERATOR_PNL) is unchanged; the row-locked
        // non-negative guard now enforces sufficiency against the RIGHT bucket.
        await this.walletService.postDoubleEntry(
          {
            userId,
            amount: numericStake,
            type: LedgerEntryType.BET_DEBIT,
            operatorAccountType: AccountType.OPERATOR_PNL,
            idempotencyKey: `debit:${idempotencyKey}`,
            direction: "DEBIT",
            reference: `Bet placement: ${type}`,
            betSlipId: betSlip.id,
            balanceKind,
            bonusGrantId: bonusGrantId ?? undefined,
          },
          tx
        );

        return betSlip;
      },
      { maxWait: 15000, timeout: 15000 }
    );

    const response: PlaceBetResponse = {
      betSlipId: slip.id,
      status: slip.status as PlaceBetResponse["status"],
      stakeAmount: Number(slip.stakeAmount).toFixed(2),
      totalOdds: Number(slip.totalOdds).toFixed(4),
      potentialPayout: Number(slip.potentialPayout).toFixed(2),
      acceptedAt: slip.acceptedAt?.toISOString() ?? slip.createdAt.toISOString(),
    };

    // ── 10. Cache idempotency result in Redis (24 h TTL) ────────────────────
    if (this.redis) {
      this.redis.setex(idemCacheKey, 86400, JSON.stringify(response)).catch((redisErr: any) => {
        console.warn(`[bet] Redis setex failed for ${slip.id}: ${redisErr.message}`);
      });
    }

    // ── 11. BullMQ: settlement worker + admin notification (non-blocking) ───
    // Queue failure must never abort a bet that was already accepted in DB.
    if (this.queue) {
      Promise.all([
        this.queue.add(
          "BET_CREATED",
          {
            betSlipId: slip.id,
            userId,
            stakeAmount: numericStake,
            totalOdds,
            legCount: validatedLegs.length,
          },
          {
            jobId: `bet-created-${slip.id}`,
            attempts: 3,
            backoff: { type: "exponential", delay: 1000 },
          }
        ),
        this.queue.add(
          "ADMIN_BET_NOTIFICATION",
          { betSlipId: slip.id, userId, stakeAmount: numericStake },
          {
            jobId: `bet-notify-${slip.id}`,
            attempts: 3,
            backoff: { type: "exponential", delay: 1000 },
          }
        ),
      ]).catch((queueErr) => {
        console.warn(`[bet] BullMQ enqueue failed for ${slip.id}: ${queueErr.message}`);
      });
    }

    return response;
  }

  async getPlayerBets(
    userId: string,
    page: number = 1,
    limit: number = 20,
    status?: string
  ): Promise<BetSlipItem[]> {
    const skip = (page - 1) * limit;
    const dbSlips = await this.betRepository.getPlayerBetHistory({
      userId,
      status: status as BetStatus,
      skip,
      take: limit,
    });

    return dbSlips.map((slip) => {
      const legs = slip.legs.map((leg: any) => {
        const sel = leg.selection;
        return {
          id: leg.id,
          status: leg.status as any,
          odds: Number(leg.odds).toFixed(2),
          selectionName: sel?.name || "Unknown Selection",
          marketName: sel?.market?.name || "Unknown Market",
          eventName: sel?.market?.event?.name || "Unknown Event",
          result: leg.result,
        };
      });
      return {
        id: slip.id,
        type: slip.type as any,
        status: slip.status as any,
        stakeAmount: Number(slip.stakeAmount).toFixed(2),
        totalOdds: Number(slip.totalOdds).toFixed(4),
        potentialPayout: Number(slip.potentialPayout).toFixed(2),
        settledPayout: slip.settledPayout ? Number(slip.settledPayout).toFixed(2) : null,
        currency: slip.currency,
        legs,
        acceptedAt: slip.acceptedAt ? slip.acceptedAt.toISOString() : null,
        settledAt: slip.settledAt ? slip.settledAt.toISOString() : null,
        createdAt: slip.createdAt.toISOString(),
        metadata: slip.metadata as any,
      };
    });
  }

  async getBetById(userId: string, betId: string): Promise<BetSlipItem> {
    const slip = await this.betRepository.findBetSlipById(betId);
    if (!slip) throw new NotFoundError("Bet slip not found");
    if (slip.userId !== userId) throw new ValidationError("Unauthorized");

    const legs = slip.legs.map((leg: any) => {
      const sel = leg.selection;
      return {
        id: leg.id,
        status: leg.status as any,
        odds: Number(leg.odds).toFixed(2),
        selectionName: sel?.name || "Unknown Selection",
        marketName: sel?.market?.name || "Unknown Market",
        eventName: sel?.market?.event?.name || "Unknown Event",
        result: leg.result,
      };
    });

    return {
      id: slip.id,
      type: slip.type as any,
      status: slip.status as any,
      stakeAmount: Number(slip.stakeAmount).toFixed(2),
      totalOdds: Number(slip.totalOdds).toFixed(4),
      potentialPayout: Number(slip.potentialPayout).toFixed(2),
      settledPayout: slip.settledPayout ? Number(slip.settledPayout).toFixed(2) : null,
      currency: slip.currency,
      legs,
      acceptedAt: slip.acceptedAt ? slip.acceptedAt.toISOString() : null,
      settledAt: slip.settledAt ? slip.settledAt.toISOString() : null,
      createdAt: slip.createdAt.toISOString(),
      metadata: slip.metadata as any,
    };
  }

  async cashoutBet(userId: string, betSlipId: string): Promise<any> {
    const slip = await this.betRepository.findBetSlipById(betSlipId);
    if (!slip) throw new NotFoundError("Bet slip not found");
    if (slip.userId !== userId) throw new ValidationError("Unauthorized cashout request");
    if (slip.status !== "ACCEPTED") {
      throw new ValidationError(`Bet slip cannot be cashed out: status is ${slip.status}`);
    }
    const hasLostLeg = slip.legs.some((leg) => leg.status === "LOST");
    if (hasLostLeg) {
      throw new ValidationError("Bet slip cannot be cashed out: contains a lost leg");
    }

    const cashoutAmount = Number(slip.stakeAmount) * 0.70;

    await this.db.$transaction(async (tx: Prisma.TransactionClient) => {
      await this.betRepository.updateBetSlipStatus(
        slip.id,
        { status: BetStatus.CASHED_OUT, settledPayout: cashoutAmount, settledAt: new Date() },
        tx
      );
      await this.walletService.postDoubleEntry(
        {
          userId,
          amount: cashoutAmount,
          type: LedgerEntryType.BET_WIN_CREDIT,
          operatorAccountType: AccountType.OPERATOR_PNL,
          idempotencyKey: `cashout:${slip.id}`,
          direction: "CREDIT",
          reference: `Bet Cashout: ${slip.id}`,
          betSlipId: slip.id,
        },
        tx
      );
    });

    return { success: true, cashoutAmount: cashoutAmount.toFixed(2), status: "CASHED_OUT" };
  }
}
