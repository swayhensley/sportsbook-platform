import { CasinoRepository } from "../repositories/casino.repository.js";
import { WalletService } from "./wallet.service.js";
import { 
  ValidationError, 
  NotFoundError, 
  UnauthorizedError, 
  IdempotencyConflictError 
} from "@repo/shared";
import type { 
  CasinoGameItem, 
  GameCategory, 
  GameProvider, 
  GameLaunchResponse 
} from "@repo/shared";
import { 
  CasinoGameType, 
  GameRoundStatus, 
  GameTransactionType, 
  LedgerEntryType 
} from "@repo/db";
import { GAME_CATEGORY_MAP } from "@repo/shared";
import { prisma, Prisma } from "@repo/db";
import { PalaceClient } from "../lib/palace-client.js";

export class CasinoService {
  private casinoRepository: CasinoRepository;
  private walletService: WalletService;

  constructor() {
    this.casinoRepository = new CasinoRepository();
    this.walletService = new WalletService();
  }

  /**
   * Fetch a formatted list of active games with total count
   */
  async getGamesList(filters: {
    limit: number;
    offset: number;
    type?: CasinoGameType;
    provider?: string;
    search?: string;
  }): Promise<{ games: CasinoGameItem[]; total: number }> {
    const games = await this.casinoRepository.getGames(filters);
    const total = await this.casinoRepository.getGamesCount(filters);

    const formatted = games.map((game) => ({
      id: game.id,
      name: game.name,
      slug: game.slug,
      type: game.type as any,
      isActive: game.isActive,
      thumbnailUrl: game.thumbnailUrl,
      providerName: game.provider.name,
      providerSlug: game.provider.slug,
    }));

    return { games: formatted, total };
  }

  /**
   * Fetch single game formatted detail
   */
  async getGameDetail(slug: string): Promise<CasinoGameItem> {
    let game = await this.casinoRepository.getGameBySlug(slug);
    if (!game) {
      if (slug === "100-super-hot" || slug === "3-carts-of-gold") {
        let provider = await prisma.provider.findFirst({ where: { slug: "evolution" } });
        if (!provider) {
          provider = await prisma.provider.findFirst();
        }
        if (provider) {
          game = await prisma.casinoGame.create({
            data: {
              name: slug === "100-super-hot" ? "100 Super Hot" : "3 Carts of Gold",
              slug,
              type: "SLOT",
              isActive: true,
              providerId: provider.id,
              externalId: slug,
              thumbnailUrl: `/assets/games/${slug}.png`,
            },
            include: { provider: true }
          });
        }
      }
    }

    if (!game) {
      throw new NotFoundError("Casino Game", slug);
    }

    return {
      id: game.id,
      name: game.name,
      slug: game.slug,
      type: game.type as any,
      isActive: game.isActive,
      thumbnailUrl: game.thumbnailUrl,
      providerName: game.provider.name,
      providerSlug: game.provider.slug,
    };
  }

  /**
   * Fetch active categories with game counts
   */
  async getCategoriesList(): Promise<GameCategory[]> {
    const counts = await this.casinoRepository.getCategories();
    
    // Map database enum types to display categories
    return counts.map((c) => {
      const type = c.type as any;
      const label = GAME_CATEGORY_MAP[c.type] || type;
      
      // Select appropriate emoji icon for category
      let icon = "🎰";
      if (type === "CRASH") icon = "💥";
      if (type === "LIVE") icon = "🎲";
      if (type === "TABLE") icon = "🃏";
      if (type === "VIRTUAL") icon = "🏇";

      return {
        type,
        label,
        icon,
        count: c.count,
      };
    });
  }

  /**
   * Fetch active providers list
   */
  async getProvidersList(): Promise<GameProvider[]> {
    const providers = await this.casinoRepository.getProviders();
    return providers.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      gameCount: p._count.games,
    }));
  }

  /**
   * Initiate a game session launch
   */
  async launchGame(
    userId: string,
    slug: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<GameLaunchResponse> {
    // 1. Fetch game details
    let game = await this.casinoRepository.getGameBySlug(slug);
    if (!game) {
      if (slug === "100-super-hot" || slug === "3-carts-of-gold") {
        let provider = await prisma.provider.findFirst({ where: { slug: "evolution" } });
        if (!provider) {
          provider = await prisma.provider.findFirst();
        }
        if (provider) {
          game = await prisma.casinoGame.create({
            data: {
              name: slug === "100-super-hot" ? "100 Super Hot" : "3 Carts of Gold",
              slug,
              type: "SLOT",
              isActive: true,
              providerId: provider.id,
              externalId: slug,
              thumbnailUrl: `/assets/games/${slug}.png`,
            },
            include: { provider: true }
          });
        }
      }
    }

    if (!game) {
      throw new NotFoundError("Casino Game", slug);
    }

    if (!game.isActive) {
      throw new ValidationError("This game is currently disabled");
    }

    // Upgrade to Palace version if available in database
    if (!game.provider.slug.startsWith("palace-")) {
      const palaceEquivalent = await prisma.casinoGame.findFirst({
        where: {
          externalId: game.externalId,
          provider: {
            slug: { startsWith: "palace-" }
          },
          isActive: true
        },
        include: { provider: true }
      });
      if (palaceEquivalent) {
        game = palaceEquivalent;
      }
    }

    // Check if this is a Palace provider game
    if (game.provider.slug.startsWith("palace-")) {
      const minDeposit = Number(process.env.PALACE_MIN_SESSION_DEPOSIT || "20");
      
      // Fetch user profile & available balance
      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        include: { wallet: true },
      });

      if (!dbUser || !dbUser.wallet) {
        throw new ValidationError("Player wallet not found");
      }

      const availableBalance = Number(dbUser.wallet.availableAmount);
      if (availableBalance < minDeposit) {
        throw new ValidationError(`Minimum balance of KES ${minDeposit} required to play`);
      }

      const palaceClient = new PalaceClient();
      let palaceUserCode = dbUser.palaceUserCode;

      // Lazy user provisioning on Palace Casino
      if (!palaceUserCode) {
        try {
          const username = `unda_${dbUser.publicId}`;
          console.log(`[CasinoService] Provisioning user ${username} on Palace...`);
          palaceUserCode = await palaceClient.createUser(username);
          await prisma.user.update({
            where: { id: userId },
            data: { palaceUserCode },
          });
        } catch (err) {
          console.error("[CasinoService] Failed to lazy-create Palace user:", err);
          if (err instanceof Error) {
            console.error("[CasinoService] Lazy-create error details:", {
              message: err.message,
              stack: err.stack,
              name: err.name,
              code: (err as any).code ?? null,
              statusCode: (err as any).statusCode ?? null,
            });
          }
          throw new ValidationError("Failed to register with casino provider. Please try again.");
        }
      }

      // Create session in database without debiting wallet
      const session = await prisma.gameSession.create({
        data: {
          userId,
          gameId: game.id,
          ipAddress,
          userAgent,
          status: "ACTIVE",
          metadata: {
            startedAt: new Date().toISOString(),
          },
        },
      });

      // Parse provider_id from slug
      const providerIdMatch = game.provider.slug.match(/^palace-(\d+)$/);
      const providerIdNumeric = providerIdMatch ? Number(providerIdMatch[1]) : 1;

      // Get secure iframe launch URL
      try {
        const returnUrl = process.env.CORS_ORIGIN || "https://sportsbook.example/casino";
        console.log(`[CasinoService] Launching Palace game ${game.externalId} for user ${palaceUserCode}...`);
        const launchUrl = await palaceClient.launchGame(
          palaceUserCode,
          providerIdNumeric,
          game.externalId,
          returnUrl
        );

        // Update session with providerSessionId
        await prisma.gameSession.update({
          where: { id: session.id },
          data: {
            providerSessionId: `palace-${palaceUserCode}-${Date.now()}`,
          },
        });

        return {
          launchUrl,
          sessionId: session.id,
        };
      } catch (err) {
        console.error(`[CasinoService] Palace launchGame failed:`, err);
        if (err instanceof Error) {
          console.error("[CasinoService] Palace launchGame error details:", {
            message: err.message,
            stack: err.stack,
            name: err.name,
            code: (err as any).code ?? null,
            statusCode: (err as any).statusCode ?? null,
          });
        }
        // Close session on launch failure
        await prisma.gameSession.update({
          where: { id: session.id },
          data: {
            status: "CLOSED",
            endedAt: new Date(),
            metadata: {
              error: "Launch failed",
            },
          },
        });

        throw new ValidationError("Failed to launch game. Please try again.");
      }
    }

    // Default mock launcher for non-Palace games
    const session = await this.casinoRepository.createSession({
      userId,
      gameId: game.id,
      ipAddress,
      userAgent,
    });

    const host = process.env.NODE_ENV === "production" ? "" : (process.env.CORS_ALLOWED_ORIGINS || "http://localhost:3000");
    const launchUrl = `${host}/mock-game/index.html?sessionId=${session.id}&slug=${game.slug}&userId=${userId}&gameName=${encodeURIComponent(game.name)}&providerName=${encodeURIComponent(game.provider.name)}&providerSlug=${game.provider.slug}&gameType=${game.type}`;

    return {
      launchUrl,
      sessionId: session.id,
    };
  }

  /**
   * End Palace Casino game session (Seamless Mode)
   */
  async endPalaceSession(sessionId: string, userId: string): Promise<number> {
    const session = await this.casinoRepository.getSessionById(sessionId);
    if (!session || session.userId !== userId) {
      throw new NotFoundError("Active Game Session", sessionId);
    }
    if (session.status === "CLOSED") {
      return 0;
    }

    await prisma.gameSession.update({
      where: { id: sessionId },
      data: {
        status: "CLOSED",
        endedAt: new Date(),
      },
    });

    console.log(`[CasinoService] Session ${sessionId} ended.`);
    return 0;
  }

  /**
   * Seamless Wallet Callback orchestrator for providers
   */
  async handleSeamlessWebhook(
    providerSlug: string,
    action: "debit" | "credit" | "rollback",
    payload: {
      userId: string;
      sessionId: string;
      roundId: string;
      amount: number;
      reference: string;
      idempotencyKey: string;
      /**
       * Only required for rollback. Tells us whether the original transaction
       * was a BET (→ refund/credit back) or a WIN (→ reverse/debit back).
       */
      cancelType?: "BET" | "WIN";
      metadata?: any;
    }
  ): Promise<{ availableBalance: string; transactionId: string }> {
    const { userId, sessionId, roundId, amount, reference, idempotencyKey, cancelType, metadata } = payload;

    // 1. Enforce validation gates
    if (amount < 0) {
      throw new ValidationError("Transaction amount must be non-negative");
    }

    const session = await this.casinoRepository.getSessionById(sessionId);
    if (!session) {
      throw new ValidationError(`Active session not found: ${sessionId}`);
    }

    if (session.userId !== userId) {
      throw new UnauthorizedError("Session ownership conflict");
    }

    // 2. Check for duplicate webhook transactions (Idempotency)
    const existingTx = await this.casinoRepository.getGameTransactionByIdempotencyKey(idempotencyKey);
    if (existingTx) {
      const wallet = await prisma.wallet.findUnique({ where: { userId } });
      return {
        availableBalance: Number(wallet?.availableAmount ?? 0).toFixed(2),
        transactionId: existingTx.id,
      };
    }

    // 3. Process the action in an interactive database transaction
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Re-verify idempotency inside transaction
      const innerTxCheck = await tx.gameTransaction.findUnique({
        where: { idempotencyKey },
      });
      if (innerTxCheck) {
        const wallet = await tx.wallet.findUnique({ where: { userId } });
        return {
          availableBalance: Number(wallet?.availableAmount ?? 0).toFixed(2),
          transactionId: innerTxCheck.id,
        };
      }

      // Find or create the GameRound
      let round = await tx.gameRound.findUnique({
        where: {
          gameId_providerRoundId: {
            gameId: session.gameId,
            providerRoundId: roundId,
          },
        },
      });

      if (!round) {
        round = await tx.gameRound.create({
          data: {
            userId,
            gameId: session.gameId,
            gameSessionId: session.id,
            providerRoundId: roundId,
            stakeAmount: action === "debit" ? amount : 0,
            winAmount: action === "credit" ? amount : 0,
            status: action === "credit" ? (amount > 0 ? "WON" : "LOST") : "OPEN",
          },
        });
      }

      let ledgerTxId = "";
      
      // Perform balance mutations and write double-entry LedgerEntries
      if (action === "debit") {
        // Debit wallet
        const ledger = await this.walletService.debit({
          userId,
          amount,
          type: "GAME_DEBIT",
          idempotencyKey: `debit_ledger_${idempotencyKey}`,
          reference: `ROUND:${roundId}`,
          gameRoundId: round.id,
        }, tx);
        ledgerTxId = ledger.id;

        // Update round stakes
        await tx.gameRound.update({
          where: { id: round.id },
          data: {
            stakeAmount: new Prisma.Decimal(amount),
          },
        });

      } else if (action === "credit") {
        // Credit wallet — only when there is actually a win amount.
        // A losing spin sends win with amount=0: record the round but skip the ledger entry.
        if (amount > 0) {
          const ledger = await this.walletService.credit({
            userId,
            amount,
            type: "GAME_WIN_CREDIT",
            idempotencyKey: `credit_ledger_${idempotencyKey}`,
            reference: `ROUND:${roundId}`,
            gameRoundId: round.id,
          }, tx);
          ledgerTxId = ledger.id;
        }

        // Settle the round regardless of win amount
        await tx.gameRound.update({
          where: { id: round.id },
          data: {
            winAmount: new Prisma.Decimal(amount),
            status: amount > 0 ? "WON" : "LOST",
            settledAt: new Date(),
          },
        });

      } else if (action === "rollback") {
        if (cancelType === "WIN") {
          // ── Cancel a WIN: Palace is reversing a credited win amount.
          // We must DEBIT the win amount back from the player's wallet.
          if (amount > 0) {
            const ledger = await this.walletService.debit({
              userId,
              amount,
              type: "GAME_WIN_REVERSAL",
              idempotencyKey: `rollback_ledger_${idempotencyKey}`,
              reference: `WIN_CANCEL:${roundId}`,
              gameRoundId: round.id,
            }, tx);
            ledgerTxId = ledger.id;
          }
        } else {
          // ── Cancel a BET: Palace is reversing a debited bet amount.
          // We must CREDIT the stake amount back to the player's wallet.
          // Use the amount Palace sends (authoritative) not the stored stake.
          if (amount > 0) {
            const ledger = await this.walletService.credit({
              userId,
              amount,
              type: "GAME_REFUND",
              idempotencyKey: `rollback_ledger_${idempotencyKey}`,
              reference: `ROLLBACK:${roundId}`,
              gameRoundId: round.id,
            }, tx);
            ledgerTxId = ledger.id;
          }
        }

        // Void the round regardless of cancel type
        await tx.gameRound.update({
          where: { id: round.id },
          data: {
            status: "VOID",
            settledAt: new Date(),
          },
        });
      }

      // Record GameTransaction logs
      const gameTx = await tx.gameTransaction.create({
        data: {
          walletId: (await tx.wallet.findUnique({ where: { userId } }))!.id,
          gameRoundId: round.id,
          type: action === "debit" 
            ? "BET" 
            : action === "credit" 
              ? "WIN" 
              : "ROLLBACK",
          amount: new Prisma.Decimal(action === "debit" ? -amount : amount),
          providerReference: reference,
          idempotencyKey,
          metadata: metadata || {},
        },
      });

      const finalWallet = await tx.wallet.findUnique({
        where: { userId },
      });

      return {
        availableBalance: Number(finalWallet!.availableAmount).toFixed(2),
        transactionId: gameTx.id,
      };
    }, {
      timeout: 15000,
    });
  }
}
