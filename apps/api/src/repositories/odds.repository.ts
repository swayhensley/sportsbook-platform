import { prisma, Sport, Competition, SportEvent, Market, Selection, OddsSnapshot, EventStatus, MarketStatus, SelectionStatus, OddsFormat, MarketType, Prisma } from "@repo/db";

export class OddsRepository {
  /**
   * Upsert a Sport in the database
   */
  async upsertSport(data: {
    externalId: string;
    name: string;
    slug: string;
  }): Promise<Sport> {
    return prisma.sport.upsert({
      where: { slug: data.slug },
      update: {
        name: data.name,
        externalId: data.externalId,
      },
      create: {
        name: data.name,
        slug: data.slug,
        externalId: data.externalId,
      },
    });
  }

  /**
   * Find sport by slug
   */
  async findSportBySlug(slug: string): Promise<Sport | null> {
    return prisma.sport.findUnique({
      where: { slug },
    });
  }

  /**
   * Upsert a Competition in the database
   */
  async upsertCompetition(data: {
    sportId: string;
    externalId: string;
    name: string;
    countryCode?: string;
  }): Promise<Competition> {
    // Unique key on providerId + externalId. Since providerId is null (or we default it),
    // let's look by externalId or use findFirst/create to avoid unique constraint issues.
    // However, schema says: @@unique([providerId, externalId])
    // If providerId is null, multiple nulls are allowed in some DBs, or we can use findFirst
    // Let's do a findFirst check then create/update.
    const existing = await prisma.competition.findFirst({
      where: {
        sportId: data.sportId,
        externalId: data.externalId,
      },
    });

    if (existing) {
      return prisma.competition.update({
        where: { id: existing.id },
        data: {
          name: data.name,
          countryCode: data.countryCode ?? existing.countryCode,
        },
      });
    }

    return prisma.competition.create({
      data: {
        sportId: data.sportId,
        externalId: data.externalId,
        name: data.name,
        countryCode: data.countryCode,
      },
    });
  }

  /**
   * Upsert a SportEvent in the database
   */
  async upsertEvent(data: {
    sportId: string;
    competitionId?: string;
    externalId: string;
    name: string;
    homeName?: string;
    awayName?: string;
    startsAt: Date;
    status?: EventStatus;
    metadata?: any;
  }): Promise<SportEvent> {
    const existing = await prisma.sportEvent.findFirst({
      where: {
        sportId: data.sportId,
        externalId: data.externalId,
      },
    });

    if (existing) {
      return prisma.sportEvent.update({
        where: { id: existing.id },
        data: {
          name: data.name,
          competitionId: data.competitionId ?? existing.competitionId,
          homeName: data.homeName ?? existing.homeName,
          awayName: data.awayName ?? existing.awayName,
          startsAt: data.startsAt,
          // A feed that still lists a finished match must not reopen it for betting.
          status:
            existing.status === EventStatus.SETTLED || existing.status === EventStatus.CANCELLED
              ? existing.status
              : data.status ?? existing.status,
          metadata: data.metadata ? { ...(existing.metadata as object ?? {}), ...data.metadata } : existing.metadata,
        },
      });
    }

    return prisma.sportEvent.create({
      data: {
        sportId: data.sportId,
        competitionId: data.competitionId,
        externalId: data.externalId,
        name: data.name,
        homeName: data.homeName,
        awayName: data.awayName,
        startsAt: data.startsAt,
        status: data.status ?? EventStatus.SCHEDULED,
        metadata: data.metadata || {},
      },
    });
  }

  /**
   * Find event by ID with its markets and selections
   */
  async getEventWithOdds(eventId: string) {
    return prisma.sportEvent.findUnique({
      where: { id: eventId },
      include: {
        sport: true,
        competition: true,
        markets: {
          include: {
            selections: true,
          },
        },
      },
    });
  }

  /**
   * Find event by externalId with its markets and selections
   */
  async getEventByExternalIdWithOdds(externalId: string) {
    return prisma.sportEvent.findFirst({
      where: { externalId },
      include: {
        sport: true,
        competition: true,
        markets: {
          include: {
            selections: true,
          },
        },
      },
    });
  }

  /**
   * Upsert a Market in the database
   */
  async upsertMarket(data: {
    eventId: string;
    providerMarketId: string;
    name: string;
    marketType?: MarketType;
    line?: number | null;
    status?: MarketStatus;
    isLive?: boolean;
    metadata?: any;
  }): Promise<Market> {
    const existing = await prisma.market.findFirst({
      where: {
        eventId: data.eventId,
        providerMarketId: data.providerMarketId,
      },
    });

    const line: Prisma.Decimal | null | undefined =
      data.line === undefined ? undefined : data.line === null ? null : new Prisma.Decimal(data.line);

    if (existing) {
      return prisma.market.update({
        where: { id: existing.id },
        data: {
          name: data.name,
          marketType: data.marketType ?? existing.marketType,
          line: line === undefined ? existing.line : line,
          status: data.status ?? existing.status,
          isLive: data.isLive ?? existing.isLive,
          metadata: data.metadata ? { ...(existing.metadata as object ?? {}), ...data.metadata } : existing.metadata,
        },
      });
    }

    return prisma.market.create({
      data: {
        eventId: data.eventId,
        providerMarketId: data.providerMarketId,
        name: data.name,
        marketType: data.marketType ?? null,
        line: line ?? null,
        status: data.status ?? MarketStatus.OPEN,
        isLive: data.isLive ?? false,
        metadata: data.metadata || {},
      },
    });
  }

  /**
   * Upsert a Selection in the database
   */
  async upsertSelection(data: {
    marketId: string;
    providerSelectionId: string;
    name: string;
    status?: SelectionStatus;
    currentOdds?: number;
    probability?: number;
    metadata?: any;
  }): Promise<Selection> {
    const existing = await prisma.selection.findFirst({
      where: {
        marketId: data.marketId,
        providerSelectionId: data.providerSelectionId,
      },
    });

    if (existing) {
      return prisma.selection.update({
        where: { id: existing.id },
        data: {
          name: data.name,
          status: data.status ?? existing.status,
          currentOdds: data.currentOdds !== undefined ? data.currentOdds : existing.currentOdds,
          probability: data.probability !== undefined ? data.probability : existing.probability,
          metadata: data.metadata ? { ...(existing.metadata as object ?? {}), ...data.metadata } : existing.metadata,
        },
      });
    }

    return prisma.selection.create({
      data: {
        marketId: data.marketId,
        providerSelectionId: data.providerSelectionId,
        name: data.name,
        status: data.status ?? SelectionStatus.ACTIVE,
        currentOdds: data.currentOdds,
        probability: data.probability,
        metadata: data.metadata || {},
      },
    });
  }

  /**
   * Save an OddsSnapshot to capture raw odds from a bookmaker source
   */
  async createOddsSnapshot(data: {
    selectionId: string;
    odds: number;
    source: string;
    capturedAt?: Date;
  }): Promise<OddsSnapshot> {
    return prisma.oddsSnapshot.create({
      data: {
        selectionId: data.selectionId,
        odds: data.odds,
        format: OddsFormat.DECIMAL,
        source: data.source,
        capturedAt: data.capturedAt ?? new Date(),
      },
    });
  }

  /**
   * Save multiple OddsSnapshots in bulk to capture raw odds from bookmaker sources
   */
  async createOddsSnapshots(data: {
    selectionId: string;
    odds: number;
    source: string;
    capturedAt?: Date;
  }[]): Promise<void> {
    if (data.length === 0) return;
    await prisma.oddsSnapshot.createMany({
      data: data.map((d) => ({
        selectionId: d.selectionId,
        odds: d.odds,
        format: OddsFormat.DECIMAL,
        source: d.source,
        capturedAt: d.capturedAt ?? new Date(),
      })),
      skipDuplicates: true,
    });
  }

  /**
   * Fetch latest odds snapshots for a list of selections
   */
  async getLatestSnapshotsForSelections(selectionIds: string[]): Promise<OddsSnapshot[]> {
    // Return the latest snapshot per selection. We can fetch them ordered by capturedAt.
    // For simplicity, we can do a query using prisma.oddsSnapshot.findMany.
    return prisma.oddsSnapshot.findMany({
      where: {
        selectionId: { in: selectionIds },
      },
      orderBy: {
        capturedAt: "desc",
      },
    });
  }
}
