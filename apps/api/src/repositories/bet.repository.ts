import { prisma, BetSlip, BetLeg, BetStatus, BetLegStatus, Prisma, BetType } from "@repo/db";

export class BetRepository {
  /**
   * Create a BetSlip and its associated BetLegs within an optional transaction client context
   */
  async createBetSlip(
    data: {
      userId: string;
      walletId: string;
      type: BetType;
      status: BetStatus;
      stakeAmount: number;
      potentialPayout: number;
      totalOdds: number;
      idempotencyKey: string;
      metadata?: any;
      legs: Array<{
        selectionId: string;
        odds: number;
        status: BetLegStatus;
      }>;
    },
    txClient?: Prisma.TransactionClient
  ): Promise<BetSlip & { legs: BetLeg[] }> {
    const client = txClient || prisma;

    return client.betSlip.create({
      data: {
        userId: data.userId,
        walletId: data.walletId,
        type: data.type,
        status: data.status,
        stakeAmount: data.stakeAmount,
        potentialPayout: data.potentialPayout,
        totalOdds: data.totalOdds,
        idempotencyKey: data.idempotencyKey,
        metadata: data.metadata || {},
        legs: {
          create: data.legs.map((leg) => ({
            selectionId: leg.selectionId,
            odds: leg.odds,
            status: leg.status,
          })),
        },
      },
      include: {
        legs: true,
      },
    });
  }

  /**
   * Find a BetSlip by ID
   */
  async findBetSlipById(id: string): Promise<(BetSlip & { legs: (BetLeg & { selection: any })[] }) | null> {
    return prisma.betSlip.findUnique({
      where: { id },
      include: {
        legs: {
          include: {
            selection: {
              include: {
                market: {
                  include: {
                    event: true,
                  },
                },
              },
            },
          },
        },
      },
    }) as any;
  }

  /**
   * Find a BetSlip by idempotency key
   */
  async findBetSlipByIdempotencyKey(idempotencyKey: string): Promise<BetSlip | null> {
    return prisma.betSlip.findUnique({
      where: { idempotencyKey },
    });
  }

  /**
   * Get player bet history with pagination and status filters
   */
  async getPlayerBetHistory(params: {
    userId: string;
    status?: BetStatus;
    skip?: number;
    take?: number;
  }): Promise<(BetSlip & { legs: BetLeg[] })[]> {
    return prisma.betSlip.findMany({
      where: {
        userId: params.userId,
        ...(params.status ? { status: params.status } : {}),
      },
      include: {
        legs: {
          include: {
            selection: {
              include: {
                market: {
                  include: {
                    event: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      skip: params.skip ?? 0,
      take: params.take ?? 20,
    }) as any;
  }

  /**
   * Aggregate stake total + bet count for bets PLACED since `since`.
   * Single indexed aggregate — no N+1.
   */
  async aggregateStakesSince(since: Date): Promise<{ count: number; stakeSum: Prisma.Decimal | null }> {
    const result = await prisma.betSlip.aggregate({
      where: { createdAt: { gte: since } },
      _count: { _all: true },
      _sum: { stakeAmount: true },
    });
    return { count: result._count._all, stakeSum: result._sum.stakeAmount };
  }

  /**
   * Aggregate gross payout total for bets SETTLED since `since`.
   * Uses the settledAt index. settledPayout is null for losing bets (summed as 0).
   */
  async aggregatePayoutsSince(since: Date): Promise<{ payoutSum: Prisma.Decimal | null }> {
    const result = await prisma.betSlip.aggregate({
      where: { settledAt: { gte: since } },
      _sum: { settledPayout: true },
    });
    return { payoutSum: result._sum.settledPayout };
  }

  /**
   * Open liability — sum of potentialPayout across all unsettled bets.
   * Uses the [status, createdAt] index. Not time-scoped (current exposure).
   */
  async aggregateOpenLiability(): Promise<{ liabilitySum: Prisma.Decimal | null }> {
    const result = await prisma.betSlip.aggregate({
      where: { status: { in: [BetStatus.PENDING, BetStatus.ACCEPTED, BetStatus.OPEN] } },
      _sum: { potentialPayout: true },
    });
    return { liabilitySum: result._sum.potentialPayout };
  }

  /**
   * Admin cross-user bet list — cursor-based pagination + optional status filter.
   * Ordered by (createdAt, id) desc for a stable cursor. Fetches limit+1 to detect
   * the next page. Single query with a scalar user projection — no N+1.
   */
  async listBetsForAdmin(params: {
    status?: BetStatus;
    cursor?: string;
    limit: number;
  }): Promise<Array<BetSlip & { user: { id: string; phone: string } }>> {
    return prisma.betSlip.findMany({
      where: params.status ? { status: params.status } : {},
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      include: { user: { select: { id: true, phone: true } } },
    });
  }

  /**
   * Update a BetSlip status (settlement or cashout)
   */
  async updateBetSlipStatus(
    id: string,
    data: {
      status: BetStatus;
      settledPayout?: number;
      settledAt?: Date;
    },
    txClient?: Prisma.TransactionClient
  ): Promise<BetSlip> {
    const client = txClient || prisma;
    return client.betSlip.update({
      where: { id },
      data: {
        status: data.status,
        settledPayout: data.settledPayout,
        settledAt: data.settledAt,
      },
    });
  }
}
