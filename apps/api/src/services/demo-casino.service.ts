import { randomInt, randomUUID } from "node:crypto";
import { prisma, Prisma, type GameRound } from "@repo/db";
import { NotFoundError, ValidationError } from "@repo/shared";
import { WalletService } from "./wallet.service.js";
import { config } from "../config.js";

/**
 * Built-in demo casino games, for play money only.
 *
 * The SERVER decides every outcome and moves the money. The browser sends only
 * "this stake" or "cash out now", never an amount won, so a player who edits the
 * page or calls the API directly cannot pay themselves.
 *
 * Each step is one database transaction: a stake is never taken without its round,
 * and a round is paid at most once (settling requires flipping it from OPEN).
 */

const SYMBOLS = ["🍒", "🍋", "🍊", "🍇", "🔔", "💎", "⭐"] as const;
type SlotSymbol = (typeof SYMBOLS)[number];

/** Payout multipliers in hundredths, so money maths stays in whole numbers. */
const SLOT_MULTIPLIERS: Record<SlotSymbol, number> = {
  "🍒": 200,
  "🍋": 200,
  "🍊": 200,
  "🍇": 200,
  "🔔": 350,
  "💎": 1000,
  "⭐": 500,
};
/** 25% × the average win of 3.79× returns about 95% of stakes to players. */
const SLOT_WIN_CHANCE = 0.25;

/** Crash rounds return 96% of stakes whenever the player chooses to cash out. */
const CRASH_RETURN = 0.96;
const MAX_CRASH_HUNDREDTHS = 5000;
/** The multiplier grows as 1.09^seconds. The game page animates the same curve. */
const CRASH_GROWTH = 1.09;

export interface SpinResult {
  symbols: string[];
  payout: string;
  balance: string;
}

export interface CrashStartResult {
  roundId: string;
  balance: string;
}

export interface CrashRoundState {
  status: "FLYING" | "CASHED_OUT" | "CRASHED";
  /** Cash-out or crash multiplier. Null while flying: the crash point stays secret. */
  multiplier: string | null;
  payout: string;
  balance: string;
}

export interface DemoCasinoDeps {
  walletService?: WalletService;
  /** Returns a number in [0, 1). */
  random?: () => number;
  now?: () => number;
  playMoney?: boolean;
}

interface CrashMetadata {
  crashAt: number;
  cashedOutAt?: number;
}

const toCents = (amount: number) => Math.round(amount * 100);
const payoutFor = (stake: number, hundredths: number) =>
  Math.floor((toCents(stake) * hundredths) / 100) / 100;

export class DemoCasinoService {
  private walletService: WalletService;
  private random: () => number;
  private now: () => number;
  private playMoney: boolean;

  constructor(deps: DemoCasinoDeps = {}) {
    this.walletService = deps.walletService ?? new WalletService();
    this.random = deps.random ?? (() => randomInt(2 ** 32) / 2 ** 32);
    this.now = deps.now ?? Date.now;
    this.playMoney = deps.playMoney ?? config.paymentProvider === "playmoney";
  }

  /** Play one spin of a slot-style demo game. */
  async spin(userId: string, sessionId: string, stake: number): Promise<SpinResult> {
    const session = await this.requireSession(userId, sessionId, false);
    const { symbols, hundredths } = this.drawSlot();
    const payout = payoutFor(stake, hundredths);

    const balance = await prisma.$transaction(async (tx) => {
      const round = await this.openRound(tx, session, stake);
      await this.settleRound(tx, round, payout);
      return this.readBalance(userId, tx);
    });
    return { symbols, payout: payout.toFixed(2), balance };
  }

  /** Take the stake and secretly fix the crash point before the plane takes off. */
  async startCrash(userId: string, sessionId: string, stake: number): Promise<CrashStartResult> {
    const session = await this.requireSession(userId, sessionId, true);
    const metadata: CrashMetadata = { crashAt: this.drawCrashPoint() };

    return prisma.$transaction(async (tx) => {
      // A flight abandoned by closing the page is a lost stake, not an open one.
      await tx.gameRound.updateMany({
        where: { userId, gameId: session.gameId, status: "OPEN" },
        data: { status: "LOST", settledAt: new Date(this.now()) },
      });
      const round = await this.openRound(tx, session, stake, metadata);
      return { roundId: round.id, balance: await this.readBalance(userId, tx) };
    });
  }

  /** Cash out at the multiplier the SERVER clock says the plane has reached. */
  async cashOut(userId: string, roundId: string): Promise<CrashRoundState> {
    return this.resolveCrash(userId, roundId, true);
  }

  /** Has the plane crashed yet? */
  async crashStatus(userId: string, roundId: string): Promise<CrashRoundState> {
    return this.resolveCrash(userId, roundId, false);
  }

  private async resolveCrash(
    userId: string,
    roundId: string,
    cashOut: boolean
  ): Promise<CrashRoundState> {
    return prisma.$transaction(async (tx) => {
      let round = await tx.gameRound.findFirst({ where: { id: roundId, userId } });
      const crashAt = (round?.metadata as CrashMetadata | null | undefined)?.crashAt;
      if (!round || crashAt === undefined) throw new NotFoundError("Game round", roundId);

      if (round.status === "OPEN") {
        const seconds = Math.max(0, this.now() - round.startedAt.getTime()) / 1000;
        const reached = Math.floor(CRASH_GROWTH ** seconds * 100);
        const crashed = reached >= crashAt;

        if (!crashed && !cashOut) {
          return {
            status: "FLYING",
            multiplier: null,
            payout: "0.00",
            balance: await this.readBalance(userId, tx),
          };
        }
        await this.settleRound(
          tx,
          round,
          crashed ? 0 : payoutFor(Number(round.stakeAmount), reached),
          crashed ? { crashAt } : { crashAt, cashedOutAt: reached }
        );
        // Re-read: if another request settled it first, report what really happened.
        round = await tx.gameRound.findUniqueOrThrow({ where: { id: roundId } });
      }

      const settled = round.metadata as unknown as CrashMetadata;
      const won = settled.cashedOutAt !== undefined;
      return {
        status: won ? "CASHED_OUT" : "CRASHED",
        multiplier: ((settled.cashedOutAt ?? settled.crashAt) / 100).toFixed(2),
        payout: Number(round.winAmount).toFixed(2),
        balance: await this.readBalance(userId, tx),
      };
    });
  }

  private async requireSession(userId: string, sessionId: string, crash: boolean) {
    if (!this.playMoney) {
      throw new ValidationError("Demo games are only available with play money");
    }
    const session = await prisma.gameSession.findUnique({
      where: { id: sessionId },
      include: { game: { include: { provider: true } } },
    });
    if (!session || session.userId !== userId) {
      throw new NotFoundError("Game session", sessionId);
    }
    if (session.status !== "ACTIVE") {
      throw new ValidationError("This game session has ended. Please reopen the game.");
    }
    if (session.game.provider.slug.startsWith("palace-")) {
      throw new ValidationError("This game is run by its provider, not as a demo");
    }
    if ((session.game.type === "CRASH") !== crash) {
      throw new ValidationError("This game does not support that kind of round");
    }
    return session;
  }

  /** Create the round and take the stake. Fails as a whole if funds are short. */
  private async openRound(
    tx: Prisma.TransactionClient,
    session: { id: string; userId: string; gameId: string },
    stake: number,
    metadata?: CrashMetadata
  ): Promise<GameRound> {
    const { userId } = session;
    const round = await tx.gameRound.create({
      data: {
        userId,
        gameId: session.gameId,
        gameSessionId: session.id,
        providerRoundId: `demo-${randomUUID()}`,
        stakeAmount: stake,
        startedAt: new Date(this.now()),
        metadata: metadata as unknown as Prisma.InputJsonValue | undefined,
      },
    });
    await this.walletService.debit(
      {
        userId,
        amount: stake,
        type: "GAME_DEBIT",
        idempotencyKey: `demo:debit:${round.id}`,
        reference: `ROUND:${round.id}`,
        gameRoundId: round.id,
      },
      tx
    );
    await this.logTransaction(tx, round, "BET", -stake);
    return round;
  }

  /** Close an OPEN round, paying at most once. A no-op if it is already closed. */
  private async settleRound(
    tx: Prisma.TransactionClient,
    round: GameRound,
    payout: number,
    metadata?: CrashMetadata
  ): Promise<void> {
    const { count } = await tx.gameRound.updateMany({
      where: { id: round.id, status: "OPEN" },
      data: {
        status: payout > 0 ? "WON" : "LOST",
        winAmount: payout,
        settledAt: new Date(this.now()),
        metadata: metadata as unknown as Prisma.InputJsonValue | undefined,
      },
    });
    if (count === 0 || payout === 0) return;

    await this.walletService.credit(
      {
        userId: round.userId,
        amount: payout,
        type: "GAME_WIN_CREDIT",
        idempotencyKey: `demo:credit:${round.id}`,
        reference: `ROUND:${round.id}`,
        gameRoundId: round.id,
      },
      tx
    );
    await this.logTransaction(tx, round, "WIN", payout);
  }

  private async logTransaction(
    tx: Prisma.TransactionClient,
    round: GameRound,
    type: "BET" | "WIN",
    amount: number
  ): Promise<void> {
    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: round.userId } });
    await tx.gameTransaction.create({
      data: {
        walletId: wallet.id,
        gameRoundId: round.id,
        type,
        amount,
        providerReference: round.providerRoundId,
        idempotencyKey: `demo:${type}:${round.id}`,
      },
    });
  }

  private async readBalance(userId: string, tx: Prisma.TransactionClient): Promise<string> {
    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    return Number(wallet.availableAmount).toFixed(2);
  }

  private pick(): number {
    return Math.floor(this.random() * SYMBOLS.length);
  }

  private drawSlot(): { symbols: SlotSymbol[]; hundredths: number } {
    if (this.random() < SLOT_WIN_CHANCE) {
      const symbol = SYMBOLS[this.pick()]!;
      return { symbols: [symbol, symbol, symbol], hundredths: SLOT_MULTIPLIERS[symbol] };
    }
    // The second reel always differs from the first, so a loss never looks like a win.
    const first = this.pick();
    const second = (first + 1 + Math.floor(this.random() * (SYMBOLS.length - 1))) % SYMBOLS.length;
    return {
      symbols: [SYMBOLS[first]!, SYMBOLS[second]!, SYMBOLS[this.pick()]!],
      hundredths: 0,
    };
  }

  private drawCrashPoint(): number {
    const raw = Math.floor((CRASH_RETURN * 100) / (1 - this.random()));
    return Math.min(MAX_CRASH_HUNDREDTHS, Math.max(100, raw));
  }
}
