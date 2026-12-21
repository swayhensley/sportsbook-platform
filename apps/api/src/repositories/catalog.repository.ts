import { prisma, EventStatus, Prisma } from "@repo/db";

/** Statuses that count as a live/bettable event for "active event counts". */
const ACTIVE_EVENT_STATUSES = [EventStatus.SCHEDULED, EventStatus.LIVE, EventStatus.SUSPENDED];

export type SportWithCount = {
  id: string;
  name: string;
  slug: string;
  displayOrder: number;
  _count: { events: number };
};

export type CatalogEvent = Prisma.SportEventGetPayload<{
  select: {
    id: true;
    name: true;
    homeName: true;
    awayName: true;
    startsAt: true;
    status: true;
    competitionId: true;
  };
}>;

export type CatalogEventDetail = Prisma.SportEventGetPayload<{
  include: {
    sport: { select: { id: true; name: true; slug: true } };
    competition: { select: { id: true; name: true } };
    markets: { include: { selections: true } };
  };
}>;

export class CatalogRepository {
  /**
   * Active sports with their active-event counts. Single query — the count is a
   * filtered relation aggregate (no N+1). Uses the [isActive, displayOrder] index.
   */
  async listSportsWithActiveCounts(): Promise<SportWithCount[]> {
    return prisma.sport.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        displayOrder: true,
        _count: { select: { events: { where: { status: { in: ACTIVE_EVENT_STATUSES } } } } },
      },
    });
  }

  /**
   * Events for a sport — cursor-paginated, optional status filter, ordered by
   * (startsAt, id). Uses the [sportId, startsAt] index. Fetches limit+1 to detect
   * the next page.
   */
  async listEventsForSport(params: {
    sportId: string;
    status?: EventStatus;
    cursor?: string;
    limit: number;
  }): Promise<CatalogEvent[]> {
    return prisma.sportEvent.findMany({
      where: { sportId: params.sportId, ...(params.status ? { status: params.status } : {}) },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        name: true,
        homeName: true,
        awayName: true,
        startsAt: true,
        status: true,
        competitionId: true,
      },
    });
  }

  /**
   * A single event with its markets + selections (one query via include).
   */
  async getEventWithMarkets(eventId: string): Promise<CatalogEventDetail | null> {
    return prisma.sportEvent.findUnique({
      where: { id: eventId },
      include: {
        sport: { select: { id: true, name: true, slug: true } },
        competition: { select: { id: true, name: true } },
        markets: { include: { selections: true } },
      },
    });
  }
}
