import { 
  prisma, 
  CasinoGame, 
  GameSession, 
  GameRound, 
  GameTransaction, 
  CasinoGameType, 
  GameRoundStatus, 
  GameTransactionType, 
  Provider, 
  Prisma 
} from "@repo/db";

export class CasinoRepository {
  /**
   * Fetch a paginated list of active games with optional type, provider, and search filters
   */
  async getGames(filters: {
    limit: number;
    offset: number;
    type?: CasinoGameType;
    provider?: string;
    search?: string;
  }): Promise<(CasinoGame & { provider: Provider })[]> {
    const where: Prisma.CasinoGameWhereInput = { isActive: true };

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.provider) {
      where.provider = {
        slug: filters.provider,
      };
    }

    if (filters.search) {
      where.name = {
        contains: filters.search,
        mode: "insensitive",
      };
    }

    return prisma.casinoGame.findMany({
      where,
      include: {
        provider: true,
      },
      take: filters.limit,
      skip: filters.offset,
      orderBy: { name: "asc" },
    });
  }

  /**
   * Count total active games matching filters (for pagination calculations)
   */
  async getGamesCount(filters: {
    type?: CasinoGameType;
    provider?: string;
    search?: string;
  }): Promise<number> {
    const where: Prisma.CasinoGameWhereInput = { isActive: true };

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.provider) {
      where.provider = {
        slug: filters.provider,
      };
    }

    if (filters.search) {
      where.name = {
        contains: filters.search,
        mode: "insensitive",
      };
    }

    return prisma.casinoGame.count({ where });
  }

  /**
   * Fetch single game by its unique slug
   */
  async getGameBySlug(slug: string): Promise<(CasinoGame & { provider: Provider }) | null> {
    return prisma.casinoGame.findUnique({
      where: { slug },
      include: {
        provider: true,
      },
    });
  }

  /**
   * Get dynamic list of active game categories with count aggregates
   */
  async getCategories(): Promise<{ type: CasinoGameType; count: number }[]> {
    const groups = await prisma.casinoGame.groupBy({
      by: ["type"],
      where: { isActive: true },
      _count: {
        id: true,
      },
    });

    return groups.map((g: { type: CasinoGameType; _count: { id: number } }) => ({
      type: g.type,
      count: g._count.id,
    }));
  }

  /**
   * Fetch active providers list with their respective game counts
   */
  async getProviders(): Promise<(Provider & { _count: { games: number } })[]> {
    return prisma.provider.findMany({
      where: {
        status: "ACTIVE",
        type: {
          in: ["CASINO", "CRASH"],
        },
      },
      include: {
        _count: {
          select: {
            games: {
              where: { isActive: true },
            },
          },
        },
      },
      orderBy: { name: "asc" },
    }) as any; // Cast safely due to nested prisma selection types
  }

  /**
   * Create a new Casino Game Session
   */
  async createSession(data: {
    userId: string;
    gameId: string;
    providerSessionId?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<GameSession> {
    return prisma.gameSession.create({
      data: {
        userId: data.userId,
        gameId: data.gameId,
        providerSessionId: data.providerSessionId || null,
        ipAddress: data.ipAddress || null,
        userAgent: data.userAgent || null,
        status: "ACTIVE",
      },
    });
  }

  /**
   * Fetch an active game session
   */
  async getSessionById(sessionId: string): Promise<GameSession | null> {
    return prisma.gameSession.findUnique({
      where: { id: sessionId },
    });
  }

  /**
   * Look up a game round by its unique provider ID
   */
  async getRoundByProviderId(gameId: string, providerRoundId: string): Promise<GameRound | null> {
    return prisma.gameRound.findUnique({
      where: {
        gameId_providerRoundId: {
          gameId,
          providerRoundId,
        },
      },
    });
  }

  /**
   * Create a new Game Round
   */
  async createRound(data: {
    userId: string;
    gameId: string;
    gameSessionId?: string;
    providerRoundId: string;
    stakeAmount: number;
    winAmount?: number;
  }): Promise<GameRound> {
    return prisma.gameRound.create({
      data: {
        userId: data.userId,
        gameId: data.gameId,
        gameSessionId: data.gameSessionId || null,
        providerRoundId: data.providerRoundId,
        stakeAmount: new Prisma.Decimal(data.stakeAmount),
        winAmount: new Prisma.Decimal(data.winAmount || 0),
        status: "OPEN",
      },
    });
  }

  /**
   * Update a Game Round details (e.g. status and winAmount on settlement)
   */
  async updateRound(
    roundId: string,
    data: {
      status?: GameRoundStatus;
      winAmount?: number;
      settledAt?: Date;
    }
  ): Promise<GameRound> {
    const updateData: Prisma.GameRoundUpdateInput = {};
    if (data.status) updateData.status = data.status;
    if (data.winAmount !== undefined) updateData.winAmount = new Prisma.Decimal(data.winAmount);
    if (data.settledAt) updateData.settledAt = data.settledAt;

    return prisma.gameRound.update({
      where: { id: roundId },
      data: updateData,
    });
  }

  /**
   * Write game transaction record (idempotency guarded)
   */
  async createGameTransaction(data: {
    walletId: string;
    gameRoundId: string;
    type: GameTransactionType;
    amount: number;
    providerReference?: string;
    idempotencyKey: string;
    metadata?: any;
  }): Promise<GameTransaction> {
    return prisma.gameTransaction.create({
      data: {
        walletId: data.walletId,
        gameRoundId: data.gameRoundId,
        type: data.type,
        amount: new Prisma.Decimal(data.amount),
        providerReference: data.providerReference || null,
        idempotencyKey: data.idempotencyKey,
        metadata: data.metadata || {},
      },
    });
  }

  /**
   * Retrieve game transaction by idempotency key
   */
  async getGameTransactionByIdempotencyKey(idempotencyKey: string): Promise<GameTransaction | null> {
    return prisma.gameTransaction.findUnique({
      where: { idempotencyKey },
    });
  }
}
